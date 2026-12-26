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
  LessonType,
  QuestionType,
  Role,
} from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { FakeAi } from './fake-ai';

const PASSWORD = 'Password@123';

interface User {
  id: string;
  email: string;
  token: string;
}

const aiQuestion = (content: string) => ({
  type: 'SINGLE',
  content,
  options: [
    { content: 'đúng', isCorrect: true },
    { content: 'sai', isCorrect: false },
  ],
  explanation: 'Vì đúng.',
  sourceExcerpt: 'Trích đoạn.',
});

/** FR-28 / NFR-07: bộ câu cá nhân chỉ chủ sở hữu thấy, không lọt vào ngân hàng, kỳ thi, thống kê. */
describe('Bộ câu cá nhân của học viên (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const fake = new FakeAi();
  const emails: string[] = [];
  let instructor: User;
  let a: User;
  let b: User;
  let courseId: string;
  let topicId: string;
  let lessonId: string;
  let setId: string;

  const http = () => request(app.getHttpServer());
  const as = (u: User) => ({ Authorization: `Bearer ${u.token}` });

  async function createUser(role: Role): Promise<User> {
    const email = `personal-${randomUUID()}@e2e.local`;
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
      email,
      token: (res.body as { accessToken: string }).accessToken,
    };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AI_CLIENT)
      .useValue(fake)
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    instructor = await createUser(Role.INSTRUCTOR);
    a = await createUser(Role.STUDENT);
    b = await createUser(Role.STUDENT);
    const course = await prisma.course.create({
      data: {
        slug: `personal-${randomUUID()}`,
        title: 'Cá nhân',
        instructorId: instructor.id,
        published: true,
        topics: { create: { name: 'HTTP' } },
        chapters: {
          create: {
            title: 'C1',
            position: 0,
            lessons: {
              create: {
                type: LessonType.READING,
                title: 'Bài HTTP',
                position: 0,
                content: 'HTTP dùng cổng 80.',
              },
            },
          },
        },
      },
      include: { topics: true, chapters: { include: { lessons: true } } },
    });
    courseId = course.id;
    topicId = course.topics[0].id;
    lessonId = course.chapters[0].lessons[0].id;
    // Ngân hàng chung: đúng 2 câu EASY đang dùng
    for (const content of ['Câu ngân hàng 1', 'Câu ngân hàng 2']) {
      await prisma.question.create({
        data: {
          courseId,
          topicId,
          createdById: instructor.id,
          type: QuestionType.SINGLE,
          difficulty: Difficulty.EASY,
          content,
          options: {
            create: [
              { content: 'x', isCorrect: true, position: 0 },
              { content: 'y', isCorrect: false, position: 1 },
            ],
          },
        },
      });
    }
    await prisma.enrollment.createMany({
      data: [
        { userId: a.id, courseId },
        { userId: b.id, courseId },
      ],
    });
  });

  afterAll(async () => {
    await prisma.practiceAttempt.deleteMany({
      where: { course: { instructorId: instructor.id } },
    });
    await prisma.course.deleteMany({ where: { instructorId: instructor.id } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it('học viên soạn bộ câu từ bài học đã ghi danh; câu lỗi/trùng bị loại', async () => {
    fake.json.GENERATE_QUESTIONS = {
      items: [
        aiQuestion('HTTP dùng cổng nào?'),
        aiQuestion('HTTP dùng cổng nào'),
        aiQuestion('HTTPS dùng cổng nào?'),
        { type: 'ESSAY', content: 'x' },
      ],
    };
    const create = (u: User, body: object) =>
      http().post('/api/ai/personal-sets').set(as(u)).send(body);
    const body = { courseId, topicId, difficulty: 'EASY', count: 3, lessonId };

    // Chưa ghi danh thì không được
    const outsider = await createUser(Role.STUDENT);
    await create(outsider, body).expect(403);
    await create(a, { ...body, lessonId: undefined }).expect(400);

    const res = await create(a, body).expect(201);
    expect(res.body).toMatchObject({ created: 2, skipped: 2 });
    setId = (res.body as { id: string }).id;
    expect(fake.last.GENERATE_QUESTIONS?.prompt).toContain(
      'HTTP dùng cổng 80.',
    );

    const stored = await prisma.question.findMany({ where: { setId } });
    expect(stored).toHaveLength(2);
    expect(
      stored.every((q) => q.status === 'PERSONAL' && q.ownerId === a.id),
    ).toBe(true);
  });

  it('(a) học viên B không xem, ôn, báo sai hay đề xuất được câu của A (404)', async () => {
    const qid = (await prisma.question.findFirstOrThrow({ where: { setId } }))
      .id;
    await http().get(`/api/ai/personal-sets/${setId}`).set(as(b)).expect(404);
    await http()
      .post(`/api/ai/personal-sets/${setId}/practice`)
      .set(as(b))
      .expect(404);
    await http()
      .delete(`/api/ai/personal-sets/${setId}`)
      .set(as(b))
      .expect(404);
    await http()
      .post(`/api/ai/personal-questions/${qid}/report`)
      .set(as(b))
      .send({})
      .expect(404);
    await http()
      .post(`/api/ai/personal-questions/${qid}/propose`)
      .set(as(b))
      .expect(404);
    const listB = await http()
      .get(`/api/ai/personal-sets?courseId=${courseId}`)
      .set(as(b))
      .expect(200);
    expect(listB.body).toEqual([]);

    const own = await http()
      .get(`/api/ai/personal-sets/${setId}`)
      .set(as(a))
      .expect(200);
    expect((own.body as { questions: unknown[] }).questions).toHaveLength(2);
  });

  it('A ôn bộ câu: chấm như ôn tập, câu gắn nhãn cá nhân, không tính vào thống kê năng lực', async () => {
    const attempt = (
      await http()
        .post(`/api/ai/personal-sets/${setId}/practice`)
        .set(as(a))
        .expect(201)
    ).body as {
      id: string;
      mode: string;
      questions: {
        questionId: string;
        personal: boolean;
        options: { id: string }[];
      }[];
    };
    expect(attempt.mode).toBe('PERSONAL');
    expect(attempt.questions.every((q) => q.personal)).toBe(true);
    const q0 = attempt.questions[0];
    await http()
      .put(`/api/practice/${attempt.id}/answers/${q0.questionId}`)
      .set(as(a))
      .send({ selectedOptionIds: [q0.options[0].id] })
      .expect(200);

    const stats = await http()
      .get(`/api/courses/${courseId}/stats`)
      .set(as(a))
      .expect(200);
    expect((stats.body as { total: { answered: number } }).total.answered).toBe(
      0,
    );
  });

  it('(b) câu cá nhân không có trong ngân hàng giảng viên, ôn tập chung, đề thi chính thức', async () => {
    const personalIds = new Set(
      (await prisma.question.findMany({ where: { setId } })).map((q) => q.id),
    );
    const bank = await http()
      .get(`/api/manage/courses/${courseId}/questions?pageSize=100`)
      .set(as(instructor))
      .expect(200);
    const bankIds = (bank.body as { items: { id: string }[] }).items.map(
      (q) => q.id,
    );
    expect(bankIds).toHaveLength(2);
    expect(bankIds.some((id) => personalIds.has(id))).toBe(false);

    // Ôn tập chung theo chủ đề: chỉ có 2 câu ngân hàng
    const topic = await http()
      .post('/api/practice/topic')
      .set(as(b))
      .send({ courseId, count: 10 })
      .expect(201);
    const topicIds = (
      topic.body as { questions: { questionId: string }[] }
    ).questions.map((q) => q.questionId);
    expect(topicIds).toHaveLength(2);
    expect(topicIds.some((id) => personalIds.has(id))).toBe(false);

    // Kỳ thi chính thức cần 2 câu EASY: chỉ lấy được từ ngân hàng
    const blueprint = await prisma.examBlueprint.create({
      data: {
        courseId,
        title: 'Ma trận',
        durationSec: 600,
        rules: { create: { topicId, difficulty: Difficulty.EASY, count: 2 } },
      },
    });
    const exam = (
      await http()
        .post(`/api/manage/courses/${courseId}/exams`)
        .set(as(instructor))
        .send({
          title: 'Chính thức',
          blueprintId: blueprint.id,
          opensAt: new Date(Date.now() - 60_000).toISOString(),
          closesAt: new Date(Date.now() + 3_600_000).toISOString(),
          durationSec: 600,
        })
        .expect(201)
    ).body as { id: string };
    await http()
      .post(`/api/manage/exams/${exam.id}/candidates`)
      .set(as(instructor))
      .send({ emails: [a.email] })
      .expect(200);
    await http()
      .patch(`/api/manage/exams/${exam.id}/publish`)
      .set(as(instructor))
      .send({ published: true })
      .expect(204);
    await http()
      .post(`/api/exams/${exam.id}/start`)
      .set(as(a))
      .send({ sessionId: randomUUID() })
      .expect(200);
    const paper = await prisma.attemptQuestion.findMany({
      where: { attempt: { candidate: { examId: exam.id } } },
    });
    expect(paper).toHaveLength(2);
    expect(paper.some((q) => personalIds.has(q.questionId))).toBe(false);
    // Đang thi: mọi API bộ câu cá nhân bị khóa
    await http().get(`/api/ai/personal-sets/${setId}`).set(as(a)).expect(423);
    await prisma.exam.delete({ where: { id: exam.id } });
  });

  it('báo câu sai; đề xuất cho giảng viên tạo bản chép DRAFT, câu gốc không đổi, không đề xuất trùng', async () => {
    const q = await prisma.question.findFirstOrThrow({
      where: { setId },
      orderBy: { createdAt: 'asc' },
    });
    await http()
      .post(`/api/ai/personal-questions/${q.id}/report`)
      .set(as(a))
      .send({ note: 'Đáp án sai' })
      .expect(204);
    expect(
      await prisma.question.findUniqueOrThrow({ where: { id: q.id } }),
    ).toMatchObject({ reportNote: 'Đáp án sai', status: 'PERSONAL' });

    const res = await http()
      .post(`/api/ai/personal-questions/${q.id}/propose`)
      .set(as(a))
      .expect(201);
    const copy = await prisma.question.findUniqueOrThrow({
      where: { id: (res.body as { id: string }).id },
      include: { options: true },
    });
    expect(copy).toMatchObject({
      status: 'DRAFT',
      ownerId: null,
      proposedById: a.id,
      content: q.content,
    });
    expect(copy.options).toHaveLength(2);
    expect(
      (await prisma.question.findUniqueOrThrow({ where: { id: q.id } })).status,
    ).toBe('PERSONAL');
    await http()
      .post(`/api/ai/personal-questions/${q.id}/propose`)
      .set(as(a))
      .expect(409);

    // Xóa bộ: câu cá nhân xóa theo, bản đề xuất trong ngân hàng còn nguyên
    await http()
      .delete(`/api/ai/personal-sets/${setId}`)
      .set(as(a))
      .expect(204);
    expect(await prisma.question.count({ where: { setId } })).toBe(0);
    expect(await prisma.question.count({ where: { id: copy.id } })).toBe(1);
  });

  it('(d) đề thi thử AI: cấu hình sai bị từ chối, không tạo đề; đúng thì server chọn câu', async () => {
    const mock = (body: object, u = a) =>
      http()
        .post('/api/ai/mock')
        .set(as(u))
        .send({ courseId, request: '2 câu HTTP dễ, 20 phút', ...body });
    const submit = (id: string, u = a) =>
      http().post(`/api/practice/${id}/submit`).set(as(u)).expect(200);
    const attempts = () =>
      prisma.practiceAttempt.count({ where: { userId: a.id, mode: 'MOCK' } });
    const before = await attempts();

    for (const bad of [
      { rules: 'không phải mảng' },
      {
        title: 'x',
        durationMin: 20,
        rules: [{ topic: 'Không có', difficulty: 'EASY', count: 2 }],
      },
      {
        title: 'x',
        durationMin: 20,
        rules: [{ topic: 'HTTP', difficulty: 'EASY', count: 0 }],
      },
      {
        title: 'x',
        durationMin: 999,
        rules: [{ topic: 'HTTP', difficulty: 'EASY', count: 2 }],
      },
    ]) {
      fake.json.MOCK_CONFIG = bad;
      await mock({}).expect(503);
    }
    expect(await attempts()).toBe(before);

    // Kho thiếu: báo rõ ô nào
    fake.json.MOCK_CONFIG = {
      title: 'Ôn HTTP',
      durationMin: 20,
      rules: [{ topic: 'http', difficulty: 'EASY', count: 5 }],
    };
    const short = await mock({}).expect(400);
    expect((short.body as { message: string }).message).toContain(
      'HTTP (dễ) cần 5, có 2',
    );
    expect(await attempts()).toBe(before);

    fake.json.MOCK_CONFIG = {
      title: 'Ôn HTTP',
      durationMin: 20,
      rules: [{ topic: ' http ', difficulty: 'EASY', count: 2 }],
    };
    const ok = (await mock({}).expect(201)).body as {
      id: string;
      mode: string;
      title: string;
      deadlineAt: string;
      questions: { personal: boolean }[];
    };
    expect(ok).toMatchObject({ mode: 'MOCK', title: 'Đề AI: Ôn HTTP' });
    expect(ok.questions).toHaveLength(2);
    expect(new Date(ok.deadlineAt).getTime() - Date.now()).toBeGreaterThan(
      19 * 60_000,
    );
    expect(fake.last.MOCK_CONFIG?.prompt).toContain('"HTTP": dễ 2');
    const stored = await prisma.practiceAttempt.findUniqueOrThrow({
      where: { id: ok.id },
    });
    expect(stored.spec).toMatchObject({ source: 'AI', includePersonal: false });
    // Đang làm đề tính giờ: AI khóa
    await mock({}).expect(423);
    await submit(ok.id);

    // Thêm câu cá nhân vào kho chọn; đề có câu cá nhân không tính vào điểm thi thử
    const set = await prisma.questionSet.create({
      data: { ownerId: a.id, courseId, title: 'Riêng' },
    });
    await prisma.question.create({
      data: {
        courseId,
        topicId,
        createdById: a.id,
        ownerId: a.id,
        setId: set.id,
        status: 'PERSONAL',
        type: QuestionType.SINGLE,
        difficulty: Difficulty.EASY,
        content: 'Câu riêng cho đề AI',
        options: {
          create: [
            { content: 'đ', isCorrect: true, position: 0 },
            { content: 's', isCorrect: false, position: 1 },
          ],
        },
      },
    });
    fake.json.MOCK_CONFIG = {
      title: 'Có câu riêng',
      durationMin: 10,
      rules: [{ topic: 'HTTP', difficulty: 'EASY', count: 3 }],
    };
    await mock({}).expect(400);
    const withPersonal = (await mock({ includePersonal: true }).expect(201))
      .body as {
      id: string;
      questions: { personal: boolean }[];
    };
    expect(withPersonal.questions.filter((q) => q.personal)).toHaveLength(1);
    await submit(withPersonal.id);
    const stats = await http()
      .get(`/api/courses/${courseId}/stats`)
      .set(as(a))
      .expect(200);
    const scores = (
      stats.body as { mockScores: { id: string }[] }
    ).mockScores.map((m) => m.id);
    expect(scores).toContain(ok.id);
    expect(scores).not.toContain(withPersonal.id);
  });

  it('đề theo điểm yếu: cần có số liệu ôn tập, dựng từ thống kê không gọi AI', async () => {
    const weak = (u: User) =>
      http().post('/api/ai/mock/weakness').set(as(u)).send({ courseId });
    const outsider = await createUser(Role.STUDENT);
    await prisma.enrollment.create({ data: { userId: outsider.id, courseId } });
    await weak(outsider).expect(400);

    const calls = fake.count('MOCK_CONFIG');
    const res = (await weak(a).expect(201)).body as {
      id: string;
      title: string;
      questions: unknown[];
    };
    expect(res.title).toBe('Đề theo điểm yếu: HTTP');
    expect(res.questions).toHaveLength(2);
    expect(fake.count('MOCK_CONFIG')).toBe(calls);
    await http().post(`/api/practice/${res.id}/submit`).set(as(a)).expect(200);
  });

  it('phân tích sau thi thử: kế hoạch 7 ngày chỉ trỏ tới bài học / đề có thật; có cache; AI lỗi vẫn có nhận xét', async () => {
    const bank = await prisma.question.findFirstOrThrow({
      where: { courseId, ownerId: null },
    });
    const published = await prisma.examBlueprint.create({
      data: {
        courseId,
        title: 'Đề công bố',
        durationSec: 600,
        published: true,
      },
    });
    const mockOf = (u: User, submitted: boolean) =>
      prisma.practiceAttempt.create({
        data: {
          userId: u.id,
          courseId,
          mode: 'MOCK',
          title: 'Thi thử',
          totalCount: 1,
          correctCount: 0,
          score: 0,
          deadlineAt: new Date(Date.now() - 60_000),
          submittedAt: submitted ? new Date() : null,
          answers: {
            create: {
              questionId: bank.id,
              position: 0,
              optionOrder: [],
              isCorrect: false,
            },
          },
        },
      });
    const analyze = (id: string, u: User) =>
      http().post(`/api/ai/mock-analysis/${id}`).set(as(u));

    const open = await mockOf(b, false);
    await analyze(open.id, b).expect(409);
    const done = await mockOf(b, true);
    await analyze(done.id, a).expect(404);

    fake.json.MOCK_ANALYSIS = {
      comment: 'Bạn yếu phần HTTP.',
      plan: [
        { day: 1, task: 'Đọc lại bài', ref: 'L1' },
        { day: 2, task: 'Làm đề', ref: 'd1' },
        { day: 3, task: 'Bài không có', ref: 'L9' },
        { day: 9, task: 'Ngày lạ', ref: '' },
        { day: 4, task: 'Tự ôn câu sai', ref: '' },
      ],
    };
    const res = (await analyze(done.id, b).expect(200)).body as {
      stats: { topics: { name: string; correct: number; total: number }[] };
      analysis: {
        source: string;
        dropped: number;
        plan: {
          day: number;
          lesson?: { id: string };
          blueprint?: { title: string };
        }[];
      };
    };
    expect(res.stats.topics).toEqual([{ name: 'HTTP', correct: 0, total: 1 }]);
    expect(res.analysis.source).toBe('AI');
    expect(res.analysis.dropped).toBe(2);
    expect(res.analysis.plan).toEqual([
      {
        day: 1,
        task: 'Đọc lại bài',
        lesson: { id: lessonId, title: 'Bài HTTP' },
      },
      {
        day: 2,
        task: 'Làm đề',
        blueprint: { id: published.id, title: 'Đề công bố' },
      },
      { day: 4, task: 'Tự ôn câu sai' },
    ]);
    expect(fake.last.MOCK_ANALYSIS?.prompt).toContain('L1: bài học "Bài HTTP"');

    const calls = fake.count('MOCK_ANALYSIS');
    await analyze(done.id, b).expect(200);
    expect(fake.count('MOCK_ANALYSIS')).toBe(calls);

    fake.failing = true;
    const other = await mockOf(b, true);
    const fb = (await analyze(other.id, b).expect(200)).body as {
      analysis: { source: string; comment: string };
    };
    fake.failing = false;
    expect(fb.analysis.source).toBe('FALLBACK');
    expect(fb.analysis.comment).toContain('HTTP (0/1)');
  });
});
