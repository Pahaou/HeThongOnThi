/**
 * Demo khi chạy trên máy (VNPay không gọi được IPN về localhost): gửi IPN đã ký đúng
 * cho một đơn đang chờ, giống yêu cầu VNPay gửi khi thanh toán thành công.
 * Đọc .env: DATABASE_URL, VNPAY_TMN_CODE, VNPAY_HASH_SECRET.
 * Chỉ dùng trên máy dev hoặc buổi demo; ai có hash secret đều làm được việc này.
 *
 *   npx ts-node scripts/vnpay-ipn.ts            # đơn chờ mới nhất
 *   npx ts-node scripts/vnpay-ipn.ts 1234567    # theo mã đơn
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { OrderStatus, PrismaClient } from '../src/generated/prisma/client';
import { signParams, vnpDate } from '../src/payments/vnpay';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function main() {
  const secret = process.env.VNPAY_HASH_SECRET;
  if (!secret) throw new Error('Chưa đặt VNPAY_HASH_SECRET trong .env');
  const code = process.argv[2] ? Number(process.argv[2]) : undefined;
  const order = await prisma.order.findFirst({
    where: { status: OrderStatus.PENDING, orderCode: code },
    orderBy: { createdAt: 'desc' },
  });
  if (!order) throw new Error('Không có đơn đang chờ thanh toán');

  const params: Record<string, string> = {
    vnp_Amount: String(order.amount * 100),
    vnp_BankCode: 'NCB',
    vnp_CardType: 'ATM',
    vnp_OrderInfo: `Thanh toan don HT${order.orderCode}`,
    vnp_PayDate: vnpDate(new Date()),
    vnp_ResponseCode: '00',
    vnp_TmnCode: process.env.VNPAY_TMN_CODE ?? 'DEMO',
    vnp_TransactionNo: `DEMO${Date.now()}`,
    vnp_TransactionStatus: '00',
    vnp_TxnRef: String(order.orderCode),
  };
  params.vnp_SecureHash = signParams(params, secret);
  const url = `http://localhost:${process.env.PORT ?? 3000}/api/payments/vnpay/ipn?${new URLSearchParams(params)}`;
  const res = await fetch(url);
  console.log(
    `Đơn ${order.orderCode} (${order.amount}đ): ${JSON.stringify(await res.json())}`,
  );
}

main()
  .catch((e: Error) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
