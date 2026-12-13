-- CreateEnum
CREATE TYPE "CourseLevel" AS ENUM ('THCS', 'THPT');

-- AlterTable
ALTER TABLE "courses" ADD COLUMN "level" "CourseLevel";

-- Khóa ôn thi THPT đã có (slug kết thúc bằng -thpt)
UPDATE "courses" SET "level" = 'THPT' WHERE "slug" LIKE '%-thpt';
