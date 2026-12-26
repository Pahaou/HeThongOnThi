import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { UserThrottlerGuard } from './common/user-throttler.guard';
import { AuthModule } from './auth/auth.module';
import { CoursesModule } from './courses/courses.module';
import { AiModule } from './ai/ai.module';
import { ExamsModule } from './exams/exams.module';
import { PathsModule } from './paths/paths.module';
import { PracticeModule } from './practice/practice.module';
import { QuestionsModule } from './questions/questions.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { RolesGuard } from './auth/guards/roles.guard';
import { PrismaModule } from './prisma/prisma.module';
import { UsersModule } from './users/users.module';
import { SiteModule } from './site/site.module';
import { PaymentsModule } from './payments/payments.module';
import { InboxModule } from './inbox/inbox.module';
import { IncidentsModule } from './incidents/incidents.module';
import { NotificationsModule } from './notifications/notifications.module';
import { StreakModule } from './streak/streak.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),
    PrismaModule,
    AuthModule,
    UsersModule,
    CoursesModule,
    PathsModule,
    QuestionsModule,
    PracticeModule,
    ExamsModule,
    AiModule,
    SiteModule,
    PaymentsModule,
    StreakModule,
    NotificationsModule,
    InboxModule,
    IncidentsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    // Thứ tự quan trọng: xác thực → rate limit (theo người dùng/IP) → phân quyền
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: UserThrottlerGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
