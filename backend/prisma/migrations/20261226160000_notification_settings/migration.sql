-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('COURSE', 'INCIDENT', 'MESSAGE', 'STREAK', 'EXAM_RESULT', 'PROGRESS', 'CORAL', 'COURSE_UPDATE');

-- AlterTable: thông báo đã có đều là của khóa học, trừ thông báo khắc phục sự cố
ALTER TABLE "notifications" ADD COLUMN     "type" "NotificationType" NOT NULL DEFAULT 'COURSE';
UPDATE "notifications" SET "type" = 'INCIDENT' WHERE "title" = 'Sự cố bạn báo đã được khắc phục';
ALTER TABLE "notifications" ALTER COLUMN "type" DROP DEFAULT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "muted_notifications" "NotificationType"[];
UPDATE "users" SET "muted_notifications" = '{}';

-- AlterTable: bài đã chấm trước đây không báo lại
ALTER TABLE "exam_attempts" ADD COLUMN     "result_notified_at" TIMESTAMPTZ;
UPDATE "exam_attempts" SET "result_notified_at" = CURRENT_TIMESTAMP WHERE "status" = 'GRADED';

-- CreateTable
CREATE TABLE "push_subscriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");

-- CreateIndex
CREATE INDEX "push_subscriptions_user_id_idx" ON "push_subscriptions"("user_id");

-- AddForeignKey
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
