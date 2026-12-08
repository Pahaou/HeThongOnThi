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
  // tải lại trang là bị đăng xuất ngay. Thêm kiểm trạng thái trong JwtStrategy nếu cần chặn tức thì.
  async setStatus(userId: string, active: boolean) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException();
    if (user.role === Role.ADMIN) {
      throw new BadRequestException(
        'Không thể đổi trạng thái tài khoản quản trị.',
      );
    }
    if (!active) {
      const sitting = await this.prisma.examAttempt.findFirst({
        where: {
          status: ExamAttemptStatus.IN_PROGRESS,
          deadlineAt: { gt: new Date() },
          candidate: { userId },
        },
        select: { id: true },
      });
      if (sitting) {
        throw new ConflictException({
          statusCode: 409,
          code: 'EXAM_IN_PROGRESS',
          message:
            'Học viên đang làm bài thi chính thức, chưa thể ngưng tài khoản.',
        });
      }
    }
    const [updated] = await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { status: active ? UserStatus.ACTIVE : UserStatus.DISABLED },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return toPublicUser(updated);
  }
}
