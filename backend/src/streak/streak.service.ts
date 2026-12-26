import { Injectable, Logger } from '@nestjs/common';
import { NotificationType, Role } from '../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  addDays,
  CORAL_STAGES,
  fromDbDate,
  summarize,
  toDbDate,
  vnDate,
} from './streak-date';

@Injectable()
export class StreakService {
  private readonly logger = new Logger(StreakService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Ghi nhận một hoạt động học. Gọi bao nhiêu lần trong ngày cũng chỉ tính một.
   * Không bao giờ ném lỗi: chuỗi hỏng không được làm hỏng việc nộp bài.
   */
  async record(userId: string, at = new Date()): Promise<void> {
    try {
      const student = await this.prisma.user.count({
        where: { id: userId, role: Role.STUDENT },
      });
      if (!student) return;
      await this.prisma.$transaction(async (tx) => {
        // Khóa theo học viên: hai request cùng lúc tính lại lần lượt
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
        const { count } = await tx.studyDay.createMany({
          data: { userId, date: toDbDate(vnDate(at)) },
          skipDuplicates: true,
        });
        if (count === 0) return;
        // Tính lại từ lịch sử nên bài nộp muộn của ngày trước vẫn đúng
        const days = (
          await tx.studyDay.findMany({
            where: { userId },
            orderBy: { date: 'asc' },
          })
        ).map((d) => fromDbDate(d.date));
        const data = {
          ...summarize(days),
          lastStudyDate: toDbDate(days[days.length - 1]),
        };
        const old = await tx.userStreak.findUnique({ where: { userId } });
        await tx.userStreak.upsert({
          where: { userId },
          create: { userId, ...data },
          update: data,
        });
        // Ngày đầu đã có màn thắp lửa nên chỉ báo từ mốc thứ hai
        const stage = CORAL_STAGES.slice(1).find(
          ([days]) => days === data.current && days !== old?.current,
        );
        if (stage) {
          await this.notifications.send(
            [
              {
                userId,
                type: NotificationType.CORAL,
                title: `San hô của bạn lên mốc mới: ${stage[1]}`,
                body: `Chuỗi ${stage[0]} ngày học liên tiếp. Vào xem cây san hô của bạn.`,
                link: '/streak',
              },
            ],
            tx,
          );
        }
      });
    } catch (e) {
      this.logger.error(`Không ghi được chuỗi ngày học: ${String(e)}`);
    }
  }

  async status(userId: string, now = new Date()) {
    const today = vnDate(now);
    // Tuần bắt đầu từ thứ Hai
    const monday = addDays(today, -((new Date(today).getUTCDay() + 6) % 7));
    const week = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
    const [row, studied] = await Promise.all([
      this.prisma.userStreak.findUnique({ where: { userId } }),
      this.daysBetween(userId, week[0], week[6]),
    ]);
    const last = row?.lastStudyDate ? fromDbDate(row.lastStudyDate) : null;
    return {
      today,
      // Bỏ lỡ trọn một ngày thì chuỗi hiện tại là 0
      current: last && last >= addDays(today, -1) ? row!.current : 0,
      longest: row?.longest ?? 0,
      studiedToday: last === today,
      week: week.map((date) => ({ date, studied: studied.includes(date) })),
      remindEnabled: row?.remindEnabled ?? true,
      remindHour: row?.remindHour ?? 20,
    };
  }

  /** month dạng YYYY-MM */
  async calendar(userId: string, month: string) {
    const first = `${month}-01`;
    const next = new Date(first);
    next.setUTCMonth(next.getUTCMonth() + 1);
    return {
      month,
      days: await this.daysBetween(
        userId,
        first,
        addDays(fromDbDate(next), -1),
      ),
    };
  }

  async updateSettings(
    userId: string,
    data: { remindEnabled: boolean; remindHour: number },
  ) {
    await this.prisma.userStreak.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
    return this.status(userId);
  }

  /** Giành quyền hiện popup chúc mừng: true đúng một lần trong ngày đã thắp lửa. */
  async claimCelebration(userId: string, now = new Date()) {
    const today = toDbDate(vnDate(now));
    const { count } = await this.prisma.userStreak.updateMany({
      where: {
        userId,
        lastStudyDate: today,
        OR: [
          { lastCelebratedDate: null },
          { lastCelebratedDate: { lt: today } },
        ],
      },
      data: { lastCelebratedDate: today },
    });
    return { show: count === 1 };
  }

  private async daysBetween(userId: string, from: string, to: string) {
    const rows = await this.prisma.studyDay.findMany({
      where: { userId, date: { gte: toDbDate(from), lte: toDbDate(to) } },
      orderBy: { date: 'asc' },
    });
    return rows.map((d) => fromDbDate(d.date));
  }
}
