import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PracticeMode, Role } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';

const PASSWORD = 'Password@123';

interface User {
  id: string;
  token: string;
}
interface PathCourse {
  id: string;
  locked: boolean;
  prevBestScore: number | null;
  unlockRule: { type: string; minScore: number } | null;
}
interface ManagedRow {
  courseId: string;
  unlockRule: { minScore: number } | null;
}

describe('Mở khóa theo điểm dự đoán trong lộ trình (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const emails: string[] = [];
  let instructor: User;
  let otherInstructor: User;
  let student: User;
  let c1: string;
  let c2: string;
  let c3: string;
  let pathId: string;
  let slug: string;

  const http = () => request(app.getHttpServer());
  const as = (u: User) => ({ Authorization: `Bearer ${u.token}` });

  async function createUser(role: Role): Promise<User> {
    const email = `unlock-${randomUUID()}@e2e.local`;
    emails.push(email);
    const user = await prisma.user.create({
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
    return {
      id: user.id,
      token: (res.body as { accessToken: string }).accessToken,
    };
  }

  const newCourse = async (title: string) =>
    (
      await prisma.course.create({
        data: {
          slug: `unlock-${randomUUID()}`,
          title,
          instructorId: instructor.id,
          published: true,
        },
      })
    ).id;

  const setRule = (courseId: string, minScore: unknown, u = instructor) =>
    http()
      .put(`/api/manage/paths/${pathId}/courses/${courseId}/unlock-rule`)
      .set(as(u))
      .send({ minScore });
  const setCourses = (courseIds: string[]) =>
    http()
      .put(`/api/manage/paths/${pathId}/courses`)
      .set(as(instructor))
      .send({ courseIds })
      .expect(200);
  const rulesOf = async () => {
    const res = await http()
      .get(`/api/manage/paths/${pathId}`)
      .set(as(instructor))
      .expect(200);
    const rows = (res.body as { courses: ManagedRow[] }).courses;
    return Object.fromEntries(
      rows.map((r) => [r.courseId, r.unlockRule?.minScore ?? null]),
    );
  };
  const detailFor = async (u?: User) => {
    const req = http().get(`/api/paths/${slug}`);
    if (u) void req.set(as(u));
    const res = await req.expect(200);
    const courses = (res.body as { courses: PathCourse[] }).courses;
    return new Map(courses.map((c) => [c.id, c]));
  };
  const adaptiveScore = (courseId: string, score: number) =>
    prisma.practiceAttempt.create({
      data: {
        userId: student.id,
        courseId,
        mode: PracticeMode.ADAPTIVE,
        title: 'Kiểm tra năng lực',
        totalCount: 15,
        submittedAt: new Date(),
        score,
      },
    });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    instructor = await createUser(Role.INSTRUCTOR);
    otherInstructor = await createUser(Role.INSTRUCTOR);
    student = await createUser(Role.STUDENT);
    c1 = await newCourse('Khóa 1');
    c2 = await newCourse('Khóa 2');
    c3 = await newCourse('Khóa 3');

    const res = await http()
      .post('/api/manage/paths')
      .set(as(instructor))
      .send({ title: `Lộ trình ${randomUUID().slice(0, 6)}` })
      .expect(201);
    pathId = (res.body as { id: string }).id;
    slug = (res.body as { slug: string }).slug;
    await setCourses([c1, c2, c3]);
    await prisma.learningPath.update({
      where: { id: pathId },
      data: { published: true },
    });
  });

  afterAll(async () => {
    await prisma.learningPath.deleteMany({ where: { id: pathId } });
    await prisma.practiceAttempt.deleteMany({
      where: { course: { instructorId: instructor.id } },
    });
    await prisma.course.deleteMany({ where: { instructorId: instructor.id } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it('kiểm tra quyền và dữ liệu khi đặt luật', async () => {
    await setRule(c1, 6).expect(400);
    await setRule(c2, 6, otherInstructor).expect(403);
    await setRule(c2, 6, student).expect(403);
    await setRule(c2, 6.3).expect(400);
    await setRule(c2, 11).expect(400);
    await setRule(c2, -1).expect(400);
    await setRule(randomUUID(), 6).expect(404);
    await setRule(c2, 6).expect(200);
    await setRule(c3, 5.5).expect(200);
    expect(await rulesOf()).toEqual({ [c1]: null, [c2]: 6, [c3]: 5.5 });
  });

  it('khóa sau bị khóa tới khi điểm dự đoán cao nhất ở khóa trước đạt', async () => {
    const guest = await detailFor();
    expect(guest.get(c1)!.locked).toBe(false);
    expect(guest.get(c2)!.locked).toBe(true);

    let d = await detailFor(student);
    expect(d.get(c2)).toMatchObject({
      locked: true,
      prevBestScore: null,
      unlockRule: { type: 'ADAPTIVE_SCORE', minScore: 6 },
    });

    await adaptiveScore(c1, 5.5);
    d = await detailFor(student);
    expect(d.get(c2)).toMatchObject({ locked: true, prevBestScore: 5.5 });

    await adaptiveScore(c1, 7.2);
    d = await detailFor(student);
    expect(d.get(c2)).toMatchObject({ locked: false, prevBestScore: 7.2 });

    // Làm lại được điểm thấp hơn: vẫn mở vì tính điểm cao nhất
    await adaptiveScore(c1, 3);
    d = await detailFor(student);
    expect(d.get(c2)).toMatchObject({ locked: false, prevBestScore: 7.2 });
    // Khóa 3 xét điểm của khóa 2, chưa làm nên còn khóa
    expect(d.get(c3)!.locked).toBe(true);
  });

  it('khóa mềm: vẫn ghi danh khóa đang bị khóa từ danh mục được', async () => {
    await http()
      .post(`/api/courses/${c3}/enroll`)
      .set(as(student))
      .expect((res) => expect([200, 201]).toContain(res.status));
  });

  it('setCourses giữ luật theo khóa; khóa lên đầu hoặc bị bỏ thì mất luật', async () => {
    await setCourses([c3, c1, c2]);
    expect(await rulesOf()).toEqual({ [c3]: null, [c1]: null, [c2]: 6 });

    await setCourses([c3, c1]);
    await setCourses([c3, c1, c2]);
    expect(await rulesOf()).toEqual({ [c3]: null, [c1]: null, [c2]: null });

    await setRule(c1, 4).expect(200);
    await setRule(c1, null).expect(200);
    expect((await rulesOf())[c1]).toBeNull();
  });
});
