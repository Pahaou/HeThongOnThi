-- Câu cá nhân (PERSONAL) luôn có chủ sở hữu, và chỉ câu cá nhân mới có chủ sở hữu (ADR-006).
-- Tách khỏi migration thêm giá trị enum vì Postgres không cho dùng giá trị enum mới trong cùng transaction.
ALTER TABLE "questions" ADD CONSTRAINT "questions_personal_owner_check"
  CHECK (("status" = 'PERSONAL') = ("owner_id" IS NOT NULL));
