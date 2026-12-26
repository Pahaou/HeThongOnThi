import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import { JwtPayload } from '../auth/auth.types';
import {
  ConversationKind,
  ConversationStatus,
  CourseReviewStatus,
  NotificationType,
  Prisma,
  type Attachment,
  type Course,
  type Lesson,
} from '../generated/prisma/client';
import { InboxService } from '../inbox/inbox.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  assertEditable,
  canManageCourse,
  CHAPTER_CHECK_COUNT,
  isApproved,
} from './course-access';
import { courseNotice } from './manage.service';
import { StorageService } from './storage.service';

const TREE = {
  chapters: {
    orderBy: { position: 'asc' },
    include: {
      fixedQuestions: { orderBy: { position: 'asc' } },
      lessons: { orderBy: { position: 'asc' }, include: { attachments: true } },
    },
  },
} satisfies Prisma.CourseInclude;

type Tree = Prisma.CourseGetPayload<{ include: typeof TREE }>;

const courseInfo = (c: Course) => ({
  title: c.title,
  description: c.description,
  thumbnailUrl: c.thumbnailUrl,
  level: c.level,
  price: c.price,
});

const lessonContent = (l: Lesson) => ({
  type: l.type,
  title: l.title,
  videoUrl: l.videoUrl,
  content: l.content,
  importantNote: l.importantNote,
  durationSec: l.durationSec,
});

const fileKeys = (l: { attachments: Attachment[] }) =>
  l.attachments.map((a) => a.storageKey).sort();

const questionKeys = (c: Tree['chapters'][number]) =>
  c.fixedQuestions.map((q) => q.questionId).sort();

/** Cuộc trò chuyện về việc duyệt đăng; bản sửa dùng chung với khóa gốc. */
const publishReview = (course: Course) => ({
  userId: course.instructorId,
  kind: ConversationKind.PUBLISH_REVIEW,
  subject: course.title,
  courseId: course.revisionOfId ?? course.id,
});

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

// Khóa lớn có hàng trăm mục, mỗi mục một lệnh ghi
const TX = { timeout: 60_000 };

