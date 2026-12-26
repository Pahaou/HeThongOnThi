-- Hoàn thành chương: học xong mọi bài và đúng cả 10 câu của bài kiểm tra chương
ALTER TYPE "PracticeMode" ADD VALUE 'CHAPTER_CHECK';

CREATE TABLE "chapter_progress" (
    "enrollment_id" UUID NOT NULL,
    "chapter_id" UUID NOT NULL,
    "completed_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chapter_progress_pkey" PRIMARY KEY ("enrollment_id","chapter_id")
);

CREATE INDEX "chapter_progress_chapter_id_idx" ON "chapter_progress"("chapter_id");

ALTER TABLE "chapter_progress" ADD CONSTRAINT "chapter_progress_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "chapter_progress" ADD CONSTRAINT "chapter_progress_chapter_id_fkey" FOREIGN KEY ("chapter_id") REFERENCES "chapters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "practice_attempts" ADD COLUMN "chapter_id" UUID;

ALTER TABLE "practice_attempts" ADD CONSTRAINT "practice_attempts_chapter_id_fkey" FOREIGN KEY ("chapter_id") REFERENCES "chapters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Mỗi học viên một bài kiểm tra đang mở mỗi chương: mở được hai bài thì nộp bài này để xem đáp án
-- cho bài kia. Prisma schema không biểu diễn được chỉ mục có điều kiện nên viết tay.
CREATE UNIQUE INDEX "practice_attempts_one_open_chapter_check" ON "practice_attempts"("user_id", "chapter_id")
  WHERE "submitted_at" IS NULL;
