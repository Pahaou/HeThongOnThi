import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { Prisma, Role } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';

const PASSWORD = 'Password@123';
// PNG 1x1 hợp lệ
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

describe('Site settings (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const emails: string[] = [];
  // Test chạy trên DB dev: giữ lại cấu hình giao diện đang có để trả về sau
  let saved: Prisma.SiteSettingGetPayload<object> | null;
  // Thư mục tạm: lưu/xóa ảnh trong test không được đụng tới ảnh thật trong uploads/
  const uploadDir = mkdtempSync(join(tmpdir(), 'hton-site-'));
  const http = () => request(app.getHttpServer());

  const login = async (role: Role) => {
    const email = `test-${randomUUID()}@e2e.local`;
    emails.push(email);
    await prisma.user.create({
      data: {
        email,
        fullName: role,
        role,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
      },
    });
    const res = await http()
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    return `Bearer ${(res.body as { accessToken: string }).accessToken}`;
  };
  const upload = (auth: string, buf: Buffer, name = 'a.png') =>
    http()
      .post('/api/site/images')
      .set('Authorization', auth)
      .attach('file', buf, name);

  beforeAll(async () => {
    process.env.UPLOAD_DIR = uploadDir;
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    saved = await prisma.siteSetting.findUnique({ where: { id: 1 } });
  });

  afterAll(async () => {
    await prisma.siteSetting.deleteMany();
    if (saved)
      await prisma.siteSetting.create({
        data: { ...saved, banners: saved.banners as Prisma.InputJsonValue },
      });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
    rmSync(uploadDir, { recursive: true, force: true });
  });

  it('ai cũng xem được; chỉ admin tải ảnh và lưu', async () => {
    await http().get('/api/site').expect(200);
    const student = await login(Role.STUDENT);
    await upload(student, PNG).expect(403);
    await http()
      .put('/api/site')
      .set('Authorization', student)
      .send({ slogan: 'x', banners: [] })
      .expect(403);
  });

  it('chỉ nhận ảnh thật, không tin đuôi file', async () => {
    const admin = await login(Role.ADMIN);
    await upload(
      admin,
      Buffer.from('<svg onload="alert(1)"/>'),
      'x.png',
    ).expect(400);
  });

  it('lưu logo, khẩu hiệu, banner; ảnh bị thay thì bị xóa', async () => {
    const admin = await login(Role.ADMIN);
    const logo1 = (await upload(admin, PNG).expect(201)).body as {
      name: string;
    };
    const logo2 = (await upload(admin, PNG).expect(201)).body as {
      name: string;
    };
    const banner = (await upload(admin, PNG).expect(201)).body as {
      name: string;
    };
    const save = (body: object) =>
      http().put('/api/site').set('Authorization', admin).send(body);

    // link javascript: và tên ảnh không có thật đều bị từ chối
    await save({
      slogan: 'x',
      banners: [{ image: banner.name, link: 'javascript:alert(1)' }],
    }).expect(400);
    await save({
      slogan: 'x',
      logo: `${randomUUID()}.png`,
      banners: [],
    }).expect(400);

    await save({
      logo: logo1.name,
      slogan: '  Ôn thi nhàn  ',
      banners: [{ image: banner.name, link: '/courses' }],
    }).expect(200);
    const site = (await http().get('/api/site').expect(200)).body as {
      logoUrl: string;
      slogan: string;
      banners: { imageUrl: string; link: string }[];
    };
    expect(site.slogan).toBe('Ôn thi nhàn');
    expect(site.banners).toEqual([
      expect.objectContaining({ image: banner.name, link: '/courses' }),
    ]);
    const img = await http().get(site.logoUrl).expect(200);
    expect(img.headers['content-type']).toBe('image/png');

    // Đổi logo, bỏ banner: ảnh cũ bị xóa khỏi đĩa
    await save({ logo: logo2.name, slogan: '', banners: [] }).expect(200);
    await http().get(`/api/site/files/${logo1.name}`).expect(404);
    await http().get(`/api/site/files/${banner.name}`).expect(404);
    await http().get('/api/site/files/..%2F..%2F.env').expect(404);

    await save({ slogan: '', banners: [] }).expect(200);
    await http().get(`/api/site/files/${logo2.name}`).expect(404);
  });
});
