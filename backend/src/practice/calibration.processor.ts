import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger, OnModuleInit } from '@nestjs/common';
import { Queue } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';
import { calibrateQuestions } from './calibration';

export const IRT_CALIBRATION_QUEUE = 'irt-calibration';
const DAY_MS = 24 * 60 * 60 * 1000;

/** Hiệu chỉnh độ khó IRT mỗi ngày; chạy tay bằng `npm run irt:calibrate`. */
@Processor(IRT_CALIBRATION_QUEUE)
export class CalibrationProcessor extends WorkerHost implements OnModuleInit {
  private readonly logger = new Logger(CalibrationProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(IRT_CALIBRATION_QUEUE) private readonly queue: Queue,
  ) {
    super();
  }

  async onModuleInit() {
    await this.queue.upsertJobScheduler(
      'calibrate',
      { every: DAY_MS },
      {
        name: 'calibrate',
        opts: { removeOnComplete: true, removeOnFail: 100 },
      },
    );
  }

  async process(): Promise<void> {
    const count = await calibrateQuestions(this.prisma);
    if (count > 0) this.logger.log(`Hiệu chỉnh độ khó ${count} câu`);
  }
}
