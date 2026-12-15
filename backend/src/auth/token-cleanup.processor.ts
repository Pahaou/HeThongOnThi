import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnModuleInit } from '@nestjs/common';
import { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';

export const TOKEN_CLEANUP_QUEUE = 'token-cleanup';
const DAY_MS = 24 * 60 * 60 * 1000;
const KEEP_EXPIRED_MS = 7 * DAY_MS;

/**
 * Dọn refresh token mỗi ngày: mỗi lần làm mới phiên tạo một dòng nên bảng chỉ
 * có lớn thêm. Token đã thu hồi mà chưa hết hạn phải giữ lại, vì nhờ nó mới
 * phát hiện được token cũ bị dùng lại.
 */
@Processor(TOKEN_CLEANUP_QUEUE)
export class TokenCleanupProcessor extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(TokenCleanupProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(TOKEN_CLEANUP_QUEUE) private readonly queue: Queue,
  ) {
    super();
  }

  async onModuleInit() {
    await this.queue.upsertJobScheduler(
      'cleanup',
      { every: DAY_MS },
      { name: 'cleanup', opts: { removeOnComplete: true, removeOnFail: 100 } },
    );
  }

  async process(): Promise<void> {
    const { count } = await this.prisma.refreshToken.deleteMany({
      where: { expiresAt: { lt: new Date(Date.now() - KEEP_EXPIRED_MS) } },
    });
    if (count > 0) this.logger.log(`Dọn ${count} refresh token hết hạn`);
  }
}
