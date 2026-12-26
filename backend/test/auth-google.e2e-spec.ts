import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { FACEBOOK_VERIFIER } from '../src/auth/facebook-verifier';
import { GOOGLE_VERIFIER } from '../src/auth/google-verifier';
import type {
  SocialProfile,
  SocialVerifier,
} from '../src/auth/social-verifier';
import { Role, UserStatus } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { SiteService } from '../src/site/site.service';
import { Mailer } from '../src/streak/mailer';
import { setupApp } from '../src/setup-app';

const PASSWORD = 'Password@123';
const PNG = Buffer.from('89504e470d0a1a0a', 'hex');

/** Thay Google: credential là khóa tra hồ sơ; credential lạ coi như token sai */
class FakeGoogle implements SocialVerifier {
  clientId: string | null = 'test-client.apps.googleusercontent.com';
  profiles = new Map<string, SocialProfile>();
  verify(idToken: string): Promise<SocialProfile> {
    const p = this.profiles.get(idToken);
    return p ? Promise.resolve(p) : Promise.reject(new Error('bad token'));
  }
  picture(url: string): Promise<Buffer> {
    return url === 'ok'
      ? Promise.resolve(PNG)
      : Promise.reject(new Error('404'));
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
  const facebook = new FakeGoogle();
  const emails: string[] = [];
  const mails: { to: string; text: string }[] = [];
  const mailer = {
    enabled: true,
    send: (to: string, _subject: string, text: string) => {
      mails.push({ to, text });
      return Promise.resolve();
    },
  };
  const http = () => request(app.getHttpServer());

  /** Hồ sơ Google mới, trả credential để gửi lên */
  function profile(over: Partial<SocialProfile> = {}) {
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

  const googleLogin = (
    credential: string,
    more: Record<string, string> = { role: 'STUDENT' },
  ) =>
    http()
      .post('/api/auth/google')
      .send({ credential, ...more });
  const sendCode = (credential: string) =>
    http().post('/api/auth/google/code').send({ credential });
  const codeOf = (res: request.Response) =>
    (res.body as { code?: string }).code;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(GOOGLE_VERIFIER)
      .useValue(google)
      .overrideProvider(FACEBOOK_VERIFIER)
      .useValue(facebook)
      .overrideProvider(Mailer)
      .useValue(mailer)
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    const withFile = await prisma.user.findMany({
      where: { email: { in: emails }, avatar: { startsWith: 'file:' } },
    });
    const site = app.get(SiteService);
    for (const u of withFile) await unlink(site.path(u.avatar.slice(5)));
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

  it('người mới phải chọn vai trò; giảng viên chờ duyệt, không ai tự chọn được admin', async () => {
    const p = profile();
    expect(codeOf(await googleLogin(p.credential, {}).expect(409))).toBe(
      'ROLE_REQUIRED',
    );
    await googleLogin(p.credential, { role: 'ADMIN' }).expect(400);
    expect(await prisma.user.count({ where: { email: p.email } })).toBe(0);

    const res = await googleLogin(p.credential, { role: 'INSTRUCTOR' });
    expect(res.status).toBe(403);
    expect(codeOf(res)).toBe('ACCOUNT_PENDING');
    // Đăng nhập lại với vai trò khác không lách được bước duyệt
    await googleLogin(p.credential, { role: 'STUDENT' }).expect(403);
    expect(
      await prisma.user.findUniqueOrThrow({ where: { email: p.email } }),
    ).toMatchObject({ role: 'INSTRUCTOR', status: 'PENDING' });
  });

  it('email đã có (khác hoa thường): phải nhập đúng mật khẩu mới liên kết, không tạo trùng', async () => {
    const p = profile();
    const old = await createUser(p.email, Role.STUDENT);
    google.profiles.set(p.credential, { ...p, email: p.email.toUpperCase() });
    expect(codeOf(await googleLogin(p.credential).expect(409))).toBe(
      'LINK_REQUIRED',
    );
    await googleLogin(p.credential, { password: 'sai-mat-khau' }).expect(400);
    await googleLogin(p.credential, { code: '000000' }).expect(400);
    const before = await prisma.user.findUniqueOrThrow({
      where: { id: old.id },
    });
    expect(before.googleId).toBeNull();

    const res = await googleLogin(p.credential, { password: PASSWORD }).expect(
      200,
    );
    expect((res.body as AuthBody).user).toMatchObject({
      id: old.id,
      googleOnly: false,
    });
    // Đã liên kết: lần sau vào thẳng
    await googleLogin(p.credential, {}).expect(200);
  });

  it('liên kết bằng mã email: mã sai bị chặn sau 5 lần, đúng thì bỏ mật khẩu và phiên cũ', async () => {
    const p = profile();
    const old = await createUser(p.email, Role.STUDENT);
    const login = await http()
      .post('/api/auth/login')
      .send({ email: p.email, password: PASSWORD })
      .expect(200);
    const lastCode = () => {
      const mail = mails.at(-1)!;
      expect(mail.to).toBe(p.email);
      return /\d{6}/.exec(mail.text)![0];
    };
    await sendCode(p.credential).expect(204);
    await sendCode(p.credential).expect(409);
    const first = lastCode();
    const wrong = first === '111111' ? '222222' : '111111';
    for (let i = 0; i < 5; i++) {
      await googleLogin(p.credential, { code: wrong }).expect(400);
    }
    await googleLogin(p.credential, { code: first }).expect(400);

    // Đủ 1 phút thì gửi được mã mới; mã quá 10 phút hết hạn
    const age = (ms: number) =>
      prisma.linkCode.update({
        where: { userId: old.id },
        data: { sentAt: new Date(Date.now() - ms) },
      });
    await age(61_000);
    // Token Google mới của cùng người: không vướng giới hạn 10 lần/phút của token trước
    const again = `cred-${randomUUID()}`;
    google.profiles.set(again, google.profiles.get(p.credential)!);
    await sendCode(again).expect(204);
    await age(11 * 60_000);
    await googleLogin(again, { code: lastCode() }).expect(400);
    await age(0);
    const res = await googleLogin(again, { code: lastCode() }).expect(200);
    expect((res.body as AuthBody).user).toMatchObject({
      id: old.id,
      googleOnly: true,
    });
    await http()
      .post('/api/auth/login')
      .send({ email: p.email, password: PASSWORD })
      .expect(401);
    await http()
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookie(login))
      .expect(401);
  });

  it('chưa bật email: báo 503 MAIL_DISABLED', async () => {
    const p = profile();
    await createUser(p.email, Role.STUDENT);
    mailer.enabled = false;
    try {
      expect(codeOf(await sendCode(p.credential).expect(503))).toBe(
        'MAIL_DISABLED',
      );
    } finally {
      mailer.enabled = true;
    }
  });

  it('lưu bản sao ảnh Google; lấy lỗi thì dùng avatar biển; đã tự đổi thì không ghi đè', async () => {
    const p = profile({ picture: 'hong' });
    const avatar = (res: request.Response) =>
      (res.body as AuthBody).user.avatar as string;
    const login = async () =>
      avatar(await googleLogin(p.credential).expect(200));
    expect(await login()).toMatch(/^sea:([1-9]|1[0-2])$/);

    google.profiles.set(p.credential, { ...p, picture: 'ok' });
    const res = await googleLogin(p.credential).expect(200);
    const copied = avatar(res);
    expect(copied).toMatch(/^file:.+\.png$/);
    await http()
      .get(`/api/site/files/${copied.slice(5)}`)
      .expect(200);

    const auth = `Bearer ${(res.body as AuthBody).accessToken}`;
    const pick = (value: string) =>
      http()
        .patch('/api/auth/me')
        .set('Authorization', auth)
        .send({ avatar: value });
    for (const bad of ['sea:13', 'file:logo.png']) await pick(bad).expect(400);
    await pick('sea:3').expect(200);
    // Ảnh cũ không còn ai dùng thì xóa khỏi đĩa
    await http()
      .get(`/api/site/files/${copied.slice(5)}`)
      .expect(404);
    expect(await login()).toBe('sea:3');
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

  it('Facebook: chọn vai trò, tạo tài khoản, liên kết vào email có sẵn; không nhận token của Google', async () => {
    const p = profile();
    const fb = (credential: string, more: Record<string, string> = {}) =>
      http()
        .post('/api/auth/facebook')
        .send({ credential, ...more });
    await fb(p.credential, { role: 'STUDENT' }).expect(401);

    facebook.profiles.set(p.credential, p);
    expect(codeOf(await fb(p.credential).expect(409))).toBe('ROLE_REQUIRED');
    const res = await fb(p.credential, { role: 'STUDENT' }).expect(200);
    expect((res.body as AuthBody).user.facebookId).toBeUndefined();
    const row = await prisma.user.findUniqueOrThrow({
      where: { email: p.email },
    });
    expect(row).toMatchObject({ facebookId: p.sub, googleId: null });
    // Cùng email, cùng mã số nhưng đăng nhập bằng Google: vẫn phải xác minh
    expect(codeOf(await googleLogin(p.credential).expect(409))).toBe(
      'LINK_REQUIRED',
    );

    const q = profile();
    facebook.profiles.set(q.credential, q);
    const old = await createUser(q.email, Role.STUDENT);
    expect(codeOf(await fb(q.credential).expect(409))).toBe('LINK_REQUIRED');
    const linked = await fb(q.credential, { password: PASSWORD }).expect(200);
    expect((linked.body as AuthBody).user.id).toBe(old.id);

    // Tài khoản Facebook không có email
    const r = profile();
    facebook.profiles.set(r.credential, {
      sub: r.sub,
      emailVerified: false,
    });
    await fb(r.credential, { role: 'STUDENT' }).expect(401);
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
