/**
 * Chạy tay việc hiệu chỉnh độ khó IRT (job BullMQ cũng chạy mỗi ngày). Đọc DATABASE_URL trong .env.
 *
 *   npm run irt:calibrate                 # mọi khóa
 *   npm run irt:calibrate -- <courseId>   # một khóa
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { calibrateQuestions } from '../src/practice/calibration';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

calibrateQuestions(prisma, process.argv[2])
  .then((n) => console.log(`Đã hiệu chỉnh độ khó ${n} câu`))
  .catch((e: Error) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
