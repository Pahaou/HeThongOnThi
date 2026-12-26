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

/** Đang thi chính thức: chưa nộp và còn trong hạn (`deadline_at` đã gồm gia hạn). */
export async function isTakingOfficialExam(
  prisma: PrismaService,
  userId: string,
): Promise<boolean> {
  const count = await prisma.examAttempt.count({
    where: {
      status: ExamAttemptStatus.IN_PROGRESS,
      deadlineAt: { gt: new Date() },
      candidate: { userId },
    },
  });
  return count > 0;
}

/** Đang làm bài tính giờ: thi chính thức, hoặc thi thử chưa nộp và còn trong hạn. */
export async function isTakingTimedTest(
  prisma: PrismaService,
  userId: string,
): Promise<boolean> {
  const [exam, mock] = await Promise.all([
    isTakingOfficialExam(prisma, userId),
    prisma.practiceAttempt.count({
      where: {
        userId,
        mode: PracticeMode.MOCK,
        submittedAt: null,
        deadlineAt: { gt: new Date() },
      },
    }),
  ]);
  return exam || mock > 0;
}

function locked(message: string) {
  return new HttpException(
    { statusCode: HttpStatus.LOCKED, code: EXAM_IN_PROGRESS, message },
    HttpStatus.LOCKED,
  );
}

const userOf = (ctx: ExecutionContext) =>
  ctx.switchToHttp().getRequest<Request & { user?: JwtPayload }>().user;

/** Trả 423 cho mọi route AI khi người gọi đang trong giờ thi (ADR-006). */
@Injectable()
export class ExamLockGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const user = userOf(ctx);
    if (user && (await isTakingTimedTest(this.prisma, user.sub))) {
      throw locked(
        'Bạn đang trong giờ làm bài, tính năng AI tạm khóa tới khi nộp bài',
      );
    }
    return true;
  }
}

/**
 * Trả 423 cho route trả đáp án của ngân hàng câu hỏi (ôn tập, sổ câu sai) khi
 * đang thi chính thức. Thi thử không khóa, vì chính nó chạy qua route ôn tập.
 */
@Injectable()
export class OfficialExamLockGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const user = userOf(ctx);
    if (user && (await isTakingOfficialExam(this.prisma, user.sub))) {
      throw locked(
        'Bạn đang thi chính thức, ôn tập và sổ câu sai tạm khóa tới khi nộp bài',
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
