-- Mỗi học viên chỉ có tối đa một đơn PAID cho mỗi khóa: IPN của đơn thứ hai bị chặn, chờ hoàn tiền tay.
-- Prisma schema không biểu diễn được chỉ mục có điều kiện nên viết tay.
CREATE UNIQUE INDEX "orders_one_paid" ON "orders"("user_id", "course_id") WHERE "status" = 'PAID';
