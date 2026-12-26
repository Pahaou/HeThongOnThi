import { Injectable, NotFoundException } from '@nestjs/common';
import { JwtPayload } from '../auth/auth.types';
import { Prisma, QuestionStatus } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CHAPTER_CHECK_COUNT,
  canManageCourse,
  canViewCourse,
} from './course-access';
import { ListCoursesQuery } from './dto/course.dto';
import { foldVietnamese } from './slug';
import { EnrollmentService } from './enrollment.service';

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly enrollments: EnrollmentService,
  ) {}

  async list(query: ListCoursesQuery) {
    const where: Prisma.CourseWhereInput = { published: true };
    if (query.q) {
      // shortcut: lọc trong bộ nhớ, đủ cho vài nghìn dòng; lớn hơn thì dùng extension unaccent.
      const needle = foldVietnamese(query.q);
      const rows = await this.prisma.course.findMany({
        where,
        select: { id: true, title: true, description: true },
      });
      where.id = {
        in: rows
          .filter((r) =>
            foldVietnamese(`${r.title}
${r.description}`).includes(needle),
          )
          .map((r) => r.id),
      };
    }

    const [total, courses] = await Promise.all([
      this.prisma.course.count({ where }),
      this.prisma.course.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        include: {
          instructor: { select: { id: true, fullName: true } },
          chapters: {
            select: { lessons: { select: { durationSec: true } } },
          },
          // Câu hỏi trong ngân hàng chung đang dùng, không tính câu cá nhân của học viên
          _count: {
            select: {
              questions: {
                where: { status: QuestionStatus.ACTIVE, ownerId: null },
              },
            },
          },
        },
      }),
    ]);

    return {
      total,
      page: query.page,
      pageSize: query.pageSize,
      items: courses.map(({ chapters, _count, ...course }) => {
        const lessons = chapters.flatMap((c) => c.lessons);
        return {
          ...course,
          lessonCount: lessons.length,
          questionCount: _count.questions,
          totalDurationSec: lessons.reduce((s, l) => s + l.durationSec, 0),
        };
      }),
    };
  }

  /** Thông tin khóa học và mục lục; không kèm nội dung bài học. */
  async detail(slug: string, viewer: JwtPayload | undefined) {
    const course = await this.prisma.course.findUnique({
      where: { slug },
      include: {
        instructor: { select: { id: true, fullName: true } },
        chapters: {
          orderBy: { position: 'asc' },
          select: {
            id: true,
            title: true,
            position: true,
            lessons: {
              orderBy: { position: 'asc' },
              select: {
                id: true,
                title: true,
                type: true,
                durationSec: true,
                position: true,
              },
            },
          },
        },
      },
    });
    const canManage = !!course && canManageCourse(course, viewer);
    const canView = !!course && canViewCourse(course, viewer);
    if (!course || (!course.published && !canView)) {
      throw new NotFoundException('Không tìm thấy khóa học');
    }
    const enrollment = viewer
      ? await this.enrollments.find(viewer.sub, course.id)
      : null;
    return {
      ...course,
      canManage,
      canView,
      enrollment: enrollment
        ? await this.enrollments.summary(enrollment)
        : null,
    };
  }

  async lesson(lessonId: string, viewer: JwtPayload) {
    const lesson = await this.prisma.lesson.findUnique({
      where: { id: lessonId },
      include: {
        attachments: {
          select: { id: true, fileName: true, mimeType: true, size: true },
          orderBy: { createdAt: 'asc' },
        },
        chapter: {
          select: {
            id: true,
            title: true,
            course: {
              select: {
                id: true,
                slug: true,
                title: true,
                published: true,
                instructorId: true,
                deletedAt: true,
              },
            },
          },
        },
      },
    });
    if (!lesson) throw new NotFoundException('Không tìm thấy bài học');
    const enrollment = await this.enrollments.assertCanLearn(
      lesson.chapter.course,
      viewer,
      'Không tìm thấy bài học',
    );
    const progress = enrollment
      ? await this.prisma.lessonProgress.findUnique({
          where: {
            enrollmentId_lessonId: { enrollmentId: enrollment.id, lessonId },
          },
        })
      : null;
    // Số câu ôn tập cuối bài (câu trong ngân hàng chung gắn với bài này)
    const [reviewCount, chapterQuestions] = await Promise.all([
      this.prisma.question.count({
        where: { lessonId, status: QuestionStatus.ACTIVE },
      }),
      this.prisma.chapterQuestion.count({
        where: {
          chapterId: lesson.chapterId,
          question: { status: QuestionStatus.ACTIVE },
        },
      }),
    ]);
    return {
      ...lesson,
      reviewCount,
      // Chương đủ câu hỏi để mở bài kiểm tra chương
      chapterCheckReady: chapterQuestions === CHAPTER_CHECK_COUNT,
      progress: progress && {
        positionSec: progress.positionSec,
        completed: progress.completedAt !== null,
      },
    };
  }

  async attachment(attachmentId: string, viewer: JwtPayload) {
    const attachment = await this.prisma.attachment.findUnique({
      where: { id: attachmentId },
      include: {
        lesson: { select: { chapter: { select: { course: true } } } },
      },
    });
    if (!attachment) throw new NotFoundException('Không tìm thấy tài liệu');
    await this.enrollments.assertCanLearn(
      attachment.lesson.chapter.course,
      viewer,
      'Không tìm thấy tài liệu',
    );
    return attachment;
  }
}
