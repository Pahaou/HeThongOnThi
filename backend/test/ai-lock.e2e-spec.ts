import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AI_CLIENT } from '../src/ai/ai-client';
import { AppModule } from '../src/app.module';
import {
  Difficulty,
  PracticeMode,
  QuestionStatus,
  QuestionType,
  Role,
} from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { FakeAi } from './fake-ai';

const PASSWORD = 'Password@123';

interface Layer {
  route?: { path: string; methods: Record<string, boolean> };
}

/**
 * GĐ7 (ADR-006): khóa AI trong giờ thi và tách câu cá nhân khỏi ngân hàng.
 * Danh sách route AI lấy thẳng từ router, nên route mới thiếu khóa sẽ bị bắt.
 */
describe('Khóa AI trong giờ thi, tách câu cá nhân (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const emails: string[] = [];
  let instructor: { id: string; token: string };
  let student: { id: string; token: string };
  let courseId: string;
  let topicId: string;

  const http = () => request(app.getHttpServer());
  const as = (u: { token: string }) => ({ Authorization: `Bearer ${u.token}` });

  async function createUser(role: Role) {
    const email = `lock-${randomUUID()}@e2e.local`;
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

  /** Mọi route có đoạn /ai/ trong đường dẫn, tham số thay bằng uuid ngẫu nhiên. */
  function aiRoutes(): { method: string; path: string }[] {
    const express = app.getHttpAdapter().getInstance() as {
      router: { stack: Layer[] };
    };
    return express.router.stack
      .filter((l) => l.route && /\/ai\//.test(l.route.path))
      .flatMap((l) =>
        Object.keys(l.route!.methods).map((method) => ({
          method,
          path: l.route!.path.replace(/:\w+/g, randomUUID()),
        })),
      );
  }

  /** Gọi mọi route AI: route học viên gọi được phải trả 423 (403 = chỉ giảng viên). */
  async function expectAllLocked() {
    const routes = aiRoutes();
    const statuses: string[] = [];
    for (const r of routes) {
      const res = await (
        http() as unknown as Record<string, (p: string) => request.Test>
      )
        [r.method](r.path)
        .set(as(student))
        .send({});
      statuses.push(`${r.method.toUpperCase()} ${r.path} → ${res.status}`);
      expect([423, 403]).toContain(res.status);
      if (res.status === 423) {
        expect((res.body as { code: string }).code).toBe('EXAM_IN_PROGRESS');
      }
    }
    // Ít nhất các route AI học viên đã biết phải có mặt và bị khóa
    expect(
      statuses.filter((s) => s.endsWith('423')).length,
    ).toBeGreaterThanOrEqual(5);
    return statuses;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AI_CLIENT)
      .useValue(new FakeAi())
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    instructor = await createUser(Role.INSTRUCTOR);
    student = await createUser(Role.STUDENT);
    const course = await prisma.course.create({
      data: {
        slug: `lock-${randomUUID()}`,
        title: 'Khóa',
        instructorId: instructor.id,
        published: true,
        topics: { create: [{ name: 'HTTP' }, { name: 'Riêng' }] },
      },
      include: { topics: { orderBy: { name: 'asc' } } },
    });
    courseId = course.id;
    topicId = course.topics[0].id;
    await prisma.enrollment.create({ data: { userId: student.id, courseId } });
  });

  afterAll(async () => {
    await prisma.course.deleteMany({ where: { instructorId: instructor.id } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it('đang thi chính thức: mọi route AI trả 423, nộp xong thì mở lại', async () => {
    const exam = await prisma.exam.create({
      data: {
        courseId,
        createdById: instructor.id,
        title: 'Thi',
        opensAt: new Date(Date.now() - 60_000),
        closesAt: new Date(Date.now() + 3_600_000),
        durationSec: 600,
        candidates: {
          create: {
            userId: student.id,
            attempt: {
              create: {
                deadlineAt: new Date(Date.now() + 600_000),
                totalCount: 1,
              },
            },
          },
        },
      },
      include: { candidates: { include: { attempt: true } } },
    });
    await expectAllLocked();

    await prisma.examAttempt.update({
      where: { id: exam.candidates[0].attempt!.id },
      data: { status: 'SUBMITTED', submittedAt: new Date() },
    });
    await http().get('/api/ai/status').set(as(student)).expect(200);
    await prisma.exam.delete({ where: { id: exam.id } });
  });

  it('đang thi thử tính giờ: khóa; quá hạn hoặc đã nộp thì mở', async () => {
    const mock = await prisma.practiceAttempt.create({
      data: {
        userId: student.id,
        courseId,
        mode: PracticeMode.MOCK,
        title: 'Thi thử',
        totalCount: 0,
        deadlineAt: new Date(Date.now() + 600_000),
      },
    });
    await expectAllLocked();

    // Hết hạn mà chưa nộp (bỏ dở): không khóa mãi
    await prisma.practiceAttempt.update({
      where: { id: mock.id },
      data: { deadlineAt: new Date(Date.now() - 1000) },
    });
    await http().get('/api/ai/status').set(as(student)).expect(200);
    // Ôn tập thường (không tính giờ) không khóa
    await prisma.practiceAttempt.create({
      data: {
        userId: student.id,
        courseId,
        mode: PracticeMode.TOPIC,
        title: 'Ôn',
        totalCount: 0,
      },
    });
    await http().get('/api/ai/status').set(as(student)).expect(200);
  });

  it('câu cá nhân không vào ngân hàng giảng viên, không tính năng lực; xóa chủ đề không bị chặn', async () => {
    const privateTopic = (
      await prisma.topic.findFirstOrThrow({
        where: { courseId, name: 'Riêng' },
      })
    ).id;
    const set = await prisma.questionSet.create({
      data: { ownerId: student.id, courseId, title: 'Bộ của tôi' },
    });
    const personal = await prisma.question.create({
      data: {
        courseId,
        topicId: privateTopic,
        createdById: student.id,
        ownerId: student.id,
        setId: set.id,
        status: QuestionStatus.PERSONAL,
        type: QuestionType.SINGLE,
        difficulty: Difficulty.EASY,
        content: 'Câu riêng của học viên',
        options: {
          create: [
            { content: 'a', isCorrect: true, position: 0 },
            { content: 'b', isCorrect: false, position: 1 },
          ],
        },
      },
    });
    // Học viên đã làm sai câu cá nhân
    await prisma.practiceAttempt.create({
      data: {
        userId: student.id,
        courseId,
        mode: PracticeMode.PERSONAL,
        setId: set.id,
        title: 'Ôn bộ riêng',
        totalCount: 1,
        answers: {
          create: {
            questionId: personal.id,
            position: 0,
            optionOrder: [],
            isCorrect: false,
            answeredAt: new Date(),
          },
        },
      },
    });

    // Ngân hàng giảng viên: không thấy, kể cả lọc theo trạng thái PERSONAL hay mở theo id
    const list = await http()
      .get(`/api/manage/courses/${courseId}/questions`)
      .set(as(instructor))
      .expect(200);
    expect((list.body as { total: number }).total).toBe(0);
    await http()
      .get(`/api/manage/questions/${personal.id}`)
      .set(as(instructor))
      .expect(404);

    // Thống kê năng lực và sổ câu sai: không có câu cá nhân
    const stats = await http()
      .get(`/api/courses/${courseId}/stats`)
      .set(as(student))
      .expect(200);
    expect((stats.body as { total: { answered: number } }).total.answered).toBe(
      0,
    );
    const wrong = await http()
      .get(`/api/courses/${courseId}/wrong-questions`)
      .set(as(student))
      .expect(200);
    expect(JSON.stringify(wrong.body)).not.toContain(personal.id);

    // Xóa chủ đề chỉ còn câu cá nhân: được, câu cá nhân bị xóa theo
    await http()
      .delete(`/api/manage/topics/${privateTopic}`)
      .set(as(instructor))
      .expect((r) => expect(r.status).toBeLessThan(300));
    expect(await prisma.question.count({ where: { id: personal.id } })).toBe(0);
    // Chủ đề còn câu ngân hàng thì vẫn bị chặn như cũ
    await prisma.question.create({
      data: {
        courseId,
        topicId,
        createdById: instructor.id,
        type: QuestionType.SINGLE,
        difficulty: Difficulty.EASY,
        content: 'Câu ngân hàng',
      },
    });
    await http()
      .delete(`/api/manage/topics/${topicId}`)
      .set(as(instructor))
      .expect(400);
  });
});
