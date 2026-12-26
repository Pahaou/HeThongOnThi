import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { Queue } from 'bullmq';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { TOKEN_CLEANUP_QUEUE } from '../src/auth/token-cleanup.processor';
import { Role } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';

const PASSWORD = 'Password@123';

interface AuthBody {
  accessToken: string;
  user: { id: string; email: string; role: string; passwordHash?: string };
}

function setCookies(res: request.Response): string[] {
  return (res.headers['set-cookie'] as unknown as string[] | undefined) ?? [];
}

function refreshCookie(res: request.Response): string {
  const cookie = setCookies(res).find((c) => c.startsWith('refresh_token='));
  if (!cookie) throw new Error('Không có cookie refresh_token');
  return cookie.split(';')[0];
}

describe('Auth (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const emails: string[] = [];
  const newEmail = () => {
    const email = `test-${randomUUID()}@e2e.local`;
    emails.push(email);
    return email;
  };
  const http = () => request(app.getHttpServer());
  const register = async (email = newEmail()) => {
    const res = await http()
      .post('/api/auth/register')
      .send({ email, password: PASSWORD, fullName: 'Học viên' })
      .expect(201);
    return { res, body: res.body as AuthBody };
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it('đăng ký trả access token, cookie httpOnly và không lộ passwordHash', async () => {
    const email = newEmail();
    const { res, body } = await register(email);

    expect(body.accessToken).toEqual(expect.any(String));
    expect(body.user).toMatchObject({ email, role: 'STUDENT' });
    expect(body.user.passwordHash).toBeUndefined();
    const raw = setCookies(res).join(';');
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/Path=\/api\/auth/);
  });

  it('không cho đăng ký trùng email và không cho tự chọn role', async () => {
    const email = newEmail();
    await register(email);
    await http()
      .post('/api/auth/register')
      .send({ email: email.toUpperCase(), password: PASSWORD, fullName: 'A' })
      .expect(409);
    await http()
      .post('/api/auth/register')
      .send({
        email: newEmail(),
        password: PASSWORD,
        fullName: 'A',
        role: 'ADMIN',
      })
      .expect(400);
  });

  it('hai người đăng ký cùng email cùng lúc: một người được, còn lại 409 chứ không phải 500', async () => {
    const email = newEmail();
    const all = await Promise.all(
      Array.from({ length: 5 }, () =>
        http()
          .post('/api/auth/register')
          .send({ email, password: PASSWORD, fullName: 'Học viên' }),
      ),
    );
    expect(all.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
    expect(
      (all.find((r) => r.status === 409)!.body as { message: string }).message,
    ).toBe('Email đã được sử dụng');
  });

  it('sai mật khẩu và email không tồn tại trả cùng một lỗi 401', async () => {
    const email = newEmail();
    await register(email);

    const wrongPass = await http()
      .post('/api/auth/login')
      .send({ email, password: 'sai-mat-khau' })
      .expect(401);
    const noUser = await http()
      .post('/api/auth/login')
      .send({ email: `none-${randomUUID()}@e2e.local`, password: PASSWORD })
      .expect(401);
    expect((wrongPass.body as { message: string }).message).toBe(
      (noUser.body as { message: string }).message,
    );
  });

  it('/me cần access token hợp lệ', async () => {
    const email = newEmail();
    const { body } = await register(email);

    await http().get('/api/auth/me').expect(401);
    await http()
      .get('/api/auth/me')
      .set('Authorization', 'Bearer khong-hop-le')
      .expect(401);
    const me = await http()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .expect(200);
    expect((me.body as AuthBody['user']).email).toBe(email);
  });

  it('refresh xoay vòng token; dùng lại token cũ thì thu hồi cả chuỗi', async () => {
    const { res } = await register();
    const first = refreshCookie(res);

    const r1 = await http()
      .post('/api/auth/refresh')
      .set('Cookie', first)
      .expect(200);
    const second = refreshCookie(r1);
    expect(second).not.toBe(first);
    expect((r1.body as AuthBody).accessToken).toEqual(expect.any(String));

    // Kẻ gian dùng lại token đầu tiên thì bị từ chối...
    await http().post('/api/auth/refresh').set('Cookie', first).expect(401);
    // ...và token hợp lệ của người dùng thật cũng bị thu hồi theo
    await http().post('/api/auth/refresh').set('Cookie', second).expect(401);
  });

  it('ghi nhớ đăng nhập: có tick thì cookie bền, không tick thì cookie phiên kể cả sau refresh', async () => {
    const email = newEmail();
    await register(email);
    const login = (remember: boolean) =>
      http()
        .post('/api/auth/login')
        .send({ email, password: PASSWORD, remember })
        .expect(200);
    const rawCookie = (res: request.Response) =>
      setCookies(res).find((c) => c.startsWith('refresh_token='))!;

    expect(rawCookie(await login(true))).toMatch(/Expires=/);

    const session = await login(false);
    expect(rawCookie(session)).not.toMatch(/Expires=|Max-Age=/);
    // Token xoay vòng giữ nguyên lựa chọn "không ghi nhớ"
    const rotated = await http()
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookie(session))
      .expect(200);
    expect(rawCookie(rotated)).not.toMatch(/Expires=|Max-Age=/);
  });

  it('logout thu hồi refresh token', async () => {
    const { res } = await register();
    const cookie = refreshCookie(res);

    await http().post('/api/auth/logout').set('Cookie', cookie).expect(204);
    await http().post('/api/auth/refresh').set('Cookie', cookie).expect(401);
  });

  const makeAdmin = async () => {
    const email = newEmail();
    await prisma.user.create({
      data: {
        email,
        fullName: 'Admin',
        role: Role.ADMIN,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
      },
    });
    const res = await http()
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    const body = res.body as AuthBody;
    return { body, auth: `Bearer ${body.accessToken}` };
  };
  const setStatus = (auth: string, id: string, active: boolean) =>
    http()
      .patch(`/api/users/${id}/status`)
      .set('Authorization', auth)
      .send({ active });

  it('chỉ admin được xem danh sách; không còn API đổi vai trò', async () => {
    const { body: admin, auth: asAdmin } = await makeAdmin();
    const { body: student } = await register();
    const asStudent = `Bearer ${student.accessToken}`;

    await http().get('/api/users').set('Authorization', asStudent).expect(403);
    await http().get('/api/users').set('Authorization', asAdmin).expect(200);
    await setStatus(asStudent, admin.user.id, false).expect(403);
    await http()
      .patch(`/api/users/${student.user.id}/role`)
      .set('Authorization', asAdmin)
      .send({ role: 'INSTRUCTOR' })
      .expect(404);
  });

  it('giảng viên tự đăng ký phải chờ admin duyệt; không tự đăng ký admin được', async () => {
    const email = newEmail();
    const signUp = (role: string) =>
      http()
        .post('/api/auth/register')
        .send({ email, password: PASSWORD, fullName: 'GV', role });
    await signUp('ADMIN').expect(400);
    const res = await signUp('INSTRUCTOR').expect(201);
    expect(res.body).toEqual({ pending: true });
    expect(setCookies(res)).toHaveLength(0);

    const login = () =>
      http().post('/api/auth/login').send({ email, password: PASSWORD });
    await login().expect(403);
    const { auth } = await makeAdmin();
    const { id } = await prisma.user.findUniqueOrThrow({ where: { email } });
    await setStatus(auth, id, true).expect(200);
    await login().expect(200);
  });

  it('tải avatar: chỉ JPG, PNG, WEBP tối đa 5MB, xem theo nội dung file', async () => {
    const { body } = await register();
    const upload = (buf: Buffer) =>
      http()
        .post('/api/auth/me/avatar')
        .set('Authorization', `Bearer ${body.accessToken}`)
        .attach('file', buf, { filename: 'a.png', contentType: 'image/png' });
    const png = Buffer.from('89504e470d0a1a0a', 'hex');
    await http().post('/api/auth/me/avatar').expect(401);
    await upload(Buffer.from('GIF89a')).expect(400);
    await upload(Buffer.from('<svg/>')).expect(400);
    await upload(Buffer.concat([png, Buffer.alloc(5 * 1024 * 1024)])).expect(
      413,
    );
    const res = await upload(png).expect(201);
    const { avatar } = res.body as { avatar: string };
    expect(avatar).toMatch(/^file:.+\.png$/);
    // Đổi sang avatar biển để file thử bị xóa khỏi đĩa
    await http()
      .patch('/api/auth/me')
      .set('Authorization', `Bearer ${body.accessToken}`)
      .send({ avatar: 'sea:1' })
      .expect(200);
  });

  it('admin cấp tài khoản giảng viên dùng được ngay', async () => {
    const email = newEmail();

    const { body: student } = await register();
    const create = (auth: string) =>
      http()
        .post('/api/users')
        .set('Authorization', auth)
        .send({ email, password: PASSWORD, fullName: 'GV' });
    await create(`Bearer ${student.accessToken}`).expect(403);

    const { auth } = await makeAdmin();
    const created = await create(auth).expect(201);
    expect(created.body).toMatchObject({
      email,
      role: 'INSTRUCTOR',
      status: 'ACTIVE',
    });
    expect(created.body).not.toHaveProperty('passwordHash');
    await create(auth).expect(409);

    const ok = await http()
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    expect((ok.body as AuthBody).user.role).toBe('INSTRUCTOR');
  });

  it('ngưng tài khoản thu hồi phiên, chặn đăng nhập; mở lại thì vào được', async () => {
    const email = newEmail();
    const { res, body: student } = await register(email);
    const cookie = refreshCookie(res);
    const { auth } = await makeAdmin();

    const off = await setStatus(auth, student.user.id, false).expect(200);
    expect(off.body).toMatchObject({ status: 'DISABLED' });
    const tokensBefore = await prisma.refreshToken.count({
      where: { userId: student.user.id },
    });
    await http().post('/api/auth/refresh').set('Cookie', cookie).expect(401);
    // refresh bị từ chối thì không được tạo token mới
    expect(
      await prisma.refreshToken.count({ where: { userId: student.user.id } }),
    ).toBe(tokensBefore);

    const denied = await http()
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(403);
    expect(denied.body).toMatchObject({ code: 'ACCOUNT_DISABLED' });
    const wrong = await http()
      .post('/api/auth/login')
      .send({ email, password: 'sai-mat-khau' })
      .expect(401);
    expect((wrong.body as { message: string }).message).toBe(
      'Email hoặc mật khẩu không đúng',
    );

    await setStatus(auth, student.user.id, true).expect(200);
    await http()
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
  });

  // Dựng một lượt thi IN_PROGRESS có hạn nộp lệch deadlineOffsetMs so với giờ hiện tại
  const sitStudentExam = async (deadlineOffsetMs: number) => {
    const { body: student } = await register();
    const { body: inst } = await register();
    const course = await prisma.course.create({
      data: {
        title: 'e2e',
        slug: `e2e-${randomUUID()}`,
        instructorId: inst.user.id,
      },
    });
    const exam = await prisma.exam.create({
      data: {
        courseId: course.id,
        title: 'e2e',
        createdById: inst.user.id,
        opensAt: new Date(Date.now() - 3_600_000),
        closesAt: new Date(Date.now() + 3_600_000),
        durationSec: 1800,
      },
    });
    const candidate = await prisma.examCandidate.create({
      data: { examId: exam.id, userId: student.user.id },
    });
    await prisma.examAttempt.create({
      data: {
        candidateId: candidate.id,
        deadlineAt: new Date(Date.now() + deadlineOffsetMs),
        totalCount: 1,
      },
    });
    return { student, courseId: course.id };
  };

  it.each([
    ['còn hạn', 600_000, 409],
    ['quá hạn 30 giây (còn trong thời gian ân hạn đồng bộ)', -30_000, 409],
    ['quá hạn 2 phút', -120_000, 200],
  ])('ngưng học viên có lượt thi %s', async (_name, offset, expected) => {
    const { auth } = await makeAdmin();
    const { student, courseId } = await sitStudentExam(offset);
    try {
      await setStatus(auth, student.user.id, false).expect(expected);
      const after = await prisma.user.findUniqueOrThrow({
        where: { id: student.user.id },
      });
      expect(after.status).toBe(expected === 409 ? 'ACTIVE' : 'DISABLED');
    } finally {
      await prisma.course.delete({ where: { id: courseId } });
    }
  });

  it('mở lại tài khoản đang ACTIVE không thu hồi phiên đang dùng', async () => {
    const { res, body: student } = await register();
    const cookie = refreshCookie(res);
    const { auth } = await makeAdmin();
    await setStatus(auth, student.user.id, true).expect(200);
    await http().post('/api/auth/refresh').set('Cookie', cookie).expect(200);
  });

  it('không đổi được trạng thái tài khoản admin, kể cả của chính mình', async () => {
    const { body: admin, auth } = await makeAdmin();
    const { body: other } = await makeAdmin();
    await setStatus(auth, admin.user.id, false).expect(400);
    await setStatus(auth, other.user.id, false).expect(400);
  });

  it('đăng nhập ghi lastActiveAt', async () => {
    const email = newEmail();
    const { body } = await register(email);
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: body.user.id },
    });
    expect(user.lastActiveAt).not.toBeNull();
  });

  it('học viên khai lớp 6–12 và sửa họ tên; admin không khai lớp', async () => {
    const { body } = await register();
    expect(body.user).toHaveProperty('grade', null);
    const auth = `Bearer ${body.accessToken}`;
    const patch = (b: object, a = auth) =>
      http().patch('/api/auth/me').set('Authorization', a).send(b);

    const res = await patch({ grade: 9, fullName: '  Minh Xuân ' }).expect(200);
    expect(res.body).toMatchObject({ grade: 9, fullName: 'Minh Xuân' });
    expect(res.body).not.toHaveProperty('passwordHash');
    await patch({ grade: 5 }).expect(400);
    await patch({ grade: 13 }).expect(400);
    await patch({ role: 'ADMIN' }).expect(400);
    const me = await http()
      .get('/api/auth/me')
      .set('Authorization', auth)
      .expect(200);
    expect(me.body).toMatchObject({ grade: 9, role: 'STUDENT' });

    const { auth: adminAuth } = await makeAdmin();
    await patch({ grade: 10 }, adminAuth).expect(400);
  });

  it('đổi mật khẩu: sai mật khẩu cũ thì 400; đúng thì đăng xuất thiết bị khác, giữ phiên này', async () => {
    const email = newEmail();
    const { res, body } = await register(email);
    const auth = `Bearer ${body.accessToken}`;
    const here = refreshCookie(res);
    const other = refreshCookie(
      await http()
        .post('/api/auth/login')
        .send({ email, password: PASSWORD })
        .expect(200),
    );
    const change = (b: object) =>
      http()
        .post('/api/auth/change-password')
        .set('Authorization', auth)
        .set('Cookie', here)
        .send(b);

    await change({
      currentPassword: 'sai-mat-khau',
      newPassword: 'MatKhauMoi@1',
    }).expect(400);
    await change({ currentPassword: PASSWORD, newPassword: 'ngan' }).expect(
      400,
    );
    await change({
      currentPassword: PASSWORD,
      newPassword: 'MatKhauMoi@1',
    }).expect(204);

    await http().post('/api/auth/refresh').set('Cookie', other).expect(401);
    await http().post('/api/auth/refresh').set('Cookie', here).expect(200);
    await http()
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(401);
    await http()
      .post('/api/auth/login')
      .send({ email, password: 'MatKhauMoi@1' })
      .expect(200);
  });

  it('admin đặt lại mật khẩu: trả mật khẩu tạm dùng được ngay, mật khẩu và phiên cũ hết hiệu lực', async () => {
    const email = newEmail();
    const { res, body: student } = await register(email);
    const second = await http()
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    const { auth, body: admin } = await makeAdmin();
    const reset = (id: string, a = auth) =>
      http().post(`/api/users/${id}/reset-password`).set('Authorization', a);
    const login = (password: string) =>
      http().post('/api/auth/login').send({ email, password });

    await reset(student.user.id, `Bearer ${student.accessToken}`).expect(403);
    await reset(randomUUID()).expect(404);
    // Tài khoản quản trị tự đổi ở trang cá nhân, như quy tắc ngưng tài khoản
    await reset(admin.user.id).expect(400);

    const first = (await reset(student.user.id).expect(200)).body as {
      password: string;
    };
    expect(Object.keys(first)).toEqual(['password']);
    expect(first.password.length).toBeGreaterThanOrEqual(12);

    for (const r of [res, second]) {
      await http()
        .post('/api/auth/refresh')
        .set('Cookie', refreshCookie(r))
        .expect(401);
    }
    await login(PASSWORD).expect(401);
    await login(first.password).expect(200);

    // Mỗi lần một mật khẩu ngẫu nhiên khác; không đọc lại được từ danh sách
    const next = (await reset(student.user.id).expect(200)).body as {
      password: string;
    };
    expect(next.password).not.toBe(first.password);
    await login(first.password).expect(401);
    const list = await http()
      .get('/api/users')
      .set('Authorization', auth)
      .expect(200);
    expect(JSON.stringify(list.body)).not.toMatch(/password/i);
  });

  it('dọn refresh token hết hạn quá 7 ngày, lên lịch mỗi ngày một lần', async () => {
    const { body } = await register();
    const userId = body.user.id;
    const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000);
    const add = async (expiresAt: Date, revokedAt?: Date) =>
      (
        await prisma.refreshToken.create({
          data: {
            userId,
            familyId: randomUUID(),
            tokenHash: randomUUID(),
            expiresAt,
            revokedAt,
          },
        })
      ).id;
    const old = await add(daysAgo(8));
    const oldRevoked = await add(daysAgo(8), daysAgo(20));
    const recent = await add(daysAgo(6));
    // Đã thu hồi nhưng chưa hết hạn: phải giữ để còn phát hiện token cũ bị dùng lại
    const revoked = await add(daysAgo(-10), daysAgo(9));

    const queue = app.get<Queue>(getQueueToken(TOKEN_CLEANUP_QUEUE));
    expect(await queue.getJobSchedulers()).toMatchObject([
      { key: 'cleanup', every: 86_400_000 },
    ]);
    await queue.add('cleanup', {}, { removeOnComplete: true });

    const left = async () =>
      (
        await prisma.refreshToken.findMany({
          where: { id: { in: [old, oldRevoked, recent, revoked] } },
          select: { id: true },
        })
      )
        .map((t) => t.id)
        .sort();
    for (let i = 0; i < 40 && (await left()).length > 2; i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    expect(await left()).toEqual([recent, revoked].sort());
    // Phiên đang dùng không bị đụng
    expect(
      await prisma.refreshToken.count({
        where: { userId, expiresAt: { gt: new Date() } },
      }),
    ).toBe(2);
  });
});
