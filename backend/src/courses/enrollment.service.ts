import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { JwtPayload } from '../auth/auth.types';
import {
  Enrollment,
  OrderStatus,
  PracticeMode,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StreakService } from '../streak/streak.service';
import { canManageCourse, canViewCourse } from './course-access';
import { ProgressDto } from './dto/progress.dto';

export interface EnrollmentSummary {
  enrolledAt: Date;
  lastLessonId: string | null;
  completedLessonIds: string[];
  completedChapterIds: string[];
  totalLessons: number;
  progressPercent: number;
  /** Lần đầu nộp bài test cuối khóa */
  completedAt: Date | null;
  finalTest: {
    unlocked: boolean;
    questionCount: number;
    bestScore: number | null;
  };
}

function percent(done: number, total: number): number {
  return total === 0 ? 0 : Math.round((done / total) * 100);
}

@Injectable()
export class EnrollmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly streaks: StreakService,
  ) {}

  /** Ghi danh; gọi lại nhiều lần vẫn chỉ có một bản ghi. */
  /** Khóa có phí: phải có đơn PAID, trừ người đã ghi danh từ trước */
  private async assertPaid(userId: string, courseId: string) {
    const [enrolled, paid] = await Promise.all([
      this.prisma.enrollment.count({ where: { userId, courseId } }),
      this.prisma.order.count({
        where: { userId, courseId, status: OrderStatus.PAID },
      }),
    ]);
    if (!enrolled && !paid) {
      throw new HttpException(
        'Khóa học có phí, vui lòng thanh toán trước khi ghi danh',
        HttpStatus.PAYMENT_REQUIRED,
      );
    }
  }

  async enroll(user: JwtPayload, courseId: string) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
    });
    if (!course || (!course.published && !canManageCourse(course, user))) {
      throw new NotFoundException('Không tìm thấy khóa học');
    }
    if (course.price > 0 && !canManageCourse(course, user)) {
      await this.assertPaid(user.sub, courseId);
    }
    const enrollment = await this.prisma.enrollment.upsert({
      where: { userId_courseId: { userId: user.sub, courseId } },
      update: {},
      create: { userId: user.sub, courseId },
    });
    return this.summary(enrollment);
  }

  find(userId: string, courseId: string) {
    return this.prisma.enrollment.findUnique({
      where: { userId_courseId: { userId, courseId } },
    });
  }

  /**
   * Chủ khóa học và admin luôn xem được (chỉ đọc, không có tiến độ). Người khác cần khóa đã công bố
   * và đã ghi danh. Trả về bản ghi ghi danh (null nếu là người quản lý).
   */
  async assertCanLearn(
    course: {
      id: string;
      published: boolean;
      instructorId: string;
      deletedAt: Date | null;
    },
    viewer: JwtPayload,
    notFoundMessage: string,
  ): Promise<Enrollment | null> {
    const enrollment = await this.find(viewer.sub, course.id);
    if (canViewCourse(course, viewer)) return enrollment;
    if (!course.published) throw new NotFoundException(notFoundMessage);
    if (enrollment) return enrollment;
    throw new ForbiddenException('Bạn cần ghi danh khóa học để xem bài này');
  }

  async summary(enrollment: Enrollment): Promise<EnrollmentSummary> {
    const { courseId } = enrollment;
    const [totalLessons, completed, chapters, all, best] = await Promise.all([
      this.prisma.lesson.count({
        where: { chapter: { courseId: enrollment.courseId } },
      }),
      this.prisma.lessonProgress.findMany({
        where: {
          enrollmentId: enrollment.id,
          completedAt: { not: null },
          // Mục đã gỡ khỏi khóa vẫn giữ tiến độ nhưng không tính phần trăm
          lesson: { chapter: { courseId: enrollment.courseId } },
        },
        select: { lessonId: true },
      }),
      this.prisma.chapterProgress.findMany({
        where: { enrollmentId: enrollment.id },
        select: { chapterId: true },
      }),
      this.prisma.chapter.findMany({
        where: { courseId },
        select: { id: true, _count: { select: { fixedQuestions: true } } },
      }),
      this.prisma.practiceAttempt.aggregate({
        where: {
          userId: enrollment.userId,
          courseId,
          mode: PracticeMode.FINAL_TEST,
        },
        _max: { score: true },
      }),
    ]);
    const done = new Set(chapters.map((p) => p.chapterId));
    return {
      enrolledAt: enrollment.enrolledAt,
      lastLessonId: enrollment.lastLessonId,
      completedLessonIds: completed.map((p) => p.lessonId),
      completedChapterIds: chapters.map((p) => p.chapterId),
      totalLessons,
      progressPercent: percent(completed.length, totalLessons),
      completedAt: enrollment.completedAt,
      finalTest: {
        unlocked: all.length > 0 && all.every((c) => done.has(c.id)),
        questionCount: all.reduce((s, c) => s + c._count.fixedQuestions, 0),
        bestScore: best._max.score,
      },
    };
  }

  /**
   * Ghi vị trí xem và/hoặc trạng thái hoàn thành, đồng thời đánh dấu
   * đây là bài học gần nhất. Gọi với body rỗng khi vừa mở bài.
   */
  async updateProgress(viewer: JwtPayload, lessonId: string, dto: ProgressDto) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      select: { chapter: { select: { courseId: true } } },
    });
    if (!lesson) throw new NotFoundException('Không tìm thấy bài học');
    const enrollment = await this.find(viewer.sub, lesson.chapter.courseId);
    if (!enrollment) {
      throw new ForbiddenException('Bạn cần ghi danh khóa học để lưu tiến độ');
    }

    const key = { enrollmentId: enrollment.id, lessonId };
    const existing = await this.prisma.lessonProgress.findUnique({
      where: { enrollmentId_lessonId: key },
    });
    // Đã hoàn thành thì giữ mốc thời gian đầu tiên; completed=false thì bỏ đánh dấu
    const completedAt =
      dto.completed === undefined
        ? existing?.completedAt
        : dto.completed
          ? (existing?.completedAt ?? new Date())
          : null;

    const [progress] = await this.prisma.$transaction([
      this.prisma.lessonProgress.upsert({
        where: { enrollmentId_lessonId: key },
        create: { ...key, positionSec: dto.positionSec ?? 0, completedAt },
        update: { positionSec: dto.positionSec, completedAt },
      }),
      this.prisma.enrollment.update({
        where: { id: enrollment.id },
        data: { lastLessonId: lessonId },
      }),
    ]);
    if (progress.completedAt && !existing?.completedAt) {
      await this.streaks.record(viewer.sub);
    }
    return {
      positionSec: progress.positionSec,
      completed: progress.completedAt !== null,
    };
  }

  /** Các khóa đã ghi danh, mới học gần đây xếp trước. */
  async myCourses(userId: string) {
    const enrollments = await this.prisma.enrollment.findMany({
      // Khóa bị ẩn chỉ còn hiện với chủ khóa; tiến độ giữ nguyên, hiện lại là học tiếp
      where: {
        userId,
        course: { OR: [{ published: true }, { instructorId: userId }] },
      },
      orderBy: { updatedAt: 'desc' },
      include: {
        course: {
          select: {
            id: true,
            slug: true,
            title: true,
            thumbnailUrl: true,
            instructor: { select: { id: true, fullName: true } },
            chapters: { select: { _count: { select: { lessons: true } } } },
          },
        },
        _count: {
          select: {
            progress: {
              where: {
                completedAt: { not: null },
                lesson: { chapter: { course: { deletedAt: null } } },
              },
            },
          },
        },
      },
    });
    return enrollments.map(({ course, _count, ...e }) => {
      const { chapters, ...info } = course;
      const totalLessons = chapters.reduce((s, c) => s + c._count.lessons, 0);
      return {
        ...info,
        enrolledAt: e.enrolledAt,
        lastLessonId: e.lastLessonId,
        completedAt: e.completedAt,
        completedLessons: _count.progress,
        totalLessons,
        progressPercent: percent(_count.progress, totalLessons),
      };
    });
  }
}
