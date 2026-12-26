-- AlterEnum
ALTER TYPE "PracticeMode" ADD VALUE 'FINAL_TEST';

-- AlterTable
ALTER TABLE "enrollments" ADD COLUMN     "completed_at" TIMESTAMPTZ;

-- CreateTable
CREATE TABLE "chapter_questions" (
    "chapter_id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "chapter_questions_pkey" PRIMARY KEY ("chapter_id","question_id")
);

-- CreateIndex
CREATE INDEX "chapter_questions_question_id_idx" ON "chapter_questions"("question_id");

-- AddForeignKey
ALTER TABLE "chapter_questions" ADD CONSTRAINT "chapter_questions_chapter_id_fkey" FOREIGN KEY ("chapter_id") REFERENCES "chapters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chapter_questions" ADD CONSTRAINT "chapter_questions_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Khóa cũ: tạm lấy 10 câu hợp lệ đầu tiên gắn với các mục của chương
INSERT INTO "chapter_questions" ("chapter_id", "question_id", "position")
SELECT x.chapter_id, x.question_id, x.rn - 1 FROM (
  SELECT ch.id AS chapter_id, q.id AS question_id,
         row_number() OVER (PARTITION BY ch.id ORDER BY q.created_at, q.id) AS rn
  FROM chapters ch
  JOIN lessons l ON l.chapter_id = ch.id
  JOIN questions q ON q.lesson_id = l.id AND q.course_id = ch.course_id
  WHERE q.status = 'ACTIVE' AND q.owner_id IS NULL
    AND EXISTS (SELECT 1 FROM question_options o WHERE o.question_id = q.id AND o.is_correct)
    AND NOT EXISTS (SELECT 1 FROM chapter_questions cq WHERE cq.chapter_id = ch.id)
) x WHERE x.rn <= 10;

-- Chương chưa đủ thì lấy thêm câu của chủ đề cùng tên, không lấy câu đã thuộc chương khác
INSERT INTO "chapter_questions" ("chapter_id", "question_id", "position")
SELECT x.chapter_id, x.question_id, x.have + x.rn - 1 FROM (
  SELECT ch.id AS chapter_id, q.id AS question_id, c.have,
         row_number() OVER (PARTITION BY ch.id ORDER BY q.created_at, q.id) AS rn
  FROM chapters ch
  CROSS JOIN LATERAL (SELECT count(*)::int AS have FROM chapter_questions cq WHERE cq.chapter_id = ch.id) c
  JOIN topics t ON t.course_id = ch.course_id AND t.name = ch.title
  JOIN questions q ON q.topic_id = t.id
  WHERE c.have < 10 AND q.status = 'ACTIVE' AND q.owner_id IS NULL
    AND EXISTS (SELECT 1 FROM question_options o WHERE o.question_id = q.id AND o.is_correct)
    AND NOT EXISTS (SELECT 1 FROM chapter_questions cq WHERE cq.question_id = q.id)
) x WHERE x.have + x.rn <= 10;
