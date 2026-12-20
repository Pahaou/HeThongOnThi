-- Mỗi học viên chỉ có một bài kiểm tra năng lực đang làm mỗi khóa: hai request bắt đầu cùng lúc
-- thì request sau đụng chỉ mục và dùng lại bài vừa tạo. Prisma schema không biểu diễn được
-- chỉ mục có điều kiện nên viết tay.
CREATE UNIQUE INDEX "practice_attempts_one_open_adaptive" ON "practice_attempts"("user_id", "course_id")
  WHERE "mode" = 'ADAPTIVE' AND "submitted_at" IS NULL;
