-- CreateEnum
CREATE TYPE "ConversationKind" AS ENUM ('PUBLISH_REVIEW', 'DELETE_REVIEW', 'BUG', 'OTHER');

-- CreateEnum
CREATE TYPE "ConversationStatus" AS ENUM ('OPEN', 'CLOSED');

-- AlterEnum
ALTER TYPE "IncidentFeature" ADD VALUE 'LESSON';
ALTER TYPE "IncidentFeature" ADD VALUE 'PRACTICE';
ALTER TYPE "IncidentFeature" ADD VALUE 'EXAM';
ALTER TYPE "IncidentFeature" ADD VALUE 'PAYMENT';

-- CreateTable
CREATE TABLE "conversations" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "ConversationKind" NOT NULL,
    "status" "ConversationStatus" NOT NULL DEFAULT 'OPEN',
    "subject" TEXT NOT NULL,
    "course_id" UUID,
    "incident_id" UUID,
    "user_unread" INTEGER NOT NULL DEFAULT 0,
    "admin_unread" INTEGER NOT NULL DEFAULT 0,
    "last_message_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "messages" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "sender_id" UUID,
    "from_admin" BOOLEAN NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "image_key" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "conversations_user_id_last_message_at_idx" ON "conversations"("user_id", "last_message_at");

-- CreateIndex
CREATE INDEX "conversations_last_message_at_idx" ON "conversations"("last_message_at");

-- CreateIndex
CREATE UNIQUE INDEX "conversations_course_id_kind_key" ON "conversations"("course_id", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "conversations_incident_id_user_id_key" ON "conversations"("incident_id", "user_id");

-- CreateIndex
CREATE INDEX "messages_conversation_id_created_at_idx" ON "messages"("conversation_id", "created_at");

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "messages" ADD CONSTRAINT "messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Báo lỗi cũ: mô tả và ảnh chuyển thành tin nhắn đầu của cuộc trò chuyện
INSERT INTO "conversations" ("id", "user_id", "kind", "status", "subject", "incident_id", "admin_unread", "last_message_at", "created_at")
SELECT r.id, r.user_id, 'BUG', (CASE WHEN i.status = 'RESOLVED' THEN 'CLOSED' ELSE 'OPEN' END)::"ConversationStatus",
       'Báo lỗi ' || i.error_code, i.id, CASE WHEN i.status = 'RESOLVED' THEN 0 ELSE 1 END, r.updated_at, r.created_at
FROM "incident_reports" r JOIN "incidents" i ON i.id = r.incident_id;
INSERT INTO "messages" ("id", "conversation_id", "sender_id", "from_admin", "body", "image_key", "created_at")
SELECT gen_random_uuid(), r.id, r.user_id, false, COALESCE(NULLIF(r.message, ''), 'Báo lỗi ' || i.error_code), r.image_key, r.updated_at
FROM "incident_reports" r JOIN "incidents" i ON i.id = r.incident_id;

-- AlterTable
ALTER TABLE "incident_reports" DROP COLUMN "image_key",
DROP COLUMN "message";

-- Yêu cầu duyệt đang chờ: tạo sẵn cuộc trò chuyện để admin thấy trong hộp thư
WITH c AS (
  INSERT INTO "conversations" ("id", "user_id", "kind", "subject", "course_id", "admin_unread")
  SELECT gen_random_uuid(), p.instructor_id, 'PUBLISH_REVIEW', p.title, COALESCE(p.revision_of_id, p.id), 1
  FROM "courses" p WHERE p.review_status = 'PENDING' AND p.deleted_at IS NULL
  RETURNING id, user_id
)
INSERT INTO "messages" ("id", "conversation_id", "sender_id", "from_admin", "body")
SELECT gen_random_uuid(), id, user_id, false, 'Gửi duyệt đăng khóa học.' FROM c;
WITH c AS (
  INSERT INTO "conversations" ("id", "user_id", "kind", "subject", "course_id", "admin_unread")
  SELECT gen_random_uuid(), p.instructor_id, 'DELETE_REVIEW', p.title, p.id, 1
  FROM "courses" p WHERE p.delete_requested_at IS NOT NULL AND p.deleted_at IS NULL
  RETURNING id, user_id
)
INSERT INTO "messages" ("id", "conversation_id", "sender_id", "from_admin", "body")
SELECT gen_random_uuid(), id, user_id, false, 'Xin xóa khóa học.' FROM c;
