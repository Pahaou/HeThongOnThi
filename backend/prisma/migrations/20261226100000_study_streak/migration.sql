CREATE TABLE "user_streaks" (
    "user_id" UUID NOT NULL,
    "current" INTEGER NOT NULL DEFAULT 0,
    "longest" INTEGER NOT NULL DEFAULT 0,
    "last_study_date" DATE,
    "remind_enabled" BOOLEAN NOT NULL DEFAULT true,
    "remind_hour" SMALLINT NOT NULL DEFAULT 20,
    "last_reminded_date" DATE,
    "last_celebrated_date" DATE,

    CONSTRAINT "user_streaks_pkey" PRIMARY KEY ("user_id")
);

CREATE TABLE "study_days" (
    "user_id" UUID NOT NULL,
    "date" DATE NOT NULL,

    CONSTRAINT "study_days_pkey" PRIMARY KEY ("user_id","date")
);

CREATE INDEX "user_streaks_last_study_date_idx" ON "user_streaks"("last_study_date");

ALTER TABLE "user_streaks" ADD CONSTRAINT "user_streaks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "study_days" ADD CONSTRAINT "study_days_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