/** Gửi duyệt, duyệt, từ chối và bản sửa của khóa đã đăng (ADR-010). */
@Injectable()
export class ReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly inbox: InboxService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------- Giảng viên ----------

  async submit(actor: JwtPayload, courseId: string) {
    const course = await this.own(actor, courseId);
    assertEditable(course);
    const chapters = await this.prisma.chapter.findMany({
      where: { courseId },
      orderBy: { position: 'asc' },
      select: {
        title: true,
        _count: { select: { lessons: true, fixedQuestions: true } },
      },
    });
    const empty = chapters.filter((c) => c._count.lessons === 0);
    if (chapters.length === 0 || empty.length > 0) {
      throw new BadRequestException(
        chapters.length === 0
          ? 'Khóa học cần ít nhất một chương có mục trước khi gửi duyệt'
          : `Chương chưa có mục nào: ${empty.map((c) => c.title).join(', ')}`,
      );
    }
    const short = chapters.filter(
      (c) => c._count.fixedQuestions !== CHAPTER_CHECK_COUNT,
    );
    if (short.length > 0) {
      throw new BadRequestException(
        `Mỗi chương cần đúng ${CHAPTER_CHECK_COUNT} câu kiểm tra. Còn thiếu: ${short
          .map(
            (c) =>
              `"${c.title}" (${c._count.fixedQuestions}/${CHAPTER_CHECK_COUNT})`,
          )
          .join(', ')}`,
      );
    }
    const drafts = await this.prisma.courseDraft.count({ where: { courseId } });
    if (drafts > 0) {
      throw new ConflictException(
        `Còn ${drafts} mục đang soạn dở. Hãy mở mục có nhãn "Có nháp chưa lưu" rồi lưu hoặc hủy trước khi gửi duyệt`,
      );
    }
    await this.move(
      courseId,
      [CourseReviewStatus.DRAFT, CourseReviewStatus.REJECTED],
      { reviewStatus: CourseReviewStatus.PENDING },
      (tx) =>
        this.inbox.post(tx, {
          to: publishReview(course),
          senderId: actor.sub,
          fromAdmin: false,
          body: course.revisionOfId
            ? 'Gửi duyệt bản sửa của khóa học.'
            : 'Gửi duyệt đăng khóa học.',
        }),
    );
  }

  async withdraw(actor: JwtPayload, courseId: string) {
    const course = await this.own(actor, courseId);
    await this.move(
      courseId,
      [CourseReviewStatus.PENDING],
      { reviewStatus: CourseReviewStatus.DRAFT },
      (tx) => this.postWithdrawn(tx, course),
    );
  }

  /** Tạo bản sửa ẩn của khóa đã đăng, hoặc trả lại bản sửa đang có. */
  async openRevision(actor: JwtPayload, courseId: string) {
    const course = await this.own(actor, courseId);
    if (!isApproved(course) || course.revisionOfId) {
      throw new ConflictException('Khóa học chưa đăng, hãy sửa trực tiếp');
    }
    return this.prisma.$transaction(async (tx) => {
      // Bấm hai lần cùng lúc: lần sau chờ rồi nhận lại bản sửa của lần trước
      await tx.$queryRaw`SELECT id FROM courses WHERE id = ${courseId}::uuid FOR UPDATE`;
      const open = await tx.course.findFirst({
        where: { revisionOfId: courseId, deletedAt: null },
        select: { id: true },
      });
      if (open) return open;
      const live = await tx.course.findUniqueOrThrow({
        where: { id: courseId },
        include: TREE,
      });
      const newKeys = new Map<string, string>();
      const chapters = live.chapters.map((ch) => {
        const id = randomUUID();
        newKeys.set(`new:${ch.id}`, `new:${id}`);
        return {
          id,
          sourceId: ch.id,
          title: ch.title,
          position: ch.position,
          fixedQuestions: {
            create: ch.fixedQuestions.map(({ questionId, position }) => ({
              questionId,
              position,
            })),
          },
          lessons: {
            create: ch.lessons.map((l) => {
              const lessonId = randomUUID();
              newKeys.set(l.id, lessonId);
              return {
                ...lessonContent(l),
                id: lessonId,
                sourceId: l.id,
                position: l.position,
                attachments: {
                  create: l.attachments.map((a) => ({
                    fileName: a.fileName,
                    storageKey: a.storageKey,
                    mimeType: a.mimeType,
                    size: a.size,
                    createdAt: a.createdAt,
                  })),
                },
              };
            }),
          },
        };
      });
      const revision = await tx.course.create({
        data: {
          ...courseInfo(live),
          instructorId: live.instructorId,
          slug: `${live.slug}-ban-sua-${randomBytes(3).toString('hex')}`,
          revisionOfId: live.id,
          chapters: { create: chapters },
        },
        select: { id: true },
      });
      // Nháp mục soạn dở trước khi có bước duyệt thì theo sang bản sửa
      const drafts = await tx.courseDraft.findMany({
        where: { courseId },
        select: { id: true, lessonKey: true },
      });
      for (const d of drafts) {
        const lessonKey = newKeys.get(d.lessonKey ?? '');
        if (!lessonKey) continue;
        await tx.courseDraft.update({
          where: { id: d.id },
          data: { courseId: revision.id, lessonKey },
        });
      }
      return revision;
    }, TX);
  }

  async discardRevision(actor: JwtPayload, revisionId: string) {
    const revision = await this.own(actor, revisionId);
    if (!revision.revisionOfId) {
      throw new BadRequestException('Đây không phải bản sửa');
    }
    const files = await this.prisma.attachment.findMany({
      where: { lesson: { chapter: { courseId: revisionId } } },
      select: { storageKey: true },
    });
    // Admin vừa duyệt xong thì bản sửa đã thành nơi giữ mục bị gỡ, không được xóa
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.course.deleteMany({
        where: { id: revisionId, deletedAt: null },
      });
      if (count && revision.reviewStatus === CourseReviewStatus.PENDING) {
        await this.postWithdrawn(tx, revision);
      }
    });
    await this.storage.remove(files.map((f) => f.storageKey));
  }

  // ---------- Admin ----------

  async approve(courseId: string, seenUpdatedAt: string) {
    const news = await this.news(courseId);
    const removedFiles = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.course.updateMany({
        where: {
          id: courseId,
          reviewStatus: CourseReviewStatus.PENDING,
          updatedAt: new Date(seenUpdatedAt),
          deletedAt: null,
        },
        data: { reviewStatus: CourseReviewStatus.APPROVED, rejectReason: '' },
      });
      if (count === 0) {
        throw new ConflictException(
          'Khóa học vừa thay đổi hoặc không còn chờ duyệt. Hãy tải lại trang và xem lại trước khi duyệt',
        );
      }
      const course = await tx.course.findUniqueOrThrow({
        where: { id: courseId },
        include: TREE,
      });
      let files: string[] = [];
      if (course.revisionOfId) {
        files = await this.merge(tx, course, course.revisionOfId);
      } else {
        await tx.course.update({
          where: { id: courseId },
          data: { published: !course.lockedAt },
        });
      }
      const liveId = course.revisionOfId ?? course.id;
      const [title, body] = course.revisionOfId
        ? [
            'Bản sửa đã được duyệt',
            'Nội dung mới đã thay bản cũ, tiến độ của học viên được giữ nguyên.',
          ]
        : [
            'Khóa học đã được duyệt',
            'Học viên đã có thể xem khóa học của bạn.',
          ];
      await this.inbox.post(tx, {
        to: publishReview(course),
        fromAdmin: true,
        body: `${title}. ${body}`,
        status: ConversationStatus.CLOSED,
      });
      const learners = news
        ? await tx.enrollment.findMany({
            where: { courseId: liveId, course: { published: true } },
            select: { userId: true, course: { select: { slug: true } } },
          })
        : [];
      await this.notifications.send(
        [
          courseNotice({ ...course, id: liveId }, title, body),
          ...learners.map((e) => ({
            userId: e.userId,
            type: NotificationType.COURSE_UPDATE,
            title: `Khóa học có nội dung mới: ${course.title}`,
            body: news,
            link: `/courses/${e.course.slug}`,
          })),
        ],
        tx,
      );
      return files;
    }, TX);
    await this.storage.remove(removedFiles);
  }

  async reject(courseId: string, reason: string) {
    const course = await this.prisma.course.findFirst({
      where: { id: courseId, deletedAt: null },
    });
    if (!course) throw new NotFoundException('Không tìm thấy khóa học');
    await this.move(
      courseId,
      [CourseReviewStatus.PENDING],
      { reviewStatus: CourseReviewStatus.REJECTED, rejectReason: reason },
      async (tx) => {
        const title = course.revisionOfId
          ? 'Bản sửa bị từ chối'
          : 'Khóa học bị từ chối';
        await this.inbox.post(tx, {
          to: publishReview(course),
          fromAdmin: true,
          body: `${title}. Lý do: ${reason}`,
          status: ConversationStatus.CLOSED,
        });
        await this.notifications.send(
          [courseNotice(course, title, `Lý do: ${reason}`)],
          tx,
        );
      },
    );
  }

  /** Phần học viên cần biết khi bản sửa được duyệt; rỗng nếu chỉ đổi tên, giá, thứ tự hay gỡ bớt. */
  private async news(courseId: string): Promise<string> {
    const { revisionOfId } = await this.prisma.course.findUniqueOrThrow({
      where: { id: courseId },
      select: { revisionOfId: true },
    });
    if (!revisionOfId) return '';
    const added = (await this.changes(courseId)).filter((c) =>
      /^(Thêm|Sửa mục|Đổi tài liệu)/.test(c),
    );
    return added.slice(0, 3).join(', ') + (added.length > 3 ? '...' : '');
  }

  private postWithdrawn(tx: Prisma.TransactionClient, course: Course) {
    return this.inbox.post(tx, {
      to: publishReview(course),
      senderId: course.instructorId,
      fromAdmin: false,
      body: 'Đã rút yêu cầu duyệt.',
      status: ConversationStatus.CLOSED,
    });
  }

  /** Các thay đổi của bản sửa so với khóa đang đăng, để admin biết cần xem gì. */
  async changes(revisionId: string): Promise<string[]> {
    const revision = await this.prisma.course.findFirst({
      where: { id: revisionId, deletedAt: null },
      include: TREE,
    });
    if (!revision?.revisionOfId) {
      throw new NotFoundException('Không tìm thấy bản sửa');
    }
    const live = await this.prisma.course.findUniqueOrThrow({
      where: { id: revision.revisionOfId },
      include: TREE,
    });
    const out: string[] = [];
    if (!same(courseInfo(live), courseInfo(revision))) {
      out.push(
        live.price === revision.price
          ? 'Sửa thông tin chung'
          : `Sửa thông tin chung, giá từ ${live.price}đ thành ${revision.price}đ`,
      );
    }
    const oldChapters = new Map(live.chapters.map((c) => [c.id, c]));
    const oldLessons = new Map(
      live.chapters.flatMap((c) => c.lessons).map((l) => [l.id, l]),
    );
    for (const ch of revision.chapters) {
      const old = oldChapters.get(ch.sourceId ?? '');
      if (!old) out.push(`Thêm chương "${ch.title}"`);
      else if (old.title !== ch.title) {
        out.push(`Đổi tên chương "${old.title}" thành "${ch.title}"`);
      }
      if (old && !same(questionKeys(old), questionKeys(ch))) {
        out.push(`Đổi câu kiểm tra của chương "${ch.title}"`);
      }
      for (const l of ch.lessons) {
        const before = oldLessons.get(l.sourceId ?? '');
        if (!before) out.push(`Thêm mục "${l.title}"`);
        else {
          if (!same(lessonContent(before), lessonContent(l))) {
            out.push(`Sửa mục "${l.title}"`);
          }
          if (!same(fileKeys(before), fileKeys(l))) {
            out.push(`Đổi tài liệu của mục "${l.title}"`);
          }
        }
        oldLessons.delete(l.sourceId ?? '');
      }
      oldChapters.delete(ch.sourceId ?? '');
    }
    for (const ch of oldChapters.values()) out.push(`Xóa chương "${ch.title}"`);
    for (const l of oldLessons.values()) out.push(`Xóa mục "${l.title}"`);
    if (
      out.length === 0 &&
      !same(order(live, 'id'), order(revision, 'sourceId'))
    ) {
      out.push('Đổi thứ tự chương hoặc mục');
    }
    return out;
  }

  // ---------- Hỗ trợ ----------

  /**
   * Gộp bản sửa vào khóa đang đăng. Chương, mục cũ giữ nguyên id nên tiến độ và câu hỏi không đổi.
   * Phần bị gỡ chuyển sang bản sửa, và bản sửa thành nơi lưu trữ đã xóa mềm. Trả về file có thể đã thừa.
   */
  private async merge(
    tx: Prisma.TransactionClient,
    revision: Tree,
    liveId: string,
  ): Promise<string[]> {
    const live = await tx.course.findUniqueOrThrow({
      where: { id: liveId },
      include: TREE,
    });
    const oldLessons = new Map(
      live.chapters.flatMap((c) => c.lessons).map((l) => [l.id, l]),
    );
    const oldChapters = new Set(live.chapters.map((c) => c.id));
    // Chương gốc -> bản sao trong bản sửa, nơi nhận các mục bị gỡ
    const copyOf = new Map<string, string>();
    const files: string[] = [];

    for (const ch of revision.chapters) {
      const chapterId = ch.sourceId ?? ch.id;
      if (ch.sourceId) copyOf.set(ch.sourceId, ch.id);
      oldChapters.delete(chapterId);
      await tx.chapter.update({
        where: { id: chapterId },
        data: { courseId: liveId, title: ch.title, position: ch.position },
      });
      if (ch.sourceId) {
        await tx.chapterQuestion.deleteMany({ where: { chapterId } });
        await tx.chapterQuestion.updateMany({
          where: { chapterId: ch.id },
          data: { chapterId },
        });
      }
      for (const l of ch.lessons) {
        const old = oldLessons.get(l.sourceId ?? '');
        if (!old) {
          await tx.lesson.update({
            where: { id: l.id },
            data: { chapterId, sourceId: null },
          });
          continue;
        }
        oldLessons.delete(old.id);
        await tx.lesson.update({
          where: { id: old.id },
          data: { ...lessonContent(l), position: l.position },
        });
        const [before, after] = [fileKeys(old), fileKeys(l)];
        if (same(before, after)) continue;
        files.push(...before.filter((k) => !after.includes(k)));
        await tx.attachment.deleteMany({
          where: { lessonId: old.id, storageKey: { notIn: after } },
        });
        await tx.attachment.updateMany({
          where: { lessonId: l.id, storageKey: { notIn: before } },
          data: { lessonId: old.id },
        });
      }
    }

    await tx.chapter.updateMany({
      where: { id: { in: [...oldChapters] } },
      data: { courseId: revision.id },
    });
    for (const l of oldLessons.values()) {
      const chapterId = copyOf.get(l.chapterId);
      // Cả chương bị gỡ thì mục đi theo chương
      if (chapterId) {
        await tx.lesson.update({ where: { id: l.id }, data: { chapterId } });
      }
    }
    await tx.enrollment.updateMany({
      where: { lastLessonId: { in: [...oldLessons.keys()] } },
      data: { lastLessonId: null },
    });
    // Chương bị gỡ trả câu về ngân hàng, để giảng viên sửa hoặc dùng cho chương khác
    await tx.chapterQuestion.deleteMany({
      where: { chapter: { courseId: revision.id } },
    });
    // Bản sao đã gộp xong thì bỏ, chỉ còn phần bị gỡ
    await tx.lesson.deleteMany({
      where: { chapter: { courseId: revision.id }, sourceId: { not: null } },
    });
    if (oldLessons.size + oldChapters.size === 0) {
      await tx.course.delete({ where: { id: revision.id } });
    } else {
      await tx.course.update({
        where: { id: revision.id },
        data: { deletedAt: new Date() },
      });
    }
    await tx.course.update({
      where: { id: liveId },
      data: {
        ...courseInfo(revision),
        reviewStatus: CourseReviewStatus.APPROVED,
      },
    });
    return files;
  }

  /** Đổi trạng thái khi khóa còn đúng ở một trong các trạng thái from. */
  private async move(
    courseId: string,
    from: CourseReviewStatus[],
    data: Prisma.CourseUpdateManyMutationInput,
    then: (tx: Prisma.TransactionClient) => Promise<unknown>,
  ) {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.course.updateMany({
        where: { id: courseId, reviewStatus: { in: from }, deletedAt: null },
        data,
      });
      if (count === 0) {
        throw new ConflictException(
          'Trạng thái khóa học vừa thay đổi, hãy tải lại trang',
        );
      }
      await then(tx);
    });
  }

  private async own(actor: JwtPayload, courseId: string) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
    });
    if (!course || course.deletedAt) {
      throw new NotFoundException('Không tìm thấy khóa học');
    }
    if (!canManageCourse(course, actor)) {
      throw new ForbiddenException(
        'Bạn không phải giảng viên của khóa học này',
      );
    }
    return course;
  }
}

const order = (tree: Tree, key: 'id' | 'sourceId') =>
  tree.chapters.map((c) => [c[key], c.lessons.map((l) => l[key])]);
