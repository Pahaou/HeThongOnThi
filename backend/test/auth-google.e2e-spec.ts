import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import {
  GOOGLE_VERIFIER,
  type GoogleProfile,
  type GoogleVerifier,
} from '../src/auth/google-verifier';
import { Role, UserStatus } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';

const PASSWORD = 'Password@123';

/** Thay Google: credential là khóa tra hồ sơ; credential lạ coi như token sai */
class FakeGoogle implements GoogleVerifier {
  clientId: string | null = 'test-client.apps.googleusercontent.com';
  profiles = new Map<string, GoogleProfile>();
  verify(idToken: string): Promise<GoogleProfile> {
    const p = this.profiles.get(idToken);
    return p ? Promise.resolve(p) : Promise.reject(new Error('bad token'));
  }
}

interface AuthBody {
  accessToken: string;
  user: Record<string, unknown> & { id: string; email: string; role: string };
}

function refreshCookie(res: request.Response): string {
  const all = (res.headers['set-cookie'] as unknown as string[]) ?? [];
  const c = all.find((x) => x.startsWith('refresh_token='));
  if (!c) throw new Error('Không có cookie refresh_token');
  return c.split(';')[0];
}

describe('Đăng nhập Google (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const google = new FakeGoogle();
  const emails: string[] = [];
  const http = () => request(app.getHttpServer());

  /** Hồ sơ Google mới, trả credential để gửi lên */
  function profile(over: Partial<GoogleProfile> = {}) {
    const email = `gg-${randomUUID()}@e2e.local`;
    emails.push(email);
    const credential = `cred-${randomUUID()}`;
    google.profiles.set(credential, {
      sub: randomUUID(),
      email,
      emailVerified: true,
      name: 'Người dùng Google',
      ...over,
    });
    return { ...google.profiles.get(credential)!, credential, email };
  }

  async function createUser(
    email: string,
    role: Role,
    status: UserStatus = UserStatus.ACTIVE,
  ) {
    emails.push(email);
    return prisma.user.create({
      data: {
        email,
        fullName: 'Có sẵn',
        role,
        status,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
      },
    });
  }

  const googleLogin = (credential: string) =>
    http().post('/api/auth/google').send({ credential });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GOOGLE_VERIFIER)
      .useValue(google)
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it('trả Client ID cho frontend', async () => {
    const res = await http().get('/api/auth/google').expect(200);
    expect(res.body).toEqual({ clientId: google.clientId });
  });

  it('email mới: tạo học viên không mật khẩu, có phiên dùng được', async () => {
    const p = profile();
    const res = await googleLogin(p.credential).expect(200);
    const body = res.body as AuthBody;
    expect(body.user).toMatchObject({
      email: p.email,
      role: 'STUDENT',
      fullName: 'Người dùng Google',
      googleOnly: true,
    });
    expect(body.user.passwordHash).toBeUndefined();
    expect(body.user.googleId).toBeUndefined();
    await http()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .expect(200);
    await http()
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookie(res))
      .expect(200);
    // Lần sau cùng tài khoản Google: không tạo thêm
    await googleLogin(p.credential).expect(200);
    expect(await prisma.user.count({ where: { email: p.email } })).toBe(1);
  });

  it('email đã có (khác hoa thường): gắn vào học viên cũ, mật khẩu và phiên cũ hết dùng được', async () => {
    const p = profile();
    const old = await createUser(p.email, Role.STUDENT);
    const login = await http()
      .post('/api/auth/login')
      .send({ email: p.email, password: PASSWORD })
      .expect(200);
    google.profiles.set(p.credential, { ...p, email: p.email.toUpperCase() });

    const res = await googleLogin(p.credential).expect(200);
    expect((res.body as AuthBody).user.id).toBe(old.id);
    const after = await prisma.user.findUniqueOrThrow({
      where: { id: old.id },
    });
    expect(after).toMatchObject({ googleId: p.sub, passwordHash: null });
    await http()
      .post('/api/auth/login')
      .send({ email: p.email, password: PASSWORD })
      .expect(401);
    await http()
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookie(login))
      .expect(401);
  });

  it('gắn vào giảng viên thì giữ vai trò và mật khẩu', async () => {
    const p = profile();
    const t = await createUser(p.email, Role.INSTRUCTOR);
    const res = await googleLogin(p.credential).expect(200);
    expect((res.body as AuthBody).user).toMatchObject({
      id: t.id,
      role: 'INSTRUCTOR',
      googleOnly: false,
    });
    await http()
      .post('/api/auth/login')
      .send({ email: p.email, password: PASSWORD })
      .expect(200);
  });

  it('email chưa xác minh, token sai: 401 và không ghi gì', async () => {
    const p = profile({ emailVerified: false });
    await googleLogin(p.credential).expect(401);
    await googleLogin('token-gia').expect(401);
    expect(await prisma.user.count({ where: { email: p.email } })).toBe(0);
  });

  it('tài khoản chờ duyệt hoặc bị ngưng: 403 và không bị gắn Google', async () => {
    for (const status of [UserStatus.PENDING, UserStatus.DISABLED]) {
      const p = profile();
      const u = await createUser(p.email, Role.INSTRUCTOR, status);
      await googleLogin(p.credential).expect(403);
      const after = await prisma.user.findUniqueOrThrow({
        where: { id: u.id },
      });
      expect(after.googleId).toBeNull();
    }
  });

  it('email đã gắn một tài khoản Google khác: 409', async () => {
    const first = profile();
    await googleLogin(first.credential).expect(200);
    const other = `cred-${randomUUID()}`;
    google.profiles.set(other, { ...first, sub: randomUUID() });
    await googleLogin(other).expect(409);
  });

  it('tài khoản chỉ có Google: đăng nhập mật khẩu 401, đổi mật khẩu 400', async () => {
    const p = profile();
    const res = await googleLogin(p.credential).expect(200);
    await http()
      .post('/api/auth/login')
      .send({ email: p.email, password: PASSWORD })
      .expect(401);
    await http()
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${(res.body as AuthBody).accessToken}`)
      .send({ currentPassword: PASSWORD, newPassword: 'Moi@12345678' })
      .expect(400);
  });

  it('tài khoản chỉ có Google: mật khẩu "dummy-password" hay rỗng đều 401, tài khoản thường vẫn đăng nhập được', async () => {
    const p = profile();
    await googleLogin(p.credential).expect(200);
    // Chuỗi dùng để băm giả khi so sánh: không được mở cửa vào tài khoản không có mật khẩu
    for (const password of ['dummy-password', '']) {
      await http()
        .post('/api/auth/login')
        .send({ email: p.email, password })
        .expect(401);
    }
    const email = `thuong-${randomUUID()}@e2e.local`;
    await createUser(email, Role.STUDENT);
    await http()
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
  });

  it('chưa cấu hình Client ID: 503', async () => {
    const p = profile();
    google.clientId = null;
    try {
      await googleLogin(p.credential).expect(503);
    } finally {
      google.clientId = 'test-client.apps.googleusercontent.com';
    }
  });
});
