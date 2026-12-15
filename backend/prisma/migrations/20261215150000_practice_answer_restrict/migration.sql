-- Xóa câu hỏi không còn kéo theo lịch sử làm bài của học viên
-- DropForeignKey
ALTER TABLE "practice_answers" DROP CONSTRAINT "practice_answers_question_id_fkey";

-- AddForeignKey
ALTER TABLE "practice_answers" ADD CONSTRAINT "practice_answers_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
