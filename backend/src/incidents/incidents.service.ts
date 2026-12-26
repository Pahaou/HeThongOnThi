import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  ConversationKind,
  ConversationStatus,
  IncidentFeature,
  IncidentStatus,
  NotificationType,
  Prisma,
  Role,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { InboxService } from '../inbox/inbox.service';
import { NotificationsService } from '../notifications/notifications.service';
import { removeImage, storeImage } from '../site/site.service';
import { ReportDto } from './incidents.dto';
import { MaintenanceService } from './maintenance.service';

const NEXT: Partial<Record<IncidentStatus, IncidentStatus>> = {
  NEW: IncidentStatus.IN_PROGRESS,
  IN_PROGRESS: IncidentStatus.RESOLVED,
};

const FEATURE_LABEL: Record<IncidentFeature, string> = {
  COURSE_CREATE: 'Tạo khóa học',
  COURSE_EDIT: 'Soạn khóa học',
  DRAFT_SAVE: 'Lưu nháp',
  ATTACHMENT_UPLOAD: 'Tài liệu đính kèm',
  LESSON: 'Học bài',
  PRACTICE: 'Luyện tập và kiểm tra',
  EXAM: 'Thi',
  PAYMENT: 'Ghi danh và thanh toán',
};

const INCLUDE = {
  reports: {
    orderBy: { createdAt: 'asc' },
    include: { user: { select: { id: true, fullName: true, email: true } } },
  },
  conversations: { select: { id: true, userId: true } },
  _count: { select: { reports: true } },
} satisfies Prisma.IncidentInclude;

