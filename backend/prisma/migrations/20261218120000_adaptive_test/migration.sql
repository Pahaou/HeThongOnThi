-- Kiểm tra thích ứng IRT (docs/specs/kiem-tra-thich-ung.md)
ALTER TYPE "PracticeMode" ADD VALUE 'ADAPTIVE';

CREATE TABLE "question_calibrations" (
    "question_id" UUID NOT NULL,
    "difficulty_b" DOUBLE PRECISION NOT NULL,
    "responses" INTEGER NOT NULL,
    "calibrated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "question_calibrations_pkey" PRIMARY KEY ("question_id")
);

ALTER TABLE "question_calibrations" ADD CONSTRAINT "question_calibrations_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
