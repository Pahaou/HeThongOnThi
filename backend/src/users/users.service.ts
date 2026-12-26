import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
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
import { BCRYPT_ROUNDS, toPublicUser } from '../auth/auth.service';
import { RegisterDto } from '../auth/dto/register.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    const users = await this.prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
    });
    return users.map(toPublicUser);
  }

  async createInstructor(dto: RegisterDto) {
    const email = dto.email.toLowerCase();
    const exists = await this.prisma.user.findUnique({ where: { email } });
    if (exists) throw new ConflictException('Email đã được sử dụng');
    const user = await this.prisma.user.create({
      data: {
        email,
        fullName: dto.fullName.trim(),
        passwordHash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
        role: Role.INSTRUCTOR,
        status: UserStatus.ACTIVE,
      },
    });
    return toPublicUser(user);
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

  /** Đặt mật khẩu tạm ngẫu nhiên và đăng xuất mọi thiết bị của người đó. */
  async resetPassword(userId: string): Promise<{ password: string }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException();
    if (user.role === Role.ADMIN) {
      throw new BadRequestException(
        'Không thể đặt lại mật khẩu tài khoản quản trị.',
      );
    }
    const password = randomBytes(9).toString('base64url');
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: { passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS) },
      }),
      this.prisma.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return { password };
  }
}
