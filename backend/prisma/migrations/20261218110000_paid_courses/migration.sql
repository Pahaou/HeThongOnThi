-- Bán khóa học qua VNPay: giá khóa (VND, 0 là miễn phí) và đơn hàng
ALTER TABLE "courses" ADD COLUMN "price" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "courses" ADD CONSTRAINT "courses_price_check" CHECK ("price" >= 0);

CREATE TYPE "OrderStatus" AS ENUM ('PENDING', 'PAID');

CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "order_code" INTEGER NOT NULL,
    "user_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'PENDING',
    "reference" TEXT,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "paid_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "orders_order_code_key" ON "orders"("order_code");
CREATE INDEX "orders_user_id_course_id_idx" ON "orders"("user_id", "course_id");
CREATE INDEX "orders_course_id_idx" ON "orders"("course_id");

-- Đơn là chứng từ tiền: không xóa theo người dùng hay khóa học
ALTER TABLE "orders" ADD CONSTRAINT "orders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
