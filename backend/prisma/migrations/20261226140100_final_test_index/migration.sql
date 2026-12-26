-- Tách khỏi migration trước: Postgres không cho dùng giá trị enum mới trong cùng transaction vừa thêm nó
CREATE UNIQUE INDEX "practice_attempts_one_open_final_test" ON "practice_attempts"("user_id", "course_id")
  WHERE "submitted_at" IS NULL AND "mode" = 'FINAL_TEST';
