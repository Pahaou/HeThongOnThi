import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { join } from 'node:path';
import type { JwtPayload } from '../auth/auth.types';
import { uploadDir } from '../courses/storage.service';
import {
  ConversationKind,
  ConversationStatus,
  CourseReviewStatus,
  NotificationType,
  Prisma,
  Role,
} from '../generated/prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { removeImage, storeImage } from '../site/site.service';
import { ListConversationsQuery, NewConversationDto } from './inbox.dto';

const PAGE_SIZE = 30;

interface Post {
  /** Đã biết cuộc trò chuyện, hoặc mô tả để tìm/tạo */
  to:
    | string
    | {
        userId: string;
        kind: ConversationKind;
        subject: string;
        courseId?: string;
        incidentId?: string;
      };
  /** Bỏ trống: hệ thống ghi thay cho bên gửi */
  senderId?: string;
  fromAdmin: boolean;
  body: string;
  imageKey?: string;
  /** Mặc định mở lại cuộc trò chuyện */
  status?: ConversationStatus;
}

/** Hộp thư giữa admin và giảng viên, học viên (ADR-012). */
@Injectable()
export class InboxService {
  /** Chung thư mục với ảnh báo lỗi cũ; ảnh chỉ người trong cuộc trò chuyện xem được */
  readonly dir: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    config: ConfigService,
  ) {
    this.dir = join(uploadDir(config), 'incidents');
  }

  /** Mỗi khóa một cuộc cho mỗi loại duyệt, mỗi người một cuộc cho mỗi sự cố; gửi tiếp thì dùng lại. */
  async post(tx: Prisma.TransactionClient, p: Post): Promise<string> {
    const side = p.fromAdmin ? 'userUnread' : 'adminUnread';
    const data = {
      status: p.status ?? ConversationStatus.OPEN,
      lastMessageAt: new Date(),
      [side]: { increment: 1 },
    };
    let id: string;
    if (typeof p.to === 'string') {
      id = p.to;
      await tx.conversation.update({ where: { id }, data });
    } else {
      const { courseId, incidentId, userId, kind, subject } = p.to;
      const create = { ...p.to, status: data.status, [side]: 1 };
      const row = courseId
        ? await tx.conversation.upsert({
            where: { courseId_kind: { courseId, kind } },
            create,
            update: { ...data, subject },
          })
        : incidentId
          ? await tx.conversation.upsert({
              where: { incidentId_userId: { incidentId, userId } },
              create,
              update: data,
            })
          : await tx.conversation.create({ data: create });
      id = row.id;
    }
    await tx.message.create({
      data: {
        conversationId: id,
        senderId: p.senderId,
        fromAdmin: p.fromAdmin,
        body: p.body,
        imageKey: p.imageKey,
      },
    });
    return id;
  }

  async create(
    user: JwtPayload,
    dto: NewConversationDto,
    file?: Express.Multer.File,
  ) {
    const { kind, subject } = dto;
    const id = await this.write(dto.body, file, (body, imageKey) => ({
      to: { userId: user.sub, kind, subject },
      senderId: user.sub,
      fromAdmin: false,
      body,
      imageKey,
    }));
    return { id };
  }

  async reply(
    user: JwtPayload,
    id: string,
    body: string | undefined,
    file?: Express.Multer.File,
  ) {
    const conversation = await this.own(user, id);
    const fromAdmin = user.role === Role.ADMIN;
    await this.write(body, file, (body, imageKey) => ({
      to: id,
      senderId: user.sub,
      fromAdmin,
      body,
      imageKey,
    }));
    if (fromAdmin) await this.notifyUser(conversation, body);
  }

  /** Một phản hồi tới mọi người trong sự cố, mỗi người nhận trong cuộc trò chuyện riêng của mình. */
  async broadcast(user: JwtPayload, incidentId: string, body: string) {
    const conversations = await this.prisma.conversation.findMany({
      where: { incidentId },
    });
    if (conversations.length === 0) {
      throw new NotFoundException('Không tìm thấy sự cố');
    }
    await this.prisma.$transaction(async (tx) => {
      for (const c of conversations) {
        await this.post(tx, {
          to: c.id,
          senderId: user.sub,
          fromAdmin: true,
          body,
          // Trả lời chung không mở lại cuộc đã xong
          status: c.status,
        });
      }
    });
    for (const c of conversations) await this.notifyUser(c, body);
    return { sent: conversations.length };
  }

  async list(user: JwtPayload, query: ListConversationsQuery) {
    const isAdmin = user.role === Role.ADMIN;
    const where: Prisma.ConversationWhereInput = {
      kind: query.kind,
      status: query.status,
      ...(!isAdmin && { userId: user.sub }),
      ...(isAdmin && {
        user: {
          role: query.role,
          ...(query.q && {
            OR: [
              { fullName: { contains: query.q, mode: 'insensitive' } },
              { email: { contains: query.q, mode: 'insensitive' } },
            ],
          }),
        },
      }),
    };
    const [total, rows] = await Promise.all([
      this.prisma.conversation.count({ where }),
      this.prisma.conversation.findMany({
        where,
        orderBy: { lastMessageAt: 'desc' },
        skip: (query.page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        include: {
          user: { select: { fullName: true, email: true, role: true } },
          messages: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            select: { body: true, fromAdmin: true },
          },
        },
      }),
    ]);
    return {
      total,
      pageSize: PAGE_SIZE,
      items: rows.map(({ messages, userUnread, adminUnread, ...c }) => ({
        ...c,
        unread: isAdmin ? adminUnread : userUnread,
        lastMessage: messages[0],
      })),
    };
  }

  async unread(user: JwtPayload) {
    const isAdmin = user.role === Role.ADMIN;
    const { _sum } = await this.prisma.conversation.aggregate({
      where: isAdmin ? {} : { userId: user.sub },
      _sum: { userUnread: true, adminUnread: true },
    });
    return { unread: (isAdmin ? _sum.adminUnread : _sum.userUnread) ?? 0 };
  }

  /** Mở cuộc trò chuyện là đã đọc. */
  async open(user: JwtPayload, id: string) {
    const conversation = await this.own(user, id);
    const isAdmin = user.role === Role.ADMIN;
    const [messages, person, course] = await Promise.all([
      // shortcut: chỉ 200 tin gần nhất, đủ cho trao đổi hỗ trợ; dài hơn thì thêm nút tải tin cũ
      this.prisma.message.findMany({
        where: { conversationId: id },
        orderBy: { createdAt: 'desc' },
        take: 200,
        select: {
          id: true,
          fromAdmin: true,
          body: true,
          imageKey: true,
          createdAt: true,
        },
      }),
      this.prisma.user.findUniqueOrThrow({
        where: { id: conversation.userId },
        select: { fullName: true, email: true, role: true },
      }),
      this.review(conversation.courseId),
      this.prisma.conversation.update({
        where: { id },
        data: isAdmin ? { adminUnread: 0 } : { userUnread: 0 },
      }),
    ]);
    return {
      id,
      kind: conversation.kind,
      status: conversation.status,
      subject: conversation.subject,
      user: person,
      course,
      messages: messages
        .reverse()
        .map(({ imageKey, ...m }) => ({ ...m, hasImage: !!imageKey })),
    };
  }

  async setStatus(id: string, status: ConversationStatus) {
    const { count } = await this.prisma.conversation.updateMany({
      where: { id },
      data: { status },
    });
    if (count === 0) {
      throw new NotFoundException('Không tìm thấy cuộc trò chuyện');
    }
  }

  async imagePath(user: JwtPayload, messageId: string) {
    const m = await this.prisma.message.findFirst({
      where: {
        id: messageId,
        ...(user.role !== Role.ADMIN && {
          conversation: { userId: user.sub },
        }),
      },
      select: { imageKey: true },
    });
    if (!m?.imageKey) throw new NotFoundException('Không tìm thấy ảnh');
    return join(this.dir, m.imageKey);
  }

  /** Lưu ảnh rồi ghi tin; ghi hỏng thì bỏ ảnh. */
  private async write(
    text: string | undefined,
    file: Express.Multer.File | undefined,
    build: (body: string, imageKey?: string) => Post,
  ) {
    if (!text && !file) {
      throw new BadRequestException('Nhập nội dung hoặc chọn ảnh');
    }
    const imageKey = file && (await storeImage(this.dir, file));
    try {
      return await this.prisma.$transaction((tx) =>
        this.post(tx, build(text ?? '', imageKey)),
      );
    } catch (e) {
      if (imageKey) await removeImage(this.dir, imageKey);
      throw e;
    }
  }

  private async notifyUser(
    c: { id: string; userId: string; subject: string },
    body?: string,
  ) {
    const link = `/inbox/${c.id}`;
    // Còn thông báo chưa đọc của cuộc này thì thôi, tránh mỗi tin một chuông
    const waiting = await this.prisma.notification.count({
      where: { userId: c.userId, link, readAt: null },
    });
    if (waiting) return;
    await this.notifications.send([
      {
        userId: c.userId,
        type: NotificationType.MESSAGE,
        title: `Tin nhắn mới từ quản trị viên: ${c.subject}`,
        body: body?.slice(0, 200) || 'Quản trị viên đã gửi một ảnh.',
        link,
      },
    ]);
  }

  private async own(user: JwtPayload, id: string) {
    const c = await this.prisma.conversation.findFirst({
      where: { id, ...(user.role !== Role.ADMIN && { userId: user.sub }) },
    });
    // Không phân biệt "không có" với "của người khác"
    if (!c) throw new NotFoundException('Không tìm thấy cuộc trò chuyện');
    return c;
  }

  /** Khóa học của cuộc trò chuyện và bản đang chờ duyệt (chính khóa đó hoặc bản sửa). */
  private async review(courseId: string | null) {
    if (!courseId) return null;
    const version = {
      id: true,
      slug: true,
      title: true,
      updatedAt: true,
      reviewStatus: true,
      revisionOfId: true,
    };
    const course = await this.prisma.course.findFirst({
      where: { id: courseId, deletedAt: null },
      select: {
        ...version,
        deleteRequestedAt: true,
        revisions: { where: { deletedAt: null }, select: version },
      },
    });
    if (!course) return null;
    const { revisions, deleteRequestedAt, ...self } = course;
    return {
      id: self.id,
      slug: self.slug,
      title: self.title,
      deleteRequestedAt,
      pending:
        [...revisions, self].find(
          (c) => c.reviewStatus === CourseReviewStatus.PENDING,
        ) ?? null,
    };
  }
}
