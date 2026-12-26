import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';
import { NotificationsService, PUSH_QUEUE } from './notifications.service';
import { PushProcessor, PushSender } from './push';

// Global: khóa học, luyện tập, thi, chuỗi và hộp thư đều gửi thông báo
@Global()
@Module({
  imports: [BullModule.registerQueue({ name: PUSH_QUEUE })],
  controllers: [NotificationsController],
  providers: [NotificationsService, PushSender, PushProcessor],
  exports: [NotificationsService],
})
export class NotificationsModule {}
