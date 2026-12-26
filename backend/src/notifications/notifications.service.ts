import { InjectQueue } from '@nestjs/bullmq';
import { Injectable, Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import { NotificationType, Prisma, Role } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export const PUSH_QUEUE = 'push';

export interface Notice {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  link?: string | null;
}

/** Chuông trên web và thông báo đẩy. Admin không nhận: việc của admin nằm trong Hộp thư. */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(PUSH_QUEUE) private readonly queue: Queue<{ ids: string[] }>,
  ) {}

  /** Bỏ qua loại người nhận đã tắt. Truyền tx để thông báo chỉ có khi việc chính thành công. */
  async send(notices: Notice[], tx: Prisma.TransactionClient = this.prisma) {
    if (notices.length === 0) return;
    const users = await tx.user.findMany({
      where: {
        id: { in: [...new Set(notices.map((n) => n.userId))] },
        role: { not: Role.ADMIN },
      },
      select: { id: true, mutedNotifications: true },
    });
    const muted = new Map(users.map((u) => [u.id, u.mutedNotifications]));
    const rows = await tx.notification.createManyAndReturn({
      data: notices.filter(
        (n) => muted.get(n.userId)?.includes(n.type) === false,
      ),
      select: { id: true },
    });
    if (rows.length === 0) return;
    // Trễ một chút cho transaction kịp ghi xong. Không chờ: Redis lỗi thì chuông trên web vẫn có
    this.queue
      .add(
        'push',
        { ids: rows.map((r) => r.id) },
        {
          delay: 1000,
          attempts: 4,
          backoff: { type: 'exponential', delay: 5000 },
          removeOnComplete: true,
          removeOnFail: 100,
        },
      )
      .catch((e: Error) =>
        this.logger.warn(`Không xếp hàng thông báo đẩy: ${e.message}`),
      );
  }

  async list(userId: string) {
    const [unread, items] = await Promise.all([
      this.prisma.notification.count({ where: { userId, readAt: null } }),
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    ]);
    return { unread, items };
  }

  /** Không truyền id: đánh dấu tất cả. */
  async markRead(userId: string, id?: string) {
    await this.prisma.notification.updateMany({
      where: { userId, id, readAt: null },
      data: { readAt: new Date() },
    });
  }
}
