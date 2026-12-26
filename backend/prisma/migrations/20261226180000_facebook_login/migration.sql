ALTER TABLE "users" ADD COLUMN "facebook_id" TEXT;
CREATE UNIQUE INDEX "users_facebook_id_key" ON "users"("facebook_id");

-- Mã liên kết dùng chung cho Google và Facebook. Mã chỉ sống 10 phút nên bỏ mã đang chờ
DELETE FROM "google_link_codes";
ALTER TABLE "google_link_codes" RENAME TO "link_codes";
ALTER TABLE "link_codes" RENAME COLUMN "google_id" TO "account_id";
ALTER TABLE "link_codes" RENAME CONSTRAINT "google_link_codes_pkey" TO "link_codes_pkey";
ALTER TABLE "link_codes" RENAME CONSTRAINT "google_link_codes_user_id_fkey" TO "link_codes_user_id_fkey";
