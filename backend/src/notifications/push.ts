import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job } from 'bullmq';
import webpush from 'web-push';
import { PrismaService } from '../prisma/prisma.service';
import { PUSH_QUEUE } from './notifications.service';

interface Subscription {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Web Push qua khóa VAPID trong biến môi trường; thiếu khóa thì tắt. */
@Injectable()
export class PushSender {
  readonly publicKey: string | null;
  private readonly vapid?: webpush.RequestOptions['vapidDetails'];

  constructor(config: ConfigService) {
    const publicKey = config.get<string>('VAPID_PUBLIC_KEY');
    const privateKey = config.get<string>('VAPID_PRIVATE_KEY');
    this.publicKey = publicKey && privateKey ? publicKey : null;
    if (publicKey && privateKey) {
      const subject =
        config.get<string>('VAPID_SUBJECT') ||
        config.get<string>('APP_URL') ||
        'http://localhost:5173';
      this.vapid = { subject, publicKey, privateKey };
    }
  }

  /** false: trình duyệt đã hủy đăng ký, không gửi được nữa. */
  async send(s: Subscription, payload: object): Promise<boolean> {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload),
        { vapidDetails: this.vapid, TTL: 24 * 3600, timeout: 10_000 },
      );
      return true;
    } catch (e) {
      if (
        e instanceof webpush.WebPushError &&
        [404, 410].includes(e.statusCode)
      ) {
        return false;
      }
      throw e;
    }
  }
}

@Processor(PUSH_QUEUE)
export class PushProcessor extends WorkerHost {
  private readonly logger = new Logger(PushProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly sender: PushSender,
  ) {
    super();
  }

  async process(job: Job<{ ids: string[] }>): Promise<void> {
    if (!this.sender.publicKey) return;
    const rows = await this.prisma.notification.findMany({
      where: { id: { in: job.data.ids } },
      include: { user: { select: { pushSubscriptions: true } } },
    });
    // Transaction tạo thông báo chưa xong hoặc đã hủy: thử lại vài lần rồi thôi
    if (rows.length === 0) throw new Error('Chưa thấy thông báo');
    for (const { user, id, title, body, link } of rows) {
      for (const s of user.pushSubscriptions) {
        try {
          if (!(await this.sender.send(s, { id, title, body, link }))) {
            await this.prisma.pushSubscription.deleteMany({
              where: { id: s.id },
            });
          }
        } catch (e) {
          this.logger.warn(`Không gửi được thông báo đẩy: ${String(e)}`);
        }
      }
    }
  }
}
