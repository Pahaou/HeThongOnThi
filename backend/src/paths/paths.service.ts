import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { JwtPayload } from '../auth/auth.types';
import {
  assertAdminOnlyPublished,
  canManageCourse,
  canViewCourse,
} from '../courses/course-access';
import { slugify } from '../courses/slug';
import { PracticeMode, Prisma, Role } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreatePathDto,
  SetPathCoursesDto,
  UnlockRuleDto,
  UpdatePathDto,
} from './dto/path.dto';

/** V1 chỉ có một loại luật mở khóa (docs/specs/kiem-tra-thich-ung.md, path-unlock) */
export interface UnlockRule {
  type: 'ADAPTIVE_SCORE';
  minScore: number;
}

const COURSE_CARD_SELECT = {
  id: true,
  slug: true,
  title: true,
  description: true,
  thumbnailUrl: true,
  published: true,
  deletedAt: true,
  instructorId: true,
  instructor: { select: { id: true, fullName: true } },
  chapters: { select: { _count: { select: { lessons: true } } } },
} as const;

function canManagePath(path: { createdById: string }, user: JwtPayload) {
  return user.sub === path.createdById;
}

/** Người tạo hoặc admin xem được lộ trình nháp. */
function canViewPath(path: { createdById: string }, user: JwtPayload) {
  return canManagePath(path, user) || user.role === Role.ADMIN;
}

function percent(done: number, total: number): number {
  return total === 0 ? 0 : Math.round((done / total) * 100);
}

@Injectable()
export class PathsService {
  constructor(private readonly prisma: PrismaService) {}

  // ---------- Công khai ----------

  async list() {
    const paths = await this.prisma.learningPath.findMany({
      where: { published: true },
      orderBy: { createdAt: 'desc' },
      include: {
        createdBy: { select: { id: true, fullName: true } },
        courses: {
          where: { course: { published: true } },
          select: { courseId: true },
        },
      },
    });
    return paths.map(({ courses, ...path }) => ({
      ...path,
      courseCount: courses.length,
    }));
  }

  /**
   * Lộ trình kèm các khóa theo thứ tự. Khách và học viên chỉ thấy khóa đã
   * công bố; người đăng nhập thấy thêm tiến độ của mình trên từng khóa.
   */
  async detail(slug: string, viewer: JwtPayload | undefined) {
    const path = await this.prisma.learningPath.findUnique({
      where: { slug },
      include: {
        createdBy: { select: { id: true, fullName: true } },
        courses: {
          orderBy: { position: 'asc' },
          include: { course: { select: COURSE_CARD_SELECT } },
        },
      },
    });
    const canManage = !!path && !!viewer && canManagePath(path, viewer);
    const canView = !!path && !!viewer && canViewPath(path, viewer);
    if (!path || (!path.published && !canView)) {
      throw new NotFoundException('Không tìm thấy lộ trình');
    }

    const visibleRows = path.courses.filter(
      (pc) => pc.course.published || canViewCourse(pc.course, viewer),
    );
    const visible = visibleRows.map((pc) => pc.course);
    const [progress, best] = viewer
      ? await Promise.all([
          this.progressByCourse(
            viewer.sub,
            visible.map((c) => c.id),
          ),
          this.bestAdaptiveScores(
            viewer.sub,
            visible.map((c) => c.id),
          ),
        ])
      : [
          new Map<string, { enrolled: boolean; completed: number }>(),
          new Map<string, number>(),
        ];

    let totalLessons = 0;
    let completedLessons = 0;
    const courses = visible.map(
      ({ chapters, instructorId: _, ...course }, i) => {
        const lessons = chapters.reduce((s, c) => s + c._count.lessons, 0);
        const p = progress.get(course.id);
        // Khóa mềm: chỉ ẩn nút vào học trên trang này, ghi danh và học từ danh mục vẫn được.
        // Khóa liền trước tính theo danh sách người xem thấy.
        const unlockRule = (visibleRows[i].unlockRule ??
          null) as UnlockRule | null;
        const prevBestScore =
          i > 0 ? (best.get(visible[i - 1].id) ?? null) : null;
        totalLessons += lessons;
        completedLessons += p?.completed ?? 0;
        return {
          ...course,
          totalLessons: lessons,
          enrolled: p?.enrolled ?? false,
          completedLessons: p?.completed ?? 0,
          progressPercent: percent(p?.completed ?? 0, lessons),
          unlockRule,
          prevBestScore,
          locked:
            !!unlockRule &&
            (prevBestScore === null || prevBestScore < unlockRule.minScore),
        };
      },
    );

    const { courses: _courses, ...info } = path;
    return {
      ...info,
      canManage,
      courses,
      totalLessons,
      completedLessons,
      progressPercent: viewer ? percent(completedLessons, totalLessons) : null,
    };
  }

