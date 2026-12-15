import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtModuleOptions } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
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
  providers: [AuthService, TokenCleanupProcessor],
})
export class AuthModule {}
