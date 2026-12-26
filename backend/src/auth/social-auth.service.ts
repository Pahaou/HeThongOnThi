import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { randomInt, randomUUID } from 'node:crypto';
import { Prisma, Role, User } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { publicImageDir, storeImage } from '../site/site.service';
import { Mailer } from '../streak/mailer';
import {
  assertActive,
  AuthResult,
  AuthService,
  hashToken,
  initialStatus,
} from './auth.service';
import { SocialLoginDto } from './dto/login.dto';
import { FACEBOOK_VERIFIER } from './facebook-verifier';
import { GOOGLE_VERIFIER } from './google-verifier';
import type { SocialVerifier } from './social-verifier';

const SOCIAL = {
  google: { name: 'Google', field: 'googleId' },
  facebook: { name: 'Facebook', field: 'facebookId' },
} as const;
type Provider = keyof typeof SOCIAL;

const LINK_CODE_TTL_MS = 10 * 60_000;
const LINK_CODE_RESEND_MS = 60_000;

/** Đăng nhập, đăng ký và liên kết tài khoản bằng Google, Facebook (ADR-013). */
@Injectable()
export class SocialAuthService {
  private readonly logger = new Logger(SocialAuthService.name);
  private readonly imageDir: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly mailer: Mailer,
    @Inject(GOOGLE_VERIFIER) private readonly google: SocialVerifier,
    @Inject(FACEBOOK_VERIFIER) private readonly facebook: SocialVerifier,
    config: ConfigService,
  ) {
    this.imageDir = publicImageDir(config);
  }

  /** null: chưa cấu hình cách đăng nhập này. */
  clientId(provider: Provider): string | null {
    return this[provider].clientId;
  }

  /**
   * Đăng nhập bằng token của Google hoặc Facebook. Người mới phải gửi kèm vai trò (409 `ROLE_REQUIRED`);
   * email đã có tài khoản phải chứng minh là chủ tài khoản trước khi liên kết (409 `LINK_REQUIRED`).
   */
  async login(provider: Provider, dto: SocialLoginDto): Promise<AuthResult> {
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
    return this.auth.issueTokens(user, randomUUID(), dto.remember ?? true);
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
}
