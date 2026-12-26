import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import { NotificationType, Role, UserStatus } from '../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { Mailer } from './mailer';
import { addDays, toDbDate, vnDate, vnHour } from './streak-date';

export const STREAK_REMINDER_QUEUE = 'streak-reminder';
const EVERY_MS = 10 * 60 * 1000;

@Processor(STREAK_REMINDER_QUEUE)
export class StreakReminderProcessor
  extends WorkerHost
  implements OnModuleInit
{
  private readonly logger = new Logger(StreakReminderProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: Mailer,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    @InjectQueue(STREAK_REMINDER_QUEUE) private readonly queue: Queue,
  ) {
    super();
  }

  async onModuleInit() {
    await this.queue.upsertJobScheduler(
      'remind',
      { every: EVERY_MS },
      { name: 'remind', opts: { removeOnComplete: true, removeOnFail: 100 } },
    );
  }

  async process(): Promise<void> {
    await this.run();
  }

  /** Gửi chuông, thông báo đẩy và email (nếu có SMTP) cho người đang có chuỗi, bật nhắc, đã tới giờ chọn và hôm nay chưa học. */
  async run(now = new Date()): Promise<number> {
    const today = toDbDate(vnDate(now));
    const notRemindedToday = {
      OR: [{ lastRemindedDate: null }, { lastRemindedDate: { lt: today } }],
    };
    const due = await this.prisma.userStreak.findMany({
      where: {
        // Học gần nhất đúng hôm qua = còn chuỗi và hôm nay chưa học
        lastStudyDate: toDbDate(addDays(vnDate(now), -1)),
        remindEnabled: true,
        remindHour: { lte: vnHour(now) },
        user: { role: Role.STUDENT, status: UserStatus.ACTIVE },
        ...notRemindedToday,
      },
      include: { user: { select: { email: true, fullName: true } } },
    });
    const url = (
      this.config.get<string>('APP_URL') || 'http://localhost:5173'
    ).replace(/\/$/, '');
    let sent = 0;
    for (const s of due) {
      // Đánh dấu trước khi gửi: job chạy chồng nhau cũng chỉ nhắc một lần mỗi ngày
      const { count } = await this.prisma.userStreak.updateMany({
        where: { userId: s.userId, ...notRemindedToday },
        data: { lastRemindedDate: today },
      });
      if (count === 0) continue;
      sent++;
      await this.notifications.send([
        {
          userId: s.userId,
          type: NotificationType.STREAK,
          title: `Ngọn lửa ${s.current} ngày của bạn đang chờ`,
          body: 'Học một bài ngắn hôm nay là giữ được chuỗi.',
          link: '/courses',
        },
      ]);
      if (!this.mailer.enabled) continue;
      try {
        await this.mailer.send(
          s.user.email,
          `Ngọn lửa ${s.current} ngày của bạn đang chờ`,
          `Chào ${s.user.fullName},\n\n` +
            `Bạn đang có chuỗi ${s.current} ngày học. Khi nào rảnh, học một bài ngắn là giữ được chuỗi nhé: ${url}/streak\n\n` +
            `Không muốn nhận nhắc nữa? Bạn tắt được ở chính trang trên.\n\nQuizAce`,
        );
      } catch (e) {
        this.logger.warn(`Không gửi được email nhắc học: ${String(e)}`);
      }
    }
    return sent;
  }
}
