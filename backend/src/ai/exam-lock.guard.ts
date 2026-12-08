import {
  applyDecorators,
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import type { JwtPayload } from '../auth/auth.types';
import { ExamAttemptStatus, PracticeMode } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export const EXAM_IN_PROGRESS = 'EXAM_IN_PROGRESS';

/**
 * Người dùng đang làm bài tính giờ: thi chính thức chưa nộp, hoặc thi thử
 * chưa nộp. Cả hai chỉ tính khi còn trong hạn (`deadline_at` đã gồm gia hạn).
 */
export async function isTakingTimedTest(
  prisma: PrismaService,
  userId: string,
): Promise<boolean> {
  const now = new Date();
  const [exam, mock] = await Promise.all([
    prisma.examAttempt.count({
      where: {
        status: ExamAttemptStatus.IN_PROGRESS,
        deadlineAt: { gt: now },
        candidate: { userId },
      },
    }),
    prisma.practiceAttempt.count({
      where: {
        userId,
        mode: PracticeMode.MOCK,
        submittedAt: null,
        deadlineAt: { gt: now },
      },
    }),
  ]);
  return exam + mock > 0;
}

/** Trả 423 cho mọi route AI khi người gọi đang trong giờ thi (ADR-006). */
@Injectable()
export class ExamLockGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const user = ctx
      .switchToHttp()
      .getRequest<Request & { user?: JwtPayload }>().user;
    if (user && (await isTakingTimedTest(this.prisma, user.sub))) {
      throw new HttpException(
        {
          statusCode: HttpStatus.LOCKED,
          code: EXAM_IN_PROGRESS,
          message:
            'Bạn đang trong giờ làm bài, tính năng AI tạm khóa tới khi nộp bài',
        },
        HttpStatus.LOCKED,
      );
    }
    return true;
  }
}

/**
 * Gắn cho cả controller AI. Quy ước: mọi route AI có đoạn `/ai/` trong đường
 * dẫn; e2e quét toàn bộ route như vậy để chắc không route nào thiếu khóa.
 */
export const AiExamLock = () => applyDecorators(UseGuards(ExamLockGuard));
