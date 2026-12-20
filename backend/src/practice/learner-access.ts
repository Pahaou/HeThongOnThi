import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { JwtPayload } from '../auth/auth.types';
import { canManageCourse } from '../courses/course-access';
import { PracticeMode, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Lượt làm mà học viên đã được biết đúng sai: mọi lượt trừ kiểm tra năng lực chưa kết thúc.
 * Mọi chỗ đọc practice_answers.is_correct để trả cho học viên (giải thích, thống kê, câu sai, AI)
 * phải lọc theo điều kiện này, nếu không sẽ lộ đáp án giữa bài thích ứng.
 */
export const REVEALED_ATTEMPT = {
  OR: [
    { mode: { not: PracticeMode.ADAPTIVE } },
    { submittedAt: { not: null } },
  ],
} satisfies Prisma.PracticeAttemptWhereInput;

/** Như REVEALED_ATTEMPT, cho SQL thô với practice_attempts đặt tên là a */
export const REVEALED_ATTEMPT_SQL = Prisma.sql`(a.mode <> 'ADAPTIVE' OR a.submitted_at IS NOT NULL)`;

/** Học viên đã ghi danh khóa đang công bố, hoặc chủ khóa học, mới được ôn tập và xem thống kê. */
export async function assertLearner(
  prisma: PrismaService,
  user: JwtPayload,
  courseId: string,
): Promise<void> {
  const course = await prisma.course.findUnique({ where: { id: courseId } });
  if (course && canManageCourse(course, user)) return;
  if (!course?.published) {
    throw new NotFoundException('Không tìm thấy khóa học');
  }
  const enrollment = await prisma.enrollment.findUnique({
    where: { userId_courseId: { userId: user.sub, courseId } },
  });
  if (!enrollment) {
    throw new ForbiddenException('Bạn cần ghi danh khóa học để ôn tập');
  }
}