  /** Điểm dự đoán cao nhất (bài kiểm tra năng lực đã xong) theo khóa. */
  private async bestAdaptiveScores(userId: string, courseIds: string[]) {
    const rows = await this.prisma.practiceAttempt.groupBy({
      by: ['courseId'],
      where: {
        userId,
        courseId: { in: courseIds },
        mode: PracticeMode.ADAPTIVE,
        submittedAt: { not: null },
      },
      _max: { score: true },
    });
    return new Map(
      rows
        .filter((r) => r._max.score !== null)
        .map((r) => [r.courseId, r._max.score!]),
    );
  }

  private async progressByCourse(userId: string, courseIds: string[]) {
    const enrollments = await this.prisma.enrollment.findMany({
      where: { userId, courseId: { in: courseIds } },
      select: {
        courseId: true,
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
    return new Map(
      enrollments.map((e) => [
        e.courseId,
        { enrolled: true, completed: e._count.progress },
      ]),
    );
  }

  // ---------- Quản lý ----------

  listManaged(actor: JwtPayload) {
    return this.prisma.learningPath.findMany({
      where: actor.role === Role.ADMIN ? {} : { createdById: actor.sub },
      orderBy: { updatedAt: 'desc' },
      include: {
        createdBy: { select: { id: true, fullName: true } },
        _count: { select: { courses: true } },
      },
    });
  }

  async create(actor: JwtPayload, dto: CreatePathDto) {
    return this.prisma.learningPath.create({
      data: {
        createdById: actor.sub,
        title: dto.title.trim(),
        description: dto.description ?? '',
        slug: await this.uniqueSlug(dto.title),
      },
    });
  }

  async getManaged(actor: JwtPayload, pathId: string) {
    await this.assertPath(actor, pathId);
    return this.prisma.learningPath.findUniqueOrThrow({
      where: { id: pathId },
      include: {
        courses: {
          orderBy: { position: 'asc' },
          include: {
            course: {
              select: {
                id: true,
                slug: true,
                title: true,
                published: true,
                instructor: { select: { id: true, fullName: true } },
              },
            },
          },
        },
      },
    });
  }

  async update(actor: JwtPayload, pathId: string, dto: UpdatePathDto) {
    await this.assertPath(actor, pathId, true);
    assertAdminOnlyPublished(dto, actor);
    if (dto.published) {
      const count = await this.prisma.learningPathCourse.count({
        where: { pathId, course: { published: true } },
      });
      if (count === 0) {
        throw new BadRequestException(
          'Lộ trình cần ít nhất một khóa học đã công bố trước khi công bố',
        );
      }
    }
    return this.prisma.learningPath.update({
      where: { id: pathId },
      data: {
        title: dto.title?.trim(),
        description: dto.description,
        published: dto.published,
      },
    });
  }

  async remove(actor: JwtPayload, pathId: string) {
    await this.assertPath(actor, pathId, true);
    await this.prisma.learningPath.delete({ where: { id: pathId } });
  }

  /**
   * Thay toàn bộ danh sách khóa theo thứ tự mới. Chỉ được thêm khóa đã
   * công bố, hoặc khóa nháp của chính mình.
   */
  async setCourses(actor: JwtPayload, pathId: string, dto: SetPathCoursesDto) {
    await this.assertPath(actor, pathId);
    const courses = await this.prisma.course.findMany({
      where: { id: { in: dto.courseIds } },
      select: {
        id: true,
        published: true,
        instructorId: true,
        deletedAt: true,
      },
    });
    const allowed = new Set(
      courses
        .filter((c) => c.published || canManageCourse(c, actor))
        .map((c) => c.id),
    );
    const invalid = dto.courseIds.filter((id) => !allowed.has(id));
    if (invalid.length > 0) {
      throw new BadRequestException(
        `Không thêm được ${invalid.length} khóa học (không tồn tại hoặc chưa công bố)`,
      );
    }

    // Luật mở khóa đi theo khóa khi đổi thứ tự; khóa lên đầu thì không còn khóa trước nên bỏ luật
    const rules = new Map(
      (
        await this.prisma.learningPathCourse.findMany({
          where: { pathId },
          select: { courseId: true, unlockRule: true },
        })
      ).map((r) => [r.courseId, r.unlockRule]),
    );
    await this.prisma.$transaction([
      this.prisma.learningPathCourse.deleteMany({ where: { pathId } }),
      this.prisma.learningPathCourse.createMany({
        data: dto.courseIds.map((courseId, position) => ({
          pathId,
          courseId,
          position,
          unlockRule:
            position > 0
              ? ((rules.get(courseId) ?? undefined) as
                  Prisma.InputJsonValue | undefined)
              : undefined,
        })),
      }),
      // Cập nhật updatedAt để lộ trình vừa sửa lên đầu danh sách quản lý
      this.prisma.learningPath.update({
        where: { id: pathId },
        data: { updatedAt: new Date() },
      }),
    ]);
    return this.getManaged(actor, pathId);
  }

  /** Đặt hoặc bỏ luật mở khóa của một khóa trong lộ trình (khóa đầu tiên không đặt được). */
  async setUnlockRule(
    actor: JwtPayload,
    pathId: string,
    courseId: string,
    dto: UnlockRuleDto,
  ) {
    await this.assertPath(actor, pathId);
    const row = await this.prisma.learningPathCourse.findUnique({
      where: { pathId_courseId: { pathId, courseId } },
    });
    if (!row) throw new NotFoundException('Khóa học không có trong lộ trình');
    if (row.position === 0 && dto.minScore !== null) {
      throw new BadRequestException(
        'Khóa đầu tiên của lộ trình không có khóa trước để đặt điều kiện mở khóa',
      );
    }
    const rule: UnlockRule | null =
      dto.minScore === null
        ? null
        : { type: 'ADAPTIVE_SCORE', minScore: dto.minScore };
    await this.prisma.learningPathCourse.update({
      where: { pathId_courseId: { pathId, courseId } },
      data: { unlockRule: rule ? { ...rule } : Prisma.DbNull },
    });
    return this.getManaged(actor, pathId);
  }

  private async uniqueSlug(title: string): Promise<string> {
    const base = slugify(title) || 'lo-trinh';
    let slug = base;
    while (await this.prisma.learningPath.findUnique({ where: { slug } })) {
      slug = `${base}-${randomBytes(3).toString('hex')}`;
    }
    return slug;
  }

  /** allowAdmin: chỉ dùng cho ẩn/hiện và xóa, nơi admin được phép. */
  private async assertPath(
    actor: JwtPayload,
    pathId: string,
    allowAdmin = false,
  ) {
    const path = await this.prisma.learningPath.findUnique({
      where: { id: pathId },
    });
    if (!path) throw new NotFoundException('Không tìm thấy lộ trình');
    const ok = allowAdmin
      ? canViewPath(path, actor)
      : canManagePath(path, actor);
    if (!ok) {
      throw new ForbiddenException('Bạn không phải người tạo lộ trình này');
    }
    return path;
  }
}
