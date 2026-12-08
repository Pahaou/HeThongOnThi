import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ExamAttemptStatus,
  Role,
  UserStatus,
} from '../generated/prisma/client';
import { SYNC_GRACE_MS } from '../exams/exam-rules';
import { PrismaService } from '../prisma/prisma.service';
import { toPublicUser } from '../auth/auth.service';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    const users = await this.prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return users.map(toPublicUser);
  }

  // shortcut: access token đã phát còn dùng được tối đa 15 phút (JWT_ACCESS_TTL);
  // tải lại trang là bị đăng xuất ngay. Thêm kiểm trạng thái trong JwtAuthGuard nếu cần chặn tức thì.
  async setStatus(userId: string, active: boolean) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException();
    if (user.role === Role.ADMIN) {
      throw new BadRequestException(
        'Không thể đổi trạng thái tài khoản quản trị.',
      );
    }
    if (active) {
      // Mở lại không thu hồi phiên: tab admin cũ có thể "mở" người đang thi
      const updated = await this.prisma.user.update({
        where: { id: userId },
        data: { status: UserStatus.ACTIVE },
      });
      return toPublicUser(updated);
    }
    // Server còn nhận bài đồng bộ SYNC_GRACE_MS sau hạn nộp nên cửa sổ chặn kéo dài tới đó
    const cutoff = new Date(Date.now() - SYNC_GRACE_MS);
    return this.prisma.$transaction(async (tx) => {
      // Điều kiện nằm trong chính câu UPDATE để không lọt khe giữa kiểm tra và ghi
      const { count } = await tx.user.updateMany({
        where: {
          id: userId,
          candidacies: {
            none: {
              attempt: {
                is: {
                  status: ExamAttemptStatus.IN_PROGRESS,
                  deadlineAt: { gte: cutoff },
                },
              },
            },
          },
        },
        data: { status: UserStatus.DISABLED },
      });
      if (count === 0) {
        throw new ConflictException({
          statusCode: 409,
          code: 'EXAM_IN_PROGRESS',
          message:
            'Học viên đang làm bài thi chính thức, chưa thể ngưng tài khoản.',
        });
      }
      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return toPublicUser(
        await tx.user.findUniqueOrThrow({ where: { id: userId } }),
      );
    });
  }
}
