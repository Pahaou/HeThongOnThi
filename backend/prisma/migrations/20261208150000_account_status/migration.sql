-- Trạng thái tài khoản: giảng viên chờ duyệt, admin ngưng/mở lại.
CREATE TYPE "UserStatus" AS ENUM ('PENDING', 'ACTIVE', 'DISABLED');

ALTER TABLE "users"
  ADD COLUMN "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "last_active_at" TIMESTAMPTZ;

-- Tài khoản cũ đều ACTIVE; hoạt động cuối lấy theo phiên đăng nhập gần nhất, chưa có phiên thì để null.
UPDATE "users" u
SET "last_active_at" = t.last_session
FROM (
  SELECT "user_id", max("created_at") AS last_session
  FROM "refresh_tokens"
  GROUP BY "user_id"
) t
WHERE t."user_id" = u."id";