@Injectable()
export class IncidentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly maintenance: MaintenanceService,
    private readonly inbox: InboxService,
    private readonly notifications: NotificationsService,
  ) {}

  async report(
    userId: string,
    dto: ReportDto,
    file: Express.Multer.File | undefined,
  ) {
    const { dir } = this.inbox;
    const imageKey = file && (await storeImage(dir, file));
    try {
      await this.attach(userId, dto, imageKey);
    } catch (e) {
      if (imageKey) await removeImage(dir, imageKey);
      throw e;
    }
  }

  /** Gộp vào sự cố đang mở cùng chức năng và mã lỗi, kèm một tin trong cuộc trò chuyện riêng của người báo. */
  private attach(userId: string, dto: ReportDto, imageKey?: string) {
    const { feature, errorCode } = dto;
    return this.prisma.$transaction(async (tx) => {
      // Khóa dòng sự cố để không lọt báo lỗi vào đúng lúc admin chuyển sang "Đã khắc phục".
      // Sự cố vừa đóng giữa hai lệnh thì vòng sau tạo sự cố mới.
      let id: string | undefined;
      while (!id) {
        await tx.$executeRaw`
          INSERT INTO incidents (id, feature, error_code)
          VALUES (${randomUUID()}::uuid, ${feature}::"IncidentFeature", ${errorCode})
          ON CONFLICT (feature, error_code) WHERE status <> 'RESOLVED' DO NOTHING`;
        const rows = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM incidents
          WHERE feature = ${feature}::"IncidentFeature" AND error_code = ${errorCode} AND status <> 'RESOLVED'
          FOR UPDATE`;
        id = rows[0]?.id;
      }
      await tx.incidentReport.upsert({
        where: { incidentId_userId: { incidentId: id, userId } },
        create: { incidentId: id, userId, draftId: dto.draftId },
        update: { draftId: dto.draftId, reportCount: { increment: 1 } },
      });
      const subject = `Lỗi ${FEATURE_LABEL[feature]} (${errorCode})`;
      await this.inbox.post(tx, {
        to: { userId, kind: ConversationKind.BUG, subject, incidentId: id },
        senderId: userId,
        fromAdmin: false,
        body: dto.message || subject,
        imageKey,
      });
    });
  }

  /** Sự cố chưa xong lên trước, nhiều người bị ảnh hưởng xếp trên. */
  async list() {
    const [open, resolved] = await Promise.all([
      this.prisma.incident.findMany({
        where: { status: { not: IncidentStatus.RESOLVED } },
        orderBy: [{ reports: { _count: 'desc' } }, { createdAt: 'asc' }],
        include: INCLUDE,
      }),
      this.prisma.incident.findMany({
        where: { status: IncidentStatus.RESOLVED },
        orderBy: { resolvedAt: 'desc' },
        take: 20,
        include: INCLUDE,
      }),
    ]);
    return [...open, ...resolved].map(({ _count, conversations, ...i }) => ({
      ...i,
      affected: _count.reports,
      reports: i.reports.map((r) => ({
        ...r,
        conversationId: conversations.find((c) => c.userId === r.userId)?.id,
      })),
    }));
  }

  async setStatus(id: string, status: IncidentStatus) {
    const incident = await this.prisma.incident.findUnique({ where: { id } });
    if (!incident) throw new NotFoundException('Không tìm thấy sự cố');
    if (NEXT[incident.status] !== status) {
      throw new ConflictException(
        'Sự cố phải đi theo thứ tự Mới, Đang xử lý, Đã khắc phục',
      );
    }
    const resolving = status === IncidentStatus.RESOLVED;
    if (
      resolving &&
      incident.feature === IncidentFeature.COURSE_CREATE &&
      (await this.maintenance.find(incident.feature))
    ) {
      throw new ConflictException(
        'Hãy tắt bảo trì trước khi chuyển sự cố sang Đã khắc phục',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.incident.updateMany({
        where: { id, status: incident.status },
        data: { status, resolvedAt: resolving ? new Date() : null },
      });
      if (count === 0) {
        throw new ConflictException('Sự cố vừa được người khác cập nhật');
      }
      if (resolving) await this.notifyAffected(tx, id);
    });
  }

  private async notifyAffected(tx: Prisma.TransactionClient, id: string) {
    const reports = await tx.incidentReport.findMany({
      where: { incidentId: id },
      include: { user: { select: { role: true } } },
    });
    const conversations = new Map<string, string>();
    for (const c of await tx.conversation.findMany({
      where: { incidentId: id },
    })) {
      conversations.set(c.userId, c.id);
      await this.inbox.post(tx, {
        to: c.id,
        fromAdmin: true,
        body: 'Sự cố đã được khắc phục. Cảm ơn bạn đã báo lỗi.',
        status: ConversationStatus.CLOSED,
      });
    }
    const userIds = reports.map((r) => r.userId);
    const drafts = await tx.courseDraft.findMany({
      where: { instructorId: { in: userIds } },
      orderBy: { updatedAt: 'desc' },
      select: { id: true, courseId: true, instructorId: true },
    });
    const draftIds = reports.flatMap((r) => r.draftId ?? []);
    // Nháp đã thành khóa học thì khóa mang đúng id của nháp
    const made = await tx.course.findMany({
      where: { id: { in: draftIds }, instructorId: { in: userIds } },
      select: { id: true },
    });
    const link = (r: (typeof reports)[number]) => {
      if (r.user.role !== Role.INSTRUCTOR) {
        return `/inbox/${conversations.get(r.userId) ?? ''}`;
      }
      if (made.some((c) => c.id === r.draftId)) {
        return `/manage/courses/${r.draftId}`;
      }
      const mine = drafts.filter((d) => d.instructorId === r.userId);
      const draft = mine.find((d) => d.id === r.draftId);
      if (draft?.courseId) return `/manage/courses/${draft.courseId}`;
      const draftId = r.draftId ?? mine.find((d) => !d.courseId)?.id;
      return `/manage/courses/new${draftId ? `?draft=${draftId}` : ''}`;
    };
    await this.notifications.send(
      reports.map((r) => ({
        userId: r.userId,
        type: NotificationType.INCIDENT,
        title: 'Sự cố bạn báo đã được khắc phục',
        body:
          r.user.role === Role.INSTRUCTOR
            ? 'Cảm ơn bạn đã báo lỗi. Bạn có thể mở lại bản nháp và soạn tiếp.'
            : 'Cảm ơn bạn đã báo lỗi. Bạn thử lại được rồi.',
        link: link(r),
      })),
      tx,
    );
  }
}
