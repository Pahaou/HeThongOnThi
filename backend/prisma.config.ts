import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // Máy dev: tài khoản, khóa mẫu, giao diện rồi bộ dữ liệu 10 khóa (chạy lại không nhân đôi)
    seed: 'npm run seed',
  },
  datasource: {
    url: process.env['DATABASE_URL'],
  },
});
