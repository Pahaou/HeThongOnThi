import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { uploadDir } from '../courses/storage.service';
import { Prisma, Role, User, UserStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { removeImage, sniffImage, storeImage } from '../site/site.service';
import { Mailer } from '../streak/mailer';
import { JwtPayload } from './auth.types';
import { SocialLoginDto, LoginDto } from './dto/login.dto';
import { FACEBOOK_VERIFIER } from './facebook-verifier';
import { GOOGLE_VERIFIER, type SocialVerifier } from './google-verifier';
import { ChangePasswordDto, UpdateProfileDto } from './dto/profile.dto';
import { SelfRegisterDto } from './dto/register.dto';

export const BCRYPT_ROUNDS = 10;
// Hash giả để so sánh khi email không tồn tại, giúp thời gian phản hồi
// giống nhau và không lộ email nào đã đăng ký.
const DUMMY_HASH = bcrypt.hashSync('dummy-password', BCRYPT_ROUNDS);

export type PublicUser = Omit<
  User,
  'passwordHash' | 'googleId' | 'facebookId'
> & {
  /** Chưa có mật khẩu, chỉ đăng nhập được bằng Google hoặc Facebook */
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

const SOCIAL = {
  google: { name: 'Google', field: 'googleId' },
  facebook: { name: 'Facebook', field: 'facebookId' },
} as const;
type Provider = keyof typeof SOCIAL;

const LINK_CODE_TTL_MS = 10 * 60_000;
const LINK_CODE_RESEND_MS = 60_000;

const initialStatus = (role: Role) =>
  role === Role.INSTRUCTOR ? UserStatus.PENDING : UserStatus.ACTIVE;

export function toPublicUser(user: User): PublicUser {
  const {
    passwordHash,
    googleId: _googleId,
    facebookId: _facebookId,
    ...rest
  } = user;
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
  private readonly logger = new Logger(AuthService.name);
  private readonly refreshTtlMs: number;
  /** Chung thư mục và đường dẫn công khai với ảnh giao diện: tên file ngẫu nhiên, không trùng */
  private readonly imageDir: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    config: ConfigService,
    @Inject(GOOGLE_VERIFIER) private readonly google: SocialVerifier,
    @Inject(FACEBOOK_VERIFIER) private readonly facebook: SocialVerifier,
    private readonly mailer: Mailer,
  ) {
    this.imageDir = join(uploadDir(config), 'site');
    const days = Number(config.get('JWT_REFRESH_TTL_DAYS') ?? 30);
    this.refreshTtlMs = days * 24 * 60 * 60 * 1000;
  }

  /** null: tài khoản giảng viên vừa tạo, còn chờ admin duyệt nên chưa có phiên. */
  async register(dto: SelfRegisterDto): Promise<AuthResult | null> {
    const email = dto.email.toLowerCase();
    const exists = await this.prisma.user.findUnique({ where: { email } });
    if (exists) throw new ConflictException('Email đã được sử dụng');

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const role = dto.role ?? Role.STUDENT;
    const user = await this.prisma.user
      .create({
        data: {
          email,
          fullName: dto.fullName.trim(),
          passwordHash,
          role,
          status: initialStatus(role),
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
    if (user.status === UserStatus.PENDING) return null;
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
   * Đăng nhập bằng token của Google hoặc Facebook. Người mới phải gửi kèm vai trò (409 `ROLE_REQUIRED`);
   * email đã có tài khoản phải chứng minh là chủ tài khoản trước khi liên kết (409 `LINK_REQUIRED`).
   */
  async socialLogin(
    provider: Provider,
    dto: SocialLoginDto,
  ): Promise<AuthResult> {
    const profile = await this.socialProfile(provider, dto.credential);
    let user = await this.prisma.user.findUnique({
      where:
        provider === 'google'
          ? { googleId: profile.sub }
          : { facebookId: profile.sub },
    });
    try {
      if (!user) {
        const existing = await this.prisma.user.findUnique({
          where: { email: profile.email },
        });
        user = existing
          ? await this.linkSocial(provider, existing, profile.sub, dto)
          : await this.createFromSocial(provider, profile, dto.role);
      }
    } catch (e) {
      // Hai lần đăng nhập cùng lúc cho cùng một email hoặc tài khoản mạng xã hội
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException('Vui lòng thử đăng nhập lại');
      }
      throw e;
    }
    user = await this.copyPicture(this[provider], user, profile.picture);
    assertActive(user);
    return this.issueTokens(user, randomUUID(), dto.remember ?? true);
  }

  /** Gửi mã 6 số tới email của tài khoản đã có, dùng khi quên mật khẩu cũ. */
  async sendLinkCode(provider: Provider, credential: string): Promise<void> {
    const profile = await this.socialProfile(provider, credential);
    if (!this.mailer.enabled) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'MAIL_DISABLED',
        message:
          'Hệ thống chưa bật gửi email. Hãy nhập mật khẩu cũ hoặc nhờ quản trị viên đặt lại mật khẩu.',
      });
    }
    const user = await this.prisma.user.findUnique({
      where: { email: profile.email },
      include: { linkCode: true },
    });
    if (!user || user[SOCIAL[provider].field]) {
      throw new ConflictException('Tài khoản này không cần liên kết');
    }
    assertActive(user);
    const sentAt = user.linkCode?.sentAt.getTime() ?? 0;
    if (Date.now() - sentAt < LINK_CODE_RESEND_MS) {
      throw new ConflictException(
        'Mã vừa được gửi. Hãy đợi 1 phút rồi gửi lại.',
      );
    }
    const code = String(randomInt(1_000_000)).padStart(6, '0');
    const data = {
      accountId: `${provider}:${profile.sub}`,
      codeHash: hashToken(code),
      attempts: 0,
      sentAt: new Date(),
    };
    await this.mailer.send(
      user.email,
      `Mã liên kết tài khoản ${SOCIAL[provider].name} với QuizAce`,
      `Mã xác minh của bạn là ${code}, dùng được trong 10 phút.\n\nNếu bạn không yêu cầu, hãy bỏ qua email này và không đưa mã cho ai.`,
    );
    await this.prisma.linkCode.upsert({
      where: { userId: user.id },
      create: { userId: user.id, ...data },
      update: data,
    });
  }

  private async socialProfile(provider: Provider, credential: string) {
    const { name } = SOCIAL[provider];
    if (!this[provider].clientId) {
      throw new ServiceUnavailableException(`Chưa bật đăng nhập ${name}`);
    }
    const profile = await this[provider].verify(credential).catch(() => {
      throw new UnauthorizedException(`Không xác minh được tài khoản ${name}`);
    });
    if (!profile.emailVerified || !profile.email) {
      throw new UnauthorizedException(
        `Tài khoản ${name} chưa có email đã xác minh hoặc bạn chưa cho phép chia sẻ email`,
      );
    }
    return { ...profile, email: profile.email.toLowerCase() };
  }

  private createFromSocial(
    provider: Provider,
    profile: { sub: string; email: string; name?: string },
    role: Role | undefined,
  ): Promise<User> {
    if (!role) {
      throw new ConflictException({
        statusCode: 409,
        code: 'ROLE_REQUIRED',
        message: 'Hãy chọn vai trò để tạo tài khoản.',
      });
    }
    return this.prisma.user.create({
      data: {
        email: profile.email,
        fullName: (profile.name?.trim() || profile.email.split('@')[0]).slice(
          0,
          100,
        ),
        passwordHash: null,
        [SOCIAL[provider].field]: profile.sub,
        role,
        status: initialStatus(role),
      },
    });
  }

  private async linkSocial(
    provider: Provider,
    user: User,
    sub: string,
    dto: SocialLoginDto,
  ): Promise<User> {
    const { name, field } = SOCIAL[provider];
    const accountId = `${provider}:${sub}`;
    if (user[field]) {
      throw new ConflictException(
        `Email này đã gắn với một tài khoản ${name} khác`,
      );
    }
    assertActive(user);
    if (dto.password !== undefined) {
      if (
        !user.passwordHash ||
        !(await bcrypt.compare(dto.password, user.passwordHash))
      ) {
        throw new BadRequestException('Mật khẩu không đúng');
      }
      return this.prisma.user.update({
        where: { id: user.id },
        data: { [field]: sub },
      });
    }
    if (dto.code === undefined) {
      throw new ConflictException({
        statusCode: 409,
        code: 'LINK_REQUIRED',
        message: `Email này đã có tài khoản. Hãy xác minh để liên kết ${name}.`,
      });
    }

    // Đếm lượt thử ngay trong câu UPDATE để gửi song song không vượt được giới hạn
    const { count } = await this.prisma.linkCode.updateMany({
      where: {
        userId: user.id,
        accountId,
        attempts: { lt: 5 },
        sentAt: { gt: new Date(Date.now() - LINK_CODE_TTL_MS) },
      },
      data: { attempts: { increment: 1 } },
    });
    if (!count) {
      throw new BadRequestException('Mã đã hết hạn. Hãy gửi mã mới.');
    }
    const codeHash = hashToken(dto.code);
    return this.prisma.$transaction(async (tx) => {
      const used = await tx.linkCode.deleteMany({
        where: { userId: user.id, accountId, codeHash },
      });
      if (!used.count) throw new BadRequestException('Mã không đúng');
      // Không biết mật khẩu cũ: có thể người khác đã đăng ký trước bằng email này, nên bỏ mật khẩu và phiên cũ
      await tx.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return tx.user.update({
        where: { id: user.id },
        data: { [field]: sub, passwordHash: null },
      });
    });
  }

  /** Lưu bản sao ảnh đại diện từ Google, Facebook; không lấy được thì giữ avatar biển, lần đăng nhập sau thử lại. */
  private async copyPicture(
    verifier: SocialVerifier,
    user: User,
    url: string | undefined,
  ): Promise<User> {
    if (!url || user.avatarCustom || !user.avatar.startsWith('sea:')) {
      return user;
    }
    try {
      const name = await storeImage(this.imageDir, {
        buffer: await verifier.picture(url),
      });
      return await this.prisma.user.update({
        where: { id: user.id },
        data: { avatar: `file:${name}` },
      });
    } catch (e) {
      this.logger.warn(`Không lấy được ảnh đại diện: ${(e as Error).message}`);
      return user;
    }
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
    if (dto.avatar) await this.setAvatar(actor.sub, dto.avatar);
    const user = await this.prisma.user.update({
      where: { id: actor.sub },
      data: { fullName: dto.fullName?.trim(), grade: dto.grade },
    });
    return toPublicUser(user);
  }

  async uploadAvatar(
    userId: string,
    file: Express.Multer.File | undefined,
  ): Promise<PublicUser> {
    if (!file) throw new BadRequestException('Chưa chọn ảnh');
    if (sniffImage(file.buffer) === 'gif') {
      throw new BadRequestException('Chỉ nhận ảnh JPG, PNG hoặc WEBP');
    }
    const name = await storeImage(this.imageDir, file);
    return toPublicUser(await this.setAvatar(userId, `file:${name}`));
  }

  private async setAvatar(userId: string, avatar: string): Promise<User> {
    const old = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { avatar: true },
    });
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { avatar, avatarCustom: true },
    });
    if (old.avatar.startsWith('file:')) {
      await removeImage(this.imageDir, old.avatar.slice(5));
    }
    return user;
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
        'Tài khoản đăng nhập bằng Google hoặc Facebook chưa có mật khẩu. Nhờ quản trị viên đặt mật khẩu nếu cần.',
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
