-- CreateEnum
CREATE TYPE "CourseRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "course_requests" (
    "id" UUID NOT NULL,
    "instructor_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "status" "CourseRequestStatus" NOT NULL DEFAULT 'PENDING',
    "admin_note" TEXT NOT NULL DEFAULT '',
    "course_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ,

    CONSTRAINT "course_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "course_requests_instructor_id_idx" ON "course_requests"("instructor_id");

-- CreateIndex
CREATE INDEX "course_requests_status_idx" ON "course_requests"("status");

-- AddForeignKey
ALTER TABLE "course_requests" ADD CONSTRAINT "course_requests_instructor_id_fkey" FOREIGN KEY ("instructor_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_requests" ADD CONSTRAINT "course_requests_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

