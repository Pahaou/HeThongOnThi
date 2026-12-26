import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { LessonType, Role } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { Mailer } from '../src/streak/mailer';
import { StreakReminderProcessor } from '../src/streak/streak-reminder.processor';
import { StreakService } from '../src/streak/streak.service';

const PASSWORD = 'Password@123';
// Giờ Việt Nam = UTC+7. Dùng năm 2001 để job nhắc không đụng dữ liệu dev
const vn = (local: string) => new Date(`${local}+07:00`);

describe('Streak (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let streaks: StreakService;
  let reminder: StreakReminderProcessor;
  const sent: string[] = [];
  const userIds: string[] = [];
  const courseIds: string[] = [];

  const http = () => request(app.getHttpServer());

  async function createUser(role: Role = Role.STUDENT) {
    const email = `streak-${randomUUID()}@e2e.local`;
    const user = await prisma.user.create({
      data: {
        email,
        fullName: role,
        role,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
      },
    });
    userIds.push(user.id);
    return { id: user.id, email };
  }

  async function login(email: string) {
    const res = await http()
      .post('/api/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    const { accessToken } = res.body as { accessToken: string };
    return { Authorization: `Bearer ${accessToken}` };
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Mailer)
      .useValue({
        enabled: true,
        send: (to: string) => {
          sent.push(to);
          return Promise.resolve();
        },
      })
      .compile();
    app = module.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    streaks = app.get(StreakService);
    reminder = app.get(StreakReminderProcessor);
  });

  afterAll(async () => {
    await prisma.course.deleteMany({ where: { id: { in: courseIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app.close();
  });

  it('cộng chuỗi đúng theo ngày Việt Nam', async () => {
    const { id } = await createUser();
    const at = async (time: string) => {
      await streaks.record(id, vn(time));
      return streaks.status(id, vn(time));
    };

    expect(await at('2001-03-01T23:59:00')).toMatchObject({
      current: 1,
      studiedToday: true,
    });
    // 00:01 hôm sau là ngày mới
    expect((await at('2001-03-02T00:01:00')).current).toBe(2);
    // Học thêm trong cùng ngày không cộng
    expect((await at('2001-03-02T20:00:00')).current).toBe(2);
    // Hôm sau chưa học: vẫn giữ
    expect(await streaks.status(id, vn('2001-03-03T12:00:00'))).toMatchObject({
      current: 2,
      studiedToday: false,
    });
    // Bỏ trọn một ngày: hiện 0, học lại từ 1, kỷ lục giữ nguyên
    expect((await streaks.status(id, vn('2001-03-04T00:01:00'))).current).toBe(
      0,
    );
    expect(await at('2001-03-04T08:00:00')).toMatchObject({
      current: 1,
      longest: 2,
    });
  });

  it('nhiều request cùng lúc không cộng trùng', async () => {
    const { id } = await createUser();
    await Promise.all(
      Array.from({ length: 8 }, () =>
        streaks.record(id, vn('2001-03-01T10:00:00')),
      ),
    );
    expect(await prisma.studyDay.count({ where: { userId: id } })).toBe(1);
    expect((await streaks.status(id, vn('2001-03-01T11:00:00'))).current).toBe(
      1,
    );
    const claims = await Promise.all(
      [1, 2, 3].map(() =>
        streaks.claimCelebration(id, vn('2001-03-01T11:00:00')),
      ),
    );
    expect(claims.filter((c) => c.show)).toHaveLength(1);
  });

  it('email: chỉ người có chuỗi, bật nhắc, chưa học hôm nay; một lần mỗi ngày', async () => {
    const due = await createUser();
    const studied = await createUser();
    const off = await createUser();
    const broken = await createUser();
    for (const u of [due, studied, off]) {
      await streaks.record(u.id, vn('2001-05-09T10:00:00'));
    }
    await streaks.record(studied.id, vn('2001-05-10T10:00:00'));
    await streaks.record(broken.id, vn('2001-05-07T10:00:00'));
    await streaks.updateSettings(off.id, {
      remindEnabled: false,
      remindHour: 20,
    });

    await reminder.run(vn('2001-05-10T19:59:00'));
    expect(sent).toEqual([]);
    await reminder.run(vn('2001-05-10T20:00:00'));
    await reminder.run(vn('2001-05-10T21:00:00'));
    expect(sent).toEqual([due.email]);
    // Chuông cũng đúng một lần
    expect(
      await prisma.notification.findMany({
        where: { userId: { in: [due, studied, off, broken].map((u) => u.id) } },
        select: { userId: true, type: true },
      }),
    ).toEqual([{ userId: due.id, type: 'STREAK' }]);
  });

  it('san hô: báo khi chạm mốc 20 ngày, đúng một lần', async () => {
    const { id } = await createUser();
    await prisma.studyDay.createMany({
      data: Array.from({ length: 18 }, (_, i) => ({
        userId: id,
        date: new Date(Date.UTC(2001, 7, 1 + i)),
      })),
    });
    const coral = () =>
      prisma.notification.count({ where: { userId: id, type: 'CORAL' } });
    await streaks.record(id, vn('2001-08-19T10:00:00'));
    expect(await coral()).toBe(0);
    await streaks.record(id, vn('2001-08-20T10:00:00'));
    await streaks.record(id, vn('2001-08-20T11:00:00'));
    await streaks.record(id, vn('2001-08-21T10:00:00'));
    expect(await coral()).toBe(1);
  });

  it('học xong bài thì thắp lửa; chỉ đăng nhập thì không; giảng viên bị chặn', async () => {
    const teacher = await createUser(Role.INSTRUCTOR);
    const student = await createUser();
    const course = await prisma.course.create({
      data: {
        slug: `streak-${randomUUID()}`,
        title: 'Streak',
        instructorId: teacher.id,
        published: true,
        chapters: {
          create: {
            title: 'C1',
            position: 0,
            lessons: {
              create: { type: LessonType.READING, title: 'L1', position: 0 },
            },
          },
        },
      },
      include: { chapters: { include: { lessons: true } } },
    });
    courseIds.push(course.id);
    const auth = await login(student.email);
    const get = () => http().get('/api/streak').set(auth).expect(200);

    expect((await get()).body).toMatchObject({ current: 0 });
    await http().post(`/api/courses/${course.id}/enroll`).set(auth).expect(201);
    await http()
      .put(`/api/lessons/${course.chapters[0].lessons[0].id}/progress`)
      .set(auth)
      .send({ completed: true })
      .expect(200);
    expect((await get()).body).toMatchObject({
      current: 1,
      studiedToday: true,
    });

    const teacherAuth = await login(teacher.email);
    await http()
      .put('/api/streak/settings')
      .set(auth)
      .send({ remindEnabled: true, remindHour: 25 })
      .expect(400);
    await http().get('/api/streak').set(teacherAuth).expect(403);
  });
});
