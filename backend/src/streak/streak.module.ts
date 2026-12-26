import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { Mailer } from './mailer';
import {
  STREAK_REMINDER_QUEUE,
  StreakReminderProcessor,
} from './streak-reminder.processor';
import { StreakController } from './streak.controller';
import { StreakService } from './streak.service';

// Global: bài học, luyện tập và thi đều ghi nhận chuỗi
@Global()
@Module({
  // Kết nối Redis dùng chung khai báo ở ExamsModule
  imports: [BullModule.registerQueue({ name: STREAK_REMINDER_QUEUE })],
  controllers: [StreakController],
  providers: [StreakService, Mailer, StreakReminderProcessor],
  exports: [StreakService],
})
export class StreakModule {}
