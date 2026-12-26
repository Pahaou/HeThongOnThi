import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Prisma, Role, User, UserStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { JwtPayload } from './auth.types';
import { GoogleLoginDto, LoginDto } from './dto/login.dto';
import { GOOGLE_VERIFIER, type GoogleVerifier } from './google-verifier';
import { ChangePasswordDto, UpdateProfileDto } from './dto/profile.dto';
import { RegisterDto } from './dto/register.dto';

export const BCRYPT_ROUNDS = 10;
// Hash giả để so sánh khi email không tồn tại, giúp thời gian phản hồi
// giống nhau và không lộ email nào đã đăng ký.
const DUMMY_HASH = bcrypt.hashSync('dummy-password', BCRYPT_ROUNDS);

export type PublicUser = Omit<User, 'passwordHash' | 'googleId'> & {
  /** Chưa có mật khẩu, chỉ đăng nhập được bằng Google */
  googleOnly: boolean;
};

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
  const { passwordHash, googleId: _googleId, ...rest } = user;
  return { ...rest, googleOnly: passwordHash === null };
}

/** Tài khoản chờ duyệt hoặc bị ngưng không được cấp phiên */
function assertActive(user: User): void {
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
    @Inject(GOOGLE_VERIFIER) private readonly google: GoogleVerifier,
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
    // Luôn so một lần để thời gian phản hồi như nhau. Tài khoản chỉ có Google (không có
    // mật khẩu) luôn bị từ chối, kể cả khi mật khẩu gửi lên khớp với hash giả.
    const ok = await bcrypt.compare(
      dto.password,
      user?.passwordHash ?? DUMMY_HASH,
    );
    if (!user?.passwordHash || !ok) {
      throw new UnauthorizedException('Email hoặc mật khẩu không đúng');
    }
    // Kiểm trạng thái sau mật khẩu để người lạ không dò được email nào bị ngưng
    assertActive(user);
    return this.issueTokens(user, randomUUID(), dto.remember ?? true);
  }

  /**
   * Đăng nhập bằng ID token của Google. Email đã có tài khoản thì gắn Google vào;
   * học viên gắn lần đầu bị xóa mật khẩu và phiên cũ, vì HTON không xác minh email
   * lúc đăng ký nên mật khẩu đó có thể do người khác đặt trước.
   */
  async googleLogin(dto: GoogleLoginDto): Promise<AuthResult> {
    if (!this.google.clientId) {
      throw new ServiceUnavailableException('Chưa bật đăng nhập Google');
    }
    const profile = await this.google.verify(dto.credential).catch(() => {
      throw new UnauthorizedException('Không xác minh được tài khoản Google');
    });
    if (!profile.emailVerified || !profile.email) {
      throw new UnauthorizedException('Email Google chưa được xác minh');
    }
    const email = profile.email.toLowerCase();
    let user =
      (await this.prisma.user.findUnique({
        where: { googleId: profile.sub },
      })) ?? (await this.prisma.user.findUnique({ where: { email } }));

    try {
      if (!user) {
        user = await this.prisma.user.create({
          data: {
            email,
            fullName: (profile.name?.trim() || email.split('@')[0]).slice(
              0,
              100,
            ),
            passwordHash: null,
            googleId: profile.sub,
            role: Role.STUDENT,
            status: UserStatus.ACTIVE,
          },
        });
      } else if (user.googleId !== profile.sub) {
        if (user.googleId) {
          throw new ConflictException(
            'Email này đã gắn với một tài khoản Google khác',
          );
        }
        assertActive(user);
        // Giảng viên, admin do hệ thống cấp nên giữ mật khẩu
        const student = user.role === Role.STUDENT;
        const id = user.id;
        user = await this.prisma.$transaction(async (tx) => {
          if (student) {
            await tx.refreshToken.updateMany({
              where: { userId: id, revokedAt: null },
              data: { revokedAt: new Date() },
            });
          }
          return tx.user.update({
            where: { id },
            data: {
              googleId: profile.sub,
              ...(student && { passwordHash: null }),
            },
          });
        });
      }
    } catch (e) {
      // Hai lần đăng nhập Google cùng lúc cho cùng một email hoặc tài khoản Google
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException('Vui lòng thử đăng nhập lại');
      }
      throw e;
    }
    assertActive(user);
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
    if (!user.passwordHash) {
      throw new BadRequestException(
        'Tài khoản đăng nhập bằng Google chưa có mật khẩu. Nhờ quản trị viên đặt mật khẩu nếu cần.',
      );
    }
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
