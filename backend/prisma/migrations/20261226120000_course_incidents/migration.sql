-- CreateEnum
CREATE TYPE "IncidentFeature" AS ENUM ('COURSE_CREATE', 'COURSE_EDIT', 'DRAFT_SAVE', 'ATTACHMENT_UPLOAD');

-- CreateEnum
CREATE TYPE "IncidentStatus" AS ENUM ('NEW', 'IN_PROGRESS', 'RESOLVED');

-- AlterTable
ALTER TABLE "courses" ADD COLUMN     "lock_reason" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "locked_at" TIMESTAMPTZ;

-- AlterTable
ALTER TABLE "lessons" ADD COLUMN     "important_note" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "course_drafts" (
    "id" UUID NOT NULL,
    "instructor_id" UUID NOT NULL,
    "course_id" UUID,
    "lesson_key" TEXT,
    "content" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "editor_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "course_drafts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incidents" (
    "id" UUID NOT NULL,
    "feature" "IncidentFeature" NOT NULL,
    "error_code" TEXT NOT NULL,
    "status" "IncidentStatus" NOT NULL DEFAULT 'NEW',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ,

    CONSTRAINT "incidents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "incident_reports" (
    "id" UUID NOT NULL,
    "incident_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "message" TEXT NOT NULL DEFAULT '',
    "image_key" TEXT,
    "draft_id" UUID,
    "report_count" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "incident_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feature_maintenance" (
    "feature" "IncidentFeature" NOT NULL,
    "reason" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expected_end_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "feature_maintenance_pkey" PRIMARY KEY ("feature")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "link" TEXT,
    "read_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "course_drafts_instructor_id_updated_at_idx" ON "course_drafts"("instructor_id", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "course_drafts_course_id_lesson_key_key" ON "course_drafts"("course_id", "lesson_key");

-- CreateIndex
CREATE INDEX "incidents_status_idx" ON "incidents"("status");

-- CreateIndex
CREATE INDEX "incident_reports_user_id_idx" ON "incident_reports"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "incident_reports_incident_id_user_id_key" ON "incident_reports"("incident_id", "user_id");

-- CreateIndex
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "course_drafts" ADD CONSTRAINT "course_drafts_instructor_id_fkey" FOREIGN KEY ("instructor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_drafts" ADD CONSTRAINT "course_drafts_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_reports" ADD CONSTRAINT "incident_reports_incident_id_fkey" FOREIGN KEY ("incident_id") REFERENCES "incidents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "incident_reports" ADD CONSTRAINT "incident_reports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Mỗi chức năng + mã lỗi chỉ có một sự cố đang mở. Prisma schema không biểu diễn được
-- chỉ mục có điều kiện nên viết tay.
CREATE UNIQUE INDEX "incidents_one_open" ON "incidents"("feature", "error_code") WHERE "status" <> 'RESOLVED';
