import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AI_CLIENT } from '../src/ai/ai-client';
import { AiUsageService } from '../src/ai/ai-usage.service';
import { AppModule } from '../src/app.module';
import { PracticeMode, Role } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { FakeAi, sseEvents } from './fake-ai';

const PASSWORD = 'Password@123';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Stream câu hỏi, sinh sẵn giải thích, ngân sách token (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const fake = new FakeAi();
  const emails: string[] = [];
  let instructor: { id: string; token: string };
  let student: { id: string; token: string };
  let courseId: string;
  let topicId: string;

  const http = () => request(app.getHttpServer());
  const as = (u: { token: string }) => ({ Authorization: `Bearer ${u.token}` });

  async function createUser(role: Role) {
    const email = `warm-${randomUUID()}@e2e.local`;
    emails.push(email);
    const { id } = await prisma.user.create({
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
    return { id, token: (res.body as { accessToken: string }).accessToken };
  }

  const addQuestion = () =>
    prisma.question.create({
      data: {
        courseId,
        topicId,
        createdById: instructor.id,
        type: 'SINGLE',
        difficulty: 'EASY',
        content: `Câu ${randomUUID()}`,
        options: {
          create: [
            { content: 'đúng', isCorrect: true, position: 0 },
            { content: 'sai', isCorrect: false, position: 1 },
          ],
        },
      },
      include: { options: { orderBy: { position: 'asc' } } },
    });
  type Q = Awaited<ReturnType<typeof addQuestion>>;

  /** Bài có sẵn lựa chọn (right = chọn phương án đúng), chưa nộp */
  const attempt = (
    mode: PracticeMode,
    answers: [Q, boolean][],
    deadlineAt?: Date,
  ) =>
    prisma.practiceAttempt.create({
      data: {
        userId: student.id,
        courseId,
        mode,
        title: 'Bài',
        totalCount: answers.length,
        deadlineAt,
        answers: {
          create: answers.map(([q, right], position) => ({
            questionId: q.id,
            position,
            optionOrder: q.options.map((o) => o.id),
            selectedOptionIds: [q.options[right ? 0 : 1].id],
            answeredAt: new Date(),
            isCorrect: mode === 'MOCK' ? null : right,
          })),
        },
      },
    });
  const explanationOf = (q: Q) =>
    prisma.aiExplanation.findUnique({ where: { questionId: q.id } });
  async function waitExplanation(q: Q) {
    for (let i = 0; i < 40; i++) {
      const e = await explanationOf(q);
      if (e) return e;
      await sleep(100);
    }
    throw new Error('Không có giải thích sinh sẵn');
  }
  const explain = (q: Q) =>
    http().post(`/api/ai/questions/${q.id}/explain`).set(as(student));
  const usageRows = (where: object) =>
    prisma.aiUsage.findMany({ where: { userId: student.id, ...where } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AI_CLIENT)
      .useValue(fake)
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    // Cổng thật để thử ngắt kết nối bằng fetch
    await app.listen(0);
    prisma = app.get(PrismaService);
    instructor = await createUser(Role.INSTRUCTOR);
    student = await createUser(Role.STUDENT);
    const course = await prisma.course.create({
      data: {
        slug: `warm-${randomUUID()}`,
        title: 'K',
        instructorId: instructor.id,
        published: true,
        topics: { create: { name: 'T' } },
        enrollments: { create: { userId: student.id } },
      },
      include: { topics: true },
    });
    courseId = course.id;
    topicId = course.topics[0].id;
  });

  afterAll(async () => {
    await prisma.practiceAttempt.deleteMany({ where: { courseId } });
    await prisma.course.deleteMany({ where: { id: courseId } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it('nộp bài ôn: câu sai có giải thích sẵn, câu đúng và câu đã có cache thì không gọi AI', async () => {
    const [cached, wrong, right] = [
      await addQuestion(),
      await addQuestion(),
      await addQuestion(),
    ];
    await prisma.aiExplanation.create({
      data: { questionId: cached.id, content: 'Có sẵn', model: fake.fastModel },
    });
    const before = fake.count('EXPLAIN');
    const a = await attempt('TOPIC', [
      [cached, false],
      [wrong, false],
      [right, true],
    ]);
    await http()
      .post(`/api/practice/${a.id}/submit`)
      .set(as(student))
      .expect(200);
    await waitExplanation(wrong);
    expect(await explanationOf(right)).toBeNull();
    expect((await explanationOf(cached))?.content).toBe('Có sẵn');

    // Chỉ một lượt gọi, tính vào lượt EXPLAIN; học viên bấm xem thì đọc cache
    const calls = fake.count('EXPLAIN');
    expect(calls).toBe(before + 1);
    const res = await explain(wrong).expect(200);
    expect(res.body).toMatchObject({ source: 'AI' });
    expect(fake.count('EXPLAIN')).toBe(calls);
    expect(await usageRows({ feature: 'EXPLAIN' })).toHaveLength(1);

    // Nộp lại không tạo thêm lượt gọi
    await http()
      .post(`/api/practice/${a.id}/submit`)
      .set(as(student))
      .expect(200);
    await sleep(300);
    expect(fake.count('EXPLAIN')).toBe(calls);
  });

  it('thi thử hết giờ tự nộp cũng sinh sẵn giải thích câu sai', async () => {
    const wrong = await addQuestion();
    const a = await attempt(
      'MOCK',
      [[wrong, false]],
      new Date(Date.now() - 60_000),
    );
    await http().get(`/api/practice/${a.id}`).set(as(student)).expect(200);
    await waitExplanation(wrong);
  });

  it('AI lỗi khi sinh sẵn: bài vẫn nộp được, bấm xem sau thì hỏi lại', async () => {
    const wrong = await addQuestion();
    const a = await attempt('TOPIC', [[wrong, false]]);
    fake.failing = true;
    await http()
      .post(`/api/practice/${a.id}/submit`)
      .set(as(student))
      .expect(200);
    for (let i = 0; i < 40; i++) {
      if ((await usageRows({ status: 'FALLBACK' })).length) break;
      await sleep(100);
    }
    fake.failing = false;
    expect(await usageRows({ status: 'FALLBACK' })).toHaveLength(1);
    expect(await explanationOf(wrong)).toBeNull();
    const res = await explain(wrong).expect(200);
    expect(res.body).toMatchObject({ source: 'AI' });
  });

  describe('SSE sinh câu hỏi', () => {
    const ai = (content: string) => ({
      type: 'SINGLE',
      content,
      options: [
        { content: 'đúng', isCorrect: true },
        { content: 'sai', isCorrect: false },
      ],
      explanation: 'vì',
      sourceExcerpt: 'nguồn',
    });
    interface Sent {
      id: string;
      content: string;
      options: { content: string; isCorrect?: boolean }[];
    }
    const form = () => ({
      topicId,
      difficulty: 'EASY',
      count: '5',
      text: 'tài liệu',
    });
    const teacherUrl = () =>
      `/api/manage/courses/${courseId}/ai/generate-questions/stream`;
    const teacher = () =>
      http().post(teacherUrl()).set(as(instructor)).field(form());
    const learner = () =>
      http()
        .post('/api/ai/personal-sets/stream')
        .set(as(student))
        .send({ ...form(), count: 5, courseId });
    const stored = (contents: string[]) =>
      prisma.question.findMany({
        where: { courseId, content: { in: contents } },
        orderBy: { createdAt: 'asc' },
      });

    afterEach(() => {
      fake.itemDelayMs = 0;
      fake.failAfter = Infinity;
    });

    it('giảng viên: gửi từng câu theo thứ tự, câu sai schema bị loại mà luồng vẫn tiếp tục', async () => {
      fake.json.GENERATE_QUESTIONS = {
        items: [
          ai('GV 1'),
          { type: 'ESSAY' },
          ai('GV 2'),
          ai('GV 2'),
          ai('GV 3'),
        ],
      };
      const res = await teacher().expect(201);
      expect(res.headers['content-type']).toContain('text/event-stream');
      const events = sseEvents<Sent>(res.text);
      expect(events.map((e) => e.event)).toEqual([
        'question',
        'question',
        'question',
        'done',
      ]);
      expect(events.slice(0, 3).map((e) => e.data.content)).toEqual([
        'GV 1',
        'GV 2',
        'GV 3',
      ]);
      expect(events[3].data).toEqual({ created: 3, skipped: 1, duplicates: 1 });
      expect(
        (await stored(['GV 1', 'GV 2', 'GV 3'])).map((q) => q.status),
      ).toEqual(['DRAFT', 'DRAFT', 'DRAFT']);
    });

    it('học viên: câu vào PERSONAL, không lộ đáp án đúng; lỗi giữa chừng giữ câu đã lưu', async () => {
      fake.json.GENERATE_QUESTIONS = {
        items: [ai('HV 1'), ai('HV 2'), ai('HV 3')],
      };
      fake.failAfter = 2;
      const res = await learner().expect(201);
      const events = sseEvents<Sent>(res.text);
      expect(events.map((e) => e.event)).toEqual([
        'question',
        'question',
        'error',
      ]);
      expect(res.text).not.toContain('isCorrect');
      expect(
        (await stored(['HV 1', 'HV 2', 'HV 3'])).map((q) => q.status),
      ).toEqual(['PERSONAL', 'PERSONAL']);

      fake.failAfter = Infinity;
      const ok = sseEvents<Sent>((await learner().expect(201)).text);
      expect(ok.at(-1)).toMatchObject({
        event: 'done',
        data: { created: 3, skipped: 0, duplicates: 0 },
      });
    });

    it('lỗi trước câu đầu tiên là lỗi HTTP và không để lại bộ rỗng; đang thi thử thì 423', async () => {
      const sets = () =>
        prisma.questionSet.count({ where: { ownerId: student.id } });
      const before = await sets();
      fake.failAfter = 0;
      await learner().expect(503);
      expect(await sets()).toBe(before);

      const mock = await attempt('MOCK', [], new Date(Date.now() + 60_000));
      await learner().expect(423);
      await prisma.practiceAttempt.delete({ where: { id: mock.id } });
    });

    it('client ngắt: dừng gọi AI, giữ câu đã lưu và ghi nhật ký kèm token', async () => {
      fake.json.GENERATE_QUESTIONS = {
        items: [1, 2, 3, 4, 5].map((i) => ai(`Ngắt ${i}`)),
      };
      fake.itemDelayMs = 200;
      const body = new FormData();
      for (const [k, v] of Object.entries(form())) body.set(k, v);
      const abort = new AbortController();
      const res = await fetch((await app.getUrl()) + teacherUrl(), {
        method: 'POST',
        headers: as(instructor),
        body,
        signal: abort.signal,
      });
      const first = await res.body!.getReader().read();
      expect(new TextDecoder().decode(first.value)).toContain('Ngắt 1');
      abort.abort();

      await sleep(1200);
      expect(fake.streamed).toBeLessThan(3);
      expect(
        await stored([1, 2, 3, 4, 5].map((i) => `Ngắt ${i}`)),
      ).toHaveLength(fake.streamed);
      expect(
        await prisma.aiUsage.findFirst({
          where: { userId: instructor.id, status: 'FAILED' },
        }),
      ).toMatchObject({ error: 'Người dùng đã hủy', inputTokens: 100 });
    });
  });

  describe('ngân sách token 24 giờ', () => {
    const budget = (value: number) =>
      Object.assign(app.get(AiUsageService), { dailyTokenBudget: value });
    const spent = async () => {
      const { _sum } = await prisma.aiUsage.aggregate({
        where: { createdAt: { gte: new Date(Date.now() - 86_400_000) } },
        _sum: { inputTokens: true, outputTokens: true },
      });
      return (_sum.inputTokens ?? 0) + (_sum.outputTokens ?? 0);
    };
    afterAll(() => budget(Number.MAX_SAFE_INTEGER));

    it('lượt lỗi đã tốn token vẫn tính; vượt ngân sách thì dùng dự phòng, không gọi AI', async () => {
      // AI trả cấu hình sai (chủ đề lạ): lượt FAILED nhưng token đã tốn
      fake.json.MOCK_CONFIG = {
        title: 'Đề',
        durationMin: 10,
        rules: [{ topic: 'Không có', difficulty: 'EASY', count: 1 }],
      };
      const before = await spent();
      await http()
        .post('/api/ai/mock')
        .set(as(student))
        .send({ courseId, request: 'đề 1 câu' })
        .expect(503);
      const [failed] = await usageRows({ feature: 'MOCK_CONFIG' });
      expect(failed).toMatchObject({
        status: 'FAILED',
        inputTokens: 100,
        outputTokens: 50,
      });
      expect((await spent()) - before).toBeGreaterThanOrEqual(150);

      const q = await addQuestion();
      await attempt('WEAKNESS', [[q, false]]);
      budget(await spent());
      const calls = fake.count('EXPLAIN');
      const generated = fake.count('GENERATE_QUESTIONS');
      const res = await explain(q).expect(200);
      expect(res.body).toMatchObject({ source: 'FALLBACK' });
      await http()
        .post(`/api/manage/courses/${courseId}/ai/generate-questions`)
        .set(as(instructor))
        .field({ topicId, difficulty: 'EASY', count: '1', text: 'tài liệu' })
        .expect(503);
      await http()
        .post('/api/ai/personal-sets/stream')
        .set(as(student))
        .send({ courseId, topicId, difficulty: 'EASY', count: 1, text: 'x' })
        .expect(503);
      expect(fake.count('GENERATE_QUESTIONS')).toBe(generated);
      expect(fake.count('EXPLAIN')).toBe(calls);

      // Còn ngân sách thì gọi lại bình thường
      budget((await spent()) + 1);
      const ok = await explain(q).expect(200);
      expect(ok.body).toMatchObject({ source: 'AI' });
    });
  });
});
