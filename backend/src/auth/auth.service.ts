import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Prisma, Role, User, UserStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from './auth.types';
import { LoginDto } from './dto/login.dto';
import { ChangePasswordDto, UpdateProfileDto } from './dto/profile.dto';
import { RegisterDto } from './dto/register.dto';

export const BCRYPT_ROUNDS = 10;
// Hash giả để so sánh khi email không tồn tại, giúp thời gian phản hồi
// giống nhau và không lộ email nào đã đăng ký.
const DUMMY_HASH = bcrypt.hashSync('dummy-password', BCRYPT_ROUNDS);

export type PublicUser = Omit<User, 'passwordHash'>;

export interface AuthResult {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
  /** false: cookie phiên, đóng trình duyệt là mất */
  remember: boolean;
  user: PublicUser;
}

/** Phiên không ghi nhớ: token ở DB cũng hết hạn sau 1 ngày, phòng khi trình duyệt khôi phục cookie phiên */
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export function toPublicUser(user: User): PublicUser {
  const { passwordHash: _passwordHash, ...rest } = user;
  return rest;
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService {
  private readonly refreshTtlMs: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    config: ConfigService,
  ) {
    const days = Number(config.get('JWT_REFRESH_TTL_DAYS') ?? 30);
    this.refreshTtlMs = days * 24 * 60 * 60 * 1000;
  }

  async register(dto: RegisterDto): Promise<AuthResult> {
    const email = dto.email.toLowerCase();
    const exists = await this.prisma.user.findUnique({ where: { email } });
    if (exists) throw new ConflictException('Email đã được sử dụng');

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const user = await this.prisma.user
      .create({
        data: {
          email,
          fullName: dto.fullName.trim(),
          passwordHash,
          role: Role.STUDENT,
          status: UserStatus.ACTIVE,
        },
      })
      .catch((e: unknown) => {
        // Hai lần đăng ký cùng email cùng lúc đều qua bước kiểm tra ở trên
        if (
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === 'P2002'
        ) {
          throw new ConflictException('Email đã được sử dụng');
        }
        throw e;
      });
    return this.issueTokens(user, randomUUID());
  }

  async login(dto: LoginDto): Promise<AuthResult> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.toLowerCase() },
    });
    const ok = await bcrypt.compare(
      dto.password,
      user?.passwordHash ?? DUMMY_HASH,
    );
    if (!user || !ok) {
      throw new UnauthorizedException('Email hoặc mật khẩu không đúng');
    }
    // Kiểm trạng thái sau mật khẩu để người lạ không dò được email nào bị ngưng
    if (user.status === UserStatus.PENDING) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'ACCOUNT_PENDING',
        message: 'Tài khoản giảng viên đang chờ quản trị viên duyệt.',
      });
    }
    if (user.status === UserStatus.DISABLED) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'ACCOUNT_DISABLED',
        message:
          'Tài khoản đã bị ngưng hoạt động. Hãy liên hệ quản trị viên để mở lại.',
      });
    }
    return this.issueTokens(user, randomUUID(), dto.remember ?? true);
  }

  /**
   * Xoay vòng refresh token: token cũ bị thu hồi, token mới cùng familyId.
   * Nếu một token đã thu hồi bị dùng lại (có thể đã bị đánh cắp),
   * thu hồi toàn bộ chuỗi để buộc đăng nhập lại.
   */
  async refresh(refreshToken: string | undefined): Promise<AuthResult> {
    if (!refreshToken) throw new UnauthorizedException();

    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { user: true },
    });
    if (!stored) throw new UnauthorizedException();

    if (stored.revokedAt) {
      await this.revokeFamily(stored.familyId);
      throw new UnauthorizedException('Phiên đăng nhập không hợp lệ');
    }
    if (stored.expiresAt <= new Date()) throw new UnauthorizedException();
    if (stored.user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException();
    }

    // updateMany có điều kiện revokedAt = null để hai request refresh
    // đồng thời không cùng dùng được một token.
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) {
      await this.revokeFamily(stored.familyId);
      throw new UnauthorizedException('Phiên đăng nhập không hợp lệ');
    }

    return this.issueTokens(stored.user, stored.familyId, stored.remember);
  }

  async logout(refreshToken: string | undefined): Promise<void> {
    if (!refreshToken) return;
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
    });
    if (stored) await this.revokeFamily(stored.familyId);
  }

  async updateProfile(
    actor: JwtPayload,
    dto: UpdateProfileDto,
  ): Promise<PublicUser> {
    if (dto.grade !== undefined && actor.role !== Role.STUDENT) {
      throw new BadRequestException('Chỉ học viên mới khai lớp đang học');
    }
    const user = await this.prisma.user.update({
      where: { id: actor.sub },
      data: { fullName: dto.fullName?.trim(), grade: dto.grade },
    });
    return toPublicUser(user);
  }

  /** Đổi mật khẩu: đăng xuất mọi thiết bị khác, giữ phiên đang dùng. */
  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
    refreshToken: string | undefined,
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    if (!(await bcrypt.compare(dto.currentPassword, user.passwordHash))) {
      throw new BadRequestException('Mật khẩu hiện tại không đúng');
    }
    const current = refreshToken
      ? await this.prisma.refreshToken.findUnique({
          where: { tokenHash: hashToken(refreshToken) },
          select: { familyId: true, userId: true },
        })
      : null;
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: userId },
        data: {
          passwordHash: await bcrypt.hash(dto.newPassword, BCRYPT_ROUNDS),
        },
      }),
      this.prisma.refreshToken.updateMany({
        where: {
          userId,
          revokedAt: null,
          ...(current?.userId === userId && {
            familyId: { not: current.familyId },
          }),
        },
        data: { revokedAt: new Date() },
      }),
    ]);
  }

  async me(userId: string): Promise<PublicUser> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    return toPublicUser(user);
  }

  private async revokeFamily(familyId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async issueTokens(
    user: User,
    familyId: string,
    remember = true,
  ): Promise<AuthResult> {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      role: user.role,
    };
    const refreshToken = randomBytes(48).toString('base64url');
    const refreshExpiresAt = new Date(
      Date.now() + (remember ? this.refreshTtlMs : SESSION_TTL_MS),
    );

    await this.prisma.$transaction([
      this.prisma.refreshToken.create({
        data: {
          userId: user.id,
          familyId,
          tokenHash: hashToken(refreshToken),
          expiresAt: refreshExpiresAt,
          remember,
        },
      }),
      this.prisma.user.update({
        where: { id: user.id },
        data: { lastActiveAt: new Date() },
      }),
    ]);

    return {
      accessToken: await this.jwt.signAsync(payload),
      refreshToken,
      refreshExpiresAt,
      remember,
      user: toPublicUser(user),
    };
  }
}
