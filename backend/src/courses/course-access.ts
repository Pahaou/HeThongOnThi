import { ConflictException, ForbiddenException } from '@nestjs/common';
import { JwtPayload } from '../auth/auth.types';
import { CourseReviewStatus, Role } from '../generated/prisma/client';

/** Số câu của bài kiểm tra chương; chương có ít câu hơn thì chưa mở kiểm tra. */
export const CHAPTER_CHECK_COUNT = 10;

type Owned = { instructorId: string; deletedAt: Date | null };

/** Chỉ giảng viên sở hữu khóa học mới được sửa nội dung, soạn câu hỏi và tổ chức thi. */
export function canManageCourse(
  course: Owned,
  user: JwtPayload | undefined,
): boolean {
  return !!user && user.sub === course.instructorId && !course.deletedAt;
}

/** Chủ khóa học hoặc admin xem được bản nháp (admin chỉ xem, không sửa). */
export function canViewCourse(
  course: Owned,
  user: JwtPayload | undefined,
): boolean {
  return (
    canManageCourse(course, user) ||
    (user?.role === Role.ADMIN && !course.deletedAt)
  );
}

type Reviewed = { published: boolean; reviewStatus: CourseReviewStatus };

/** Khóa đã từng được duyệt đăng (có thể đang bị admin ẩn). */
export const isApproved = (course: Reviewed) =>
  course.published || course.reviewStatus === CourseReviewStatus.APPROVED;

/** Khóa đã đăng thì sửa trên bản sửa; đang chờ duyệt thì đứng yên để admin duyệt đúng bản đã xem. */
export function assertEditable(course: Reviewed): void {
  if (isApproved(course)) {
    throw new ConflictException({
      code: 'COURSE_APPROVED',
      message:
        'Khóa học đã đăng. Hãy bấm "Sửa khóa học" để tạo bản sửa rồi gửi duyệt',
    });
  }
  if (course.reviewStatus === CourseReviewStatus.PENDING) {
    throw new ConflictException(
      'Khóa học đang chờ duyệt. Hãy rút yêu cầu duyệt trước khi sửa',
    );
  }
}

/** Admin chỉ được đổi trạng thái công bố, không sửa nội dung. */
export function assertAdminOnlyPublished(dto: object, user: JwtPayload): void {
  if (
    user.role === Role.ADMIN &&
    Object.entries(dto).some(([k, v]) => k !== 'published' && v !== undefined)
  ) {
    throw new ForbiddenException('Quản trị viên chỉ được ẩn, hiện hoặc xóa');
  }
}
