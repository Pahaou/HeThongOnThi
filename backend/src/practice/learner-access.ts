import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { JwtPayload } from '../auth/auth.types';
import { canManageCourse } from '../courses/course-access';
import { PrismaService } from '../prisma/prisma.service';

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
