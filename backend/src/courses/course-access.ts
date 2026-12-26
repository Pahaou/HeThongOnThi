import { ForbiddenException } from '@nestjs/common';
import { JwtPayload } from '../auth/auth.types';
import { Role } from '../generated/prisma/client';

/** Số câu của bài kiểm tra chương; chương có ít câu hơn thì chưa mở kiểm tra. */
export const CHAPTER_CHECK_COUNT = 10;

/** Chỉ giảng viên sở hữu khóa học mới được sửa nội dung, soạn câu hỏi và tổ chức thi. */
export function canManageCourse(
  course: { instructorId: string },
  user: JwtPayload | undefined,
): boolean {
  return !!user && user.sub === course.instructorId;
}

/** Chủ khóa học hoặc admin xem được bản nháp (admin chỉ xem, không sửa). */
export function canViewCourse(
  course: { instructorId: string },
  user: JwtPayload | undefined,
): boolean {
  return canManageCourse(course, user) || user?.role === Role.ADMIN;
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
