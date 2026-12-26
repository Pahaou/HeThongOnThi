-- random() tính riêng từng dòng nên tài khoản cũ cũng được gán avatar biển ngẫu nhiên
ALTER TABLE "users"
  ADD COLUMN "avatar" TEXT NOT NULL DEFAULT ('sea:' || (floor(random() * 12) + 1)),
  ADD COLUMN "avatar_custom" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "google_link_codes" (
  "user_id" UUID NOT NULL,
  "google_id" TEXT NOT NULL,
  "code_hash" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "sent_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "google_link_codes_pkey" PRIMARY KEY ("user_id"),
  CONSTRAINT "google_link_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
