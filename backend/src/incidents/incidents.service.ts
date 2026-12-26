import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { uploadDir } from '../courses/storage.service';
import {
  IncidentFeature,
  IncidentStatus,
  Prisma,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { sniffImage } from '../site/site.service';
import { ReportDto } from './incidents.dto';
import { MaintenanceService } from './maintenance.service';

const NEXT: Partial<Record<IncidentStatus, IncidentStatus>> = {
  NEW: IncidentStatus.IN_PROGRESS,
  IN_PROGRESS: IncidentStatus.RESOLVED,
};

const INCLUDE = {
  reports: {
    orderBy: { createdAt: 'asc' },
    include: { user: { select: { id: true, fullName: true, email: true } } },
  },
  _count: { select: { reports: true } },
} satisfies Prisma.IncidentInclude;

@Injectable()
export class IncidentsService {
  /** Tách khỏi ảnh giao diện (công khai): ảnh báo lỗi chỉ admin xem */
  private readonly dir: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly maintenance: MaintenanceService,
    config: ConfigService,
  ) {
    this.dir = join(uploadDir(config), 'incidents');
  }

  async report(
    userId: string,
    dto: ReportDto,
    file: Express.Multer.File | undefined,
  ) {
    const imageKey = file && (await this.saveImage(file));
    let replaced: string | null = null;
    try {
      replaced = await this.attach(userId, dto, imageKey);
    } catch (e) {
      if (imageKey) await this.removeImage(imageKey);
      throw e;
    }
    if (replaced && imageKey) await this.removeImage(replaced);
  }

  /** Gộp vào sự cố đang mở cùng chức năng và mã lỗi; trả về ảnh cũ của người báo, nếu có. */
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
      const key = { incidentId_userId: { incidentId: id, userId } };
      const old = await tx.incidentReport.findUnique({ where: key });
      await tx.incidentReport.upsert({
        where: key,
        create: {
          incidentId: id,
          userId,
          message: dto.message ?? '',
          draftId: dto.draftId,
          imageKey,
        },
        // Báo lại mà bỏ trống thì giữ mô tả và ảnh đã gửi
        update: {
          message: dto.message || undefined,
          draftId: dto.draftId,
          imageKey,
          reportCount: { increment: 1 },
        },
      });
      return old?.imageKey ?? null;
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
    return [...open, ...resolved].map(({ _count, ...i }) => ({
      ...i,
      affected: _count.reports,
      reports: i.reports.map(({ imageKey, ...r }) => ({
        ...r,
        hasImage: !!imageKey,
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
    });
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
      if (made.some((c) => c.id === r.draftId)) {
        return `/manage/courses/${r.draftId}`;
      }
      const mine = drafts.filter((d) => d.instructorId === r.userId);
      const draft = mine.find((d) => d.id === r.draftId);
      if (draft?.courseId) return `/manage/courses/${draft.courseId}`;
      const draftId = r.draftId ?? mine.find((d) => !d.courseId)?.id;
      return `/manage/courses/new${draftId ? `?draft=${draftId}` : ''}`;
    };
    await tx.notification.createMany({
      data: reports.map((r) => ({
        userId: r.userId,
        title: 'Sự cố bạn báo đã được khắc phục',
        body: 'Cảm ơn bạn đã báo lỗi. Bạn có thể mở lại bản nháp và soạn tiếp.',
        link: link(r),
      })),
    });
  }

  async imagePath(reportId: string) {
    const r = await this.prisma.incidentReport.findUnique({
      where: { id: reportId },
    });
    if (!r?.imageKey) throw new NotFoundException('Không tìm thấy ảnh');
    return join(this.dir, r.imageKey);
  }

  private async saveImage(file: Express.Multer.File) {
    const ext = sniffImage(file.buffer);
    if (!ext) {
      throw new BadRequestException('Chỉ nhận ảnh PNG, JPG, WEBP hoặc GIF');
    }
    const name = `${randomUUID()}.${ext}`;
    await mkdir(this.dir, { recursive: true });
    await writeFile(join(this.dir, name), file.buffer);
    return name;
  }

  private removeImage(name: string) {
    return unlink(join(this.dir, name)).catch(() => undefined);
  }
}
