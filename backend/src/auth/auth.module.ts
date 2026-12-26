import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtModuleOptions } from '@nestjs/jwt';
import { Mailer } from '../streak/mailer';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { FACEBOOK_VERIFIER, facebookVerifier } from './facebook-verifier';
import { GOOGLE_VERIFIER, googleVerifier } from './google-verifier';
import { SocialAuthService } from './social-auth.service';
import {
  TOKEN_CLEANUP_QUEUE,
  TokenCleanupProcessor,
} from './token-cleanup.processor';

@Module({
  imports: [
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService): JwtModuleOptions => ({
        secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        signOptions: {
          expiresIn: (config.get<string>('JWT_ACCESS_TTL') ??
            '15m') as `${number}m`,
        },
      }),
    }),
    // Kết nối Redis dùng chung, khai báo ở ExamsModule (BullModule.forRootAsync là global)
    BullModule.registerQueue({ name: TOKEN_CLEANUP_QUEUE }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    SocialAuthService,
    Mailer,
    TokenCleanupProcessor,
    {
      provide: GOOGLE_VERIFIER,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        googleVerifier(config.get<string>('GOOGLE_CLIENT_ID')),
    },
    {
      provide: FACEBOOK_VERIFIER,
      inject: [ConfigService],
      useFactory: (config: ConfigService) =>
        facebookVerifier(
          config.get<string>('FACEBOOK_APP_ID'),
          config.get<string>('FACEBOOK_APP_SECRET'),
        ),
    },
  ],
})
export class AuthModule {}
