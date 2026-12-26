-- CreateEnum
CREATE TYPE "CourseReviewStatus" AS ENUM ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "courses" ADD COLUMN     "deleted_at" TIMESTAMPTZ,
ADD COLUMN     "reject_reason" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "review_status" "CourseReviewStatus" NOT NULL DEFAULT 'DRAFT',
ADD COLUMN     "revision_of_id" UUID;

-- AlterTable
ALTER TABLE "chapters" ADD COLUMN     "source_id" UUID;

-- AlterTable
ALTER TABLE "lessons" ADD COLUMN     "source_id" UUID;

-- DropIndex
DROP INDEX "attachments_storage_key_key";

-- CreateIndex
CREATE INDEX "attachments_storage_key_idx" ON "attachments"("storage_key");

-- CreateIndex
CREATE INDEX "courses_revision_of_id_idx" ON "courses"("revision_of_id");

-- AddForeignKey
ALTER TABLE "courses" ADD CONSTRAINT "courses_revision_of_id_fkey" FOREIGN KEY ("revision_of_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Khóa đang hiện, hoặc đã từng có học viên hay người mua, là khóa đã đăng
UPDATE "courses" c SET "review_status" = 'APPROVED'
WHERE c."published" OR c."locked_at" IS NOT NULL
  OR EXISTS (SELECT 1 FROM "enrollments" e WHERE e."course_id" = c."id" AND e."user_id" <> c."instructor_id")
  OR EXISTS (SELECT 1 FROM "orders" o WHERE o."course_id" = c."id");
