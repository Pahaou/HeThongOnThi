import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import type { CookieOptions, Request, Response } from 'express';
import { AuthResult, AuthService } from './auth.service';
import type { JwtPayload } from './auth.types';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { GoogleLoginDto, LoginDto } from './dto/login.dto';
import { GOOGLE_VERIFIER, type GoogleVerifier } from './google-verifier';
import { ChangePasswordDto, UpdateProfileDto } from './dto/profile.dto';
import { RegisterDto } from './dto/register.dto';

export const REFRESH_COOKIE = 'refresh_token';
// Giới hạn chặt cho các route dễ bị dò mật khẩu: đếm theo IP + email, vì cả
// phòng thi thường chung một IP (NAT) mà mỗi người một email (ADR-004).
// shortcut: thử một mật khẩu trên nhiều email từ cùng một IP không bị giới
// hạn ở đây; thêm throttler riêng theo IP (ngưỡng cao hơn sĩ số phòng thi)
// nếu log cho thấy bị dò hàng loạt.
const AUTH_THROTTLE = {
  default: {
    limit: 10,
    ttl: 60_000,
    getTracker: (req: Record<string, any>) => {
      const email = (req.body as { email?: unknown } | undefined)?.email;
      return `ip:${String(req.ip)}:${typeof email === 'string' ? email.toLowerCase() : ''}`;
    },
  },
};

@Controller('auth')
export class AuthController {
  private readonly cookieBase: CookieOptions;

  constructor(
    private readonly auth: AuthService,
    config: ConfigService,
    @Inject(GOOGLE_VERIFIER) private readonly verifier: GoogleVerifier,
  ) {
    this.cookieBase = {
      httpOnly: true,
      sameSite: 'strict',
      secure: config.get('NODE_ENV') === 'production',
      path: '/api/auth',
    };
  }

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(await this.auth.register(dto), res);
  }

  @Public()
  @Throttle(AUTH_THROTTLE)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(await this.auth.login(dto), res);
  }

  /** Client ID cho nút Google; null thì frontend ẩn nút */
  @Public()
  @Get('google')
  googleConfig() {
    return { clientId: this.verifier.clientId };
  }

  // Giới hạn chung theo IP: token Google không dò được như mật khẩu
  @Public()
  @Post('google')
  @HttpCode(HttpStatus.OK)
  async googleLogin(
    @Body() dto: GoogleLoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(await this.auth.googleLogin(dto), res);
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      return this.respond(await this.auth.refresh(this.cookie(req)), res);
    } catch (e) {
      res.clearCookie(REFRESH_COOKIE, this.cookieBase);
      throw e;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(this.cookie(req));
    res.clearCookie(REFRESH_COOKIE, this.cookieBase);
  }

  @Get('me')
  me(@CurrentUser() user: JwtPayload) {
    return this.auth.me(user.sub);
  }

  /** Học viên/giảng viên tự sửa họ tên; học viên khai lớp đang học */
  @Patch('me')
  updateProfile(
    @CurrentUser() user: JwtPayload,
    @Body() dto: UpdateProfileDto,
  ) {
    return this.auth.updateProfile(user, dto);
  }

  @Post('change-password')
  @HttpCode(HttpStatus.NO_CONTENT)
  changePassword(
    @CurrentUser() user: JwtPayload,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
  ) {
    return this.auth.changePassword(user.sub, dto, this.cookie(req));
  }

  private cookie(req: Request): string | undefined {
    return (req.cookies as Record<string, string> | undefined)?.[
      REFRESH_COOKIE
    ];
  }

  private respond(result: AuthResult, res: Response) {
    // Không ghi nhớ thì không đặt expires: cookie phiên, đóng trình duyệt là mất
    res.cookie(REFRESH_COOKIE, result.refreshToken, {
      ...this.cookieBase,
      ...(result.remember && { expires: result.refreshExpiresAt }),
    });
    return { accessToken: result.accessToken, user: result.user };
  }
}
