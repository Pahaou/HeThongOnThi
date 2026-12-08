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
  QuestionSource,
  QuestionStatus,
  QuestionType,
  Role,
} from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { FakeAi } from './fake-ai';

const PASSWORD = 'Password@123';

/** FR-23: AI rà soát câu chờ duyệt / câu import, gắn cờ cảnh báo. */
describe('AI rà soát câu hỏi (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const fake = new FakeAi();
  const emails: string[] = [];
  let instructor: { id: string; token: string };
  let student: { id: string; token: string };
  let courseId: string;
  let topicId: string;
  const ids: Record<string, string> = {};

  const http = () => request(app.getHttpServer());
  const as = (u: { token: string }) => ({ Authorization: `Bearer ${u.token}` });
  const review = (body: object = {}, u = instructor) =>
    http()
      .post(`/api/manage/courses/${courseId}/ai/review-questions`)
      .set(as(u))
      .send(body);

  async function createUser(role: Role) {
    const email = `review-${randomUUID()}@e2e.local`;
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

  async function question(
    key: string,
    content: string,
    extra: {
      status?: QuestionStatus;
      source?: QuestionSource;
      ownerId?: string;
      at?: number;
    } = {},
  ) {
    const q = await prisma.question.create({
      data: {
        courseId,
        topicId,
        createdById: extra.ownerId ?? instructor.id,
        ownerId: extra.ownerId,
        type: QuestionType.SINGLE,
        difficulty: Difficulty.EASY,
        content,
        status: extra.status ?? QuestionStatus.DRAFT,
        source: extra.source ?? QuestionSource.AI,
        // Thứ tự tạo cố định để biết câu nào đứng thứ mấy trong lô (mới trước)
        createdAt: new Date(Date.now() - (extra.at ?? 0) * 1000),
        options: {
          create: [
            { content: 'a', isCorrect: true, position: 0 },
            { content: 'b', isCorrect: false, position: 1 },
          ],
        },
      },
    });
    ids[key] = q.id;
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
    student = await createUser(Role.STUDENT);
    const course = await prisma.course.create({
      data: {
        slug: `review-${randomUUID()}`,
        title: 'Rà soát',
        instructorId: instructor.id,
        topics: { create: { name: 'HTTP' } },
      },
      include: { topics: true },
    });
    courseId = course.id;
    topicId = course.topics[0].id;

    await question('draft1', 'Cổng mặc định của HTTP?', { at: 1 });
    await question('draft2', 'HTTP có trạng thái không?', { at: 2 });
    await question('imported', 'Mã 404 nghĩa là gì?', {
      status: QuestionStatus.ACTIVE,
      source: QuestionSource.IMPORT,
      at: 3,
    });
    await question('active', 'GET dùng để làm gì?', {
      status: QuestionStatus.ACTIVE,
      source: QuestionSource.MANUAL,
      at: 4,
    });
    await question('personal', 'Câu riêng của học viên', {
      status: QuestionStatus.PERSONAL,
      ownerId: student.id,
      at: 5,
    });
  });

  afterAll(async () => {
    await prisma.course.deleteMany({ where: { instructorId: instructor.id } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  beforeEach(() => {
    fake.failing = false;
  });

  it('chỉ giảng viên của khóa; giảng viên không đặt được trạng thái PERSONAL', async () => {
    await review({}, student).expect(403);
    await review({ questionIds: [randomUUID()] }).expect(404);
    await http()
      .patch(`/api/manage/questions/${ids.draft1}`)
      .set(as(instructor))
      .send({ status: 'PERSONAL' })
      .expect(400);
  });

  it('gắn cờ cho câu chờ duyệt và câu import; câu cá nhân và câu đã dùng không bị rà; kết quả sai bị loại', async () => {
    fake.json.REVIEW_QUESTIONS = {
      items: [
        {
          index: 1,
          flags: ['WRONG_KEY', 'WRONG_KEY'],
          note: 'Cổng 80 mới đúng',
        },
        { index: 2, flags: [], note: '' },
        { index: 3, flags: ['DUPLICATE'], note: 'Trùng câu ngân hàng' },
        { index: 9, flags: ['AMBIGUOUS'], note: 'index lạ' },
        { index: 1, flags: [], note: 'lặp' },
        { index: 2, flags: ['NOT_A_FLAG'], note: 'sai enum' },
      ],
    };
    const res = await review().expect(200);
    expect(res.body).toEqual({ reviewed: 3, flagged: 2, rejected: 3 });

    const prompt = fake.last.REVIEW_QUESTIONS?.prompt ?? '';
    // Lô gồm 2 câu chờ duyệt + câu import, mới trước
    expect(prompt).toContain('1. [SINGLE] Cổng mặc định của HTTP?');
    expect(prompt).toContain('3. [SINGLE] Mã 404 nghĩa là gì?');
    expect(prompt).not.toContain('Câu riêng của học viên');
    // Câu đang dùng chỉ để so trùng, không bị rà
    expect(prompt).toMatch(
      /<ngan_hang>[\s\S]*GET dùng để làm gì\?[\s\S]*<\/ngan_hang>/,
    );

    const stored = await prisma.aiQuestionReview.findUniqueOrThrow({
      where: { questionId: ids.draft1 },
    });
    expect(stored).toMatchObject({ flags: ['WRONG_KEY'], model: 'fake' });

    // Lọc ngân hàng theo cờ
    const list = (flag: string) =>
      http()
        .get(`/api/manage/courses/${courseId}/questions?flag=${flag}`)
        .set(as(instructor))
        .expect(200)
        .then(
          (r) =>
            r.body as {
              items: { id: string; aiReview: { flags: string[] } | null }[];
            },
        );
    expect((await list('WRONG_KEY')).items.map((q) => q.id)).toEqual([
      ids.draft1,
    ]);
    expect((await list('ANY')).items).toHaveLength(2);

    // Lần sau không rà lại câu đã rà bằng cùng model
    const again = await review().expect(200);
    expect(again.body).toEqual({
      reviewed: 0,
      flagged: 0,
      rejected: 0,
    });
  });

  it('sửa câu thì xóa cờ cũ; AI lỗi thì 503 nhưng vẫn duyệt được', async () => {
    await http()
      .patch(`/api/manage/questions/${ids.draft1}`)
      .set(as(instructor))
      .send({ content: 'Cổng mặc định của HTTP là bao nhiêu?' })
      .expect(200);
    expect(
      await prisma.aiQuestionReview.count({
        where: { questionId: ids.draft1 },
      }),
    ).toBe(0);

    fake.failing = true;
    await review({ questionIds: [ids.draft1] }).expect(503);
    await http()
      .patch(`/api/manage/questions/${ids.draft1}`)
      .set(as(instructor))
      .send({ status: 'ACTIVE' })
      .expect(200);
  });

  it('duyệt / loại hàng loạt: 20 câu một lần, câu chưa hợp lệ phải sửa trước, chỉ giảng viên của khóa', async () => {
    const bulk = (body: object, u = instructor) =>
      http()
        .post(`/api/manage/courses/${courseId}/questions/bulk`)
        .set(as(u))
        .send(body);
    const created = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        prisma.question.create({
          data: {
            courseId,
            topicId,
            createdById: instructor.id,
            type: QuestionType.SINGLE,
            difficulty: Difficulty.EASY,
            content: `Câu hàng loạt ${i}`,
            status: QuestionStatus.DRAFT,
            source: QuestionSource.AI,
            options: {
              create: [
                // Câu 0 sai luật: một đáp án mà có hai phương án đúng
                { content: 'a', isCorrect: true, position: 0 },
                { content: 'b', isCorrect: i === 0, position: 1 },
              ],
            },
          },
        }),
      ),
    );
    const draftIds = created.map((q) => q.id);
    const other = await createUser(Role.INSTRUCTOR);

    await bulk({ ids: draftIds, action: 'APPROVE' }, student).expect(403);
    await bulk({ ids: draftIds, action: 'APPROVE' }, other).expect(403);
    await bulk({ ids: [...draftIds, ids.personal], action: 'APPROVE' }).expect(
      404,
    );
    await bulk({ ids: draftIds, action: 'DELETE' }).expect(400);

    const res = await bulk({
      ids: [...draftIds, ids.active],
      action: 'APPROVE',
    }).expect(200);
    expect(res.body).toEqual({
      updated: 19,
      notDraft: 1,
      invalid: [{ id: draftIds[0], content: 'Câu hàng loạt 0' }],
    });
    expect(
      await prisma.question.count({
        where: { id: { in: draftIds }, status: QuestionStatus.ACTIVE },
      }),
    ).toBe(19);

    const rejected = await bulk({
      ids: [draftIds[0]],
      action: 'REJECT',
    }).expect(200);
    expect((rejected.body as { updated: number }).updated).toBe(1);
    expect(
      (await prisma.question.findUniqueOrThrow({ where: { id: draftIds[0] } }))
        .status,
    ).toBe(QuestionStatus.ARCHIVED);
  });

  it('AI viết giải thích còn thiếu: chỉ là đề xuất, giảng viên dùng hoặc bỏ', async () => {
    const fill = (body: object, u = instructor) =>
      http()
        .post(`/api/manage/courses/${courseId}/ai/fill-explanations`)
        .set(as(u))
        .send(body);
    await prisma.question.update({
      where: { id: ids.imported },
      data: { explanation: 'Giải thích có sẵn' },
    });
    await fill({}, student).expect(403);
    // Câu cá nhân và câu đã có giải thích không được gửi cho AI
    expect(
      (await fill({ questionIds: [ids.personal, ids.imported] }).expect(200))
        .body,
    ).toEqual({ suggested: 0, rejected: 0 });

    fake.json.FILL_EXPLANATIONS = {
      items: [
        { index: 1, explanation: '  GET dùng để lấy tài nguyên.  ' },
        { index: 2, explanation: 'index lạ' },
        { index: 1, explanation: 'lặp' },
        { index: 1 },
      ],
    };
    const res = await fill({ questionIds: [ids.active] }).expect(200);
    expect(res.body).toEqual({ suggested: 1, rejected: 3 });
    expect(fake.last.FILL_EXPLANATIONS?.tier).toBe('fast');

    let q = await prisma.question.findUniqueOrThrow({
      where: { id: ids.active },
    });
    // Câu đang dùng không bị ghi đè giải thích
    expect(q.explanation).toBe('');
    expect(q.suggestedExplanation).toBe('GET dùng để lấy tài nguyên.');

    // Dùng bản AI: chép vào giải thích, đề xuất tự bỏ
    await http()
      .patch(`/api/manage/questions/${ids.active}`)
      .set(as(instructor))
      .send({ explanation: q.suggestedExplanation })
      .expect(200);
    q = await prisma.question.findUniqueOrThrow({ where: { id: ids.active } });
    expect(q).toMatchObject({
      explanation: 'GET dùng để lấy tài nguyên.',
      suggestedExplanation: null,
    });

    // Bỏ đề xuất
    await prisma.question.update({
      where: { id: ids.draft2 },
      data: { suggestedExplanation: 'Đề xuất chưa hay' },
    });
    await http()
      .patch(`/api/manage/questions/${ids.draft2}`)
      .set(as(instructor))
      .send({ dismissSuggestion: true })
      .expect(200);
    q = await prisma.question.findUniqueOrThrow({ where: { id: ids.draft2 } });
    expect(q).toMatchObject({ explanation: '', suggestedExplanation: null });
  });

  it('AI đề xuất ma trận: báo đủ/thiếu từ số câu thật; đề xuất sai bị từ chối; sinh bù từ bài học', async () => {
    const suggest = (body: object = {}, u = instructor) =>
      http()
        .post(`/api/manage/courses/${courseId}/ai/suggest-blueprint`)
        .set(as(u))
        .send(body);
    const easy = await prisma.question.count({
      where: { topicId, difficulty: 'EASY', status: 'ACTIVE', ownerId: null },
    });
    const valid = {
      title: 'Thi thử HTTP',
      durationMin: 30,
      rationale: 'Nặng phần cơ bản.',
      rules: [
        { topic: '  http ', difficulty: 'EASY', count: 2 },
        { topic: 'HTTP', difficulty: 'MEDIUM', count: 3 },
      ],
    };
    fake.json.SUGGEST_BLUEPRINT = valid;
    await suggest({}, student).expect(403);
    const res = await suggest({ goal: 'Ôn cuối kỳ', totalQuestions: 5 }).expect(
      200,
    );
    expect(res.body).toMatchObject({
      title: 'Thi thử HTTP',
      durationSec: 1800,
      rules: [
        {
          topicId,
          topicName: 'HTTP',
          difficulty: 'EASY',
          count: 2,
          available: easy,
        },
        { topicId, difficulty: 'MEDIUM', count: 3, available: 0 },
      ],
      shortage: [{ difficulty: 'MEDIUM', missing: 3 }],
    });
    const prompt = fake.last.SUGGEST_BLUEPRINT?.prompt ?? '';
    expect(prompt).toContain(`"HTTP": dễ ${easy}, trung bình 0, khó 0 câu`);
    expect(prompt).toContain('Ôn cuối kỳ');
    // Không lưu gì: giảng viên tự lưu thành đề
    expect(await prisma.examBlueprint.count({ where: { courseId } })).toBe(0);

    for (const [rules, why] of [
      [[{ topic: 'Không có', difficulty: 'EASY', count: 2 }], 'chủ đề lạ'],
      [[{ topic: 'HTTP', difficulty: 'EASY', count: -1 }], 'số câu -1'],
      [
        [
          { topic: 'HTTP', difficulty: 'EASY', count: 1 },
          { topic: 'http', difficulty: 'EASY', count: 1 },
        ],
        'trùng',
      ],
    ] as const) {
      fake.json.SUGGEST_BLUEPRINT = { ...valid, rules };
      const bad = await suggest().expect(503);
      expect((bad.body as { message: string }).message).toContain(why);
    }

    // Sinh bù: cần nội dung bài học
    const fillGap = () =>
      http()
        .post(`/api/manage/courses/${courseId}/ai/fill-gap`)
        .set(as(instructor))
        .send({ topicId, difficulty: 'MEDIUM', count: 3 });
    await fillGap().expect(400);
    await prisma.chapter.create({
      data: {
        courseId,
        title: 'Chương 1',
        position: 0,
        lessons: {
          create: {
            type: 'READING',
            title: 'Giao thức HTTP',
            position: 0,
            content: 'HTTP dùng cổng 80, HTTPS dùng cổng 443.',
          },
        },
      },
    });
    fake.json.GENERATE_QUESTIONS = {
      items: [
        {
          type: 'SINGLE',
          content: 'HTTPS dùng cổng nào?',
          options: [
            { content: '443', isCorrect: true },
            { content: '80', isCorrect: false },
          ],
          explanation: '',
          sourceExcerpt: 'HTTPS dùng cổng 443.',
        },
      ],
    };
    const filled = await fillGap().expect(201);
    expect(filled.body).toMatchObject({ created: 1 });
    expect(fake.last.GENERATE_QUESTIONS?.prompt).toContain('## Giao thức HTTP');
    expect(
      await prisma.question.findFirstOrThrow({
        where: { courseId, content: 'HTTPS dùng cổng nào?' },
      }),
    ).toMatchObject({ status: 'DRAFT', difficulty: 'MEDIUM' });
  });

  it('tóm tắt kỳ thi: chỉ khi đã đóng và chấm xong; số liệu server tính; có cache; AI lỗi vẫn có số liệu', async () => {
    const [a, b, c] = await Promise.all([
      createUser(Role.STUDENT),
      createUser(Role.STUDENT),
      createUser(Role.STUDENT),
    ]);
    const qA = await prisma.question.findUniqueOrThrow({
      where: { id: ids.active },
      include: { options: true },
    });
    const snap = {
      type: 'SINGLE',
      content: qA.content,
      options: qA.options.map((o) => ({
        id: o.id,
        content: o.content,
        isCorrect: o.isCorrect,
      })),
    };
    const exam = await prisma.exam.create({
      data: {
        courseId,
        createdById: instructor.id,
        title: 'Giữa kỳ',
        opensAt: new Date(Date.now() - 7_200_000),
        closesAt: new Date(Date.now() + 3_600_000),
        durationSec: 600,
      },
    });
    const attempt = (userId: string, score: number, correct: boolean) =>
      prisma.examCandidate.create({
        data: {
          examId: exam.id,
          userId,
          attempt: {
            create: {
              status: 'GRADED',
              deadlineAt: new Date(Date.now() - 3_600_000),
              totalCount: 1,
              correctCount: correct ? 1 : 0,
              score,
              questions: {
                create: {
                  position: 0,
                  questionId: qA.id,
                  snapshot: snap,
                  isCorrect: correct,
                },
              },
            },
          },
        },
        include: { attempt: true },
      });
    await attempt(a.id, 4, false);
    const late = await attempt(b.id, 9, true);
    await prisma.examCandidate.create({
      data: { examId: exam.id, userId: c.id },
    });

    const summary = (u = instructor) =>
      http().post(`/api/manage/exams/${exam.id}/ai/summary`).set(as(u));
    await summary(a).expect(403);
    // Chưa đóng
    await summary().expect(409);
    await prisma.exam.update({
      where: { id: exam.id },
      data: { closesAt: new Date(Date.now() - 60_000) },
    });
    // Còn bài chưa chấm
    await prisma.examAttempt.update({
      where: { id: late.attempt!.id },
      data: { status: 'SUBMITTED' },
    });
    const pendingRes = await summary().expect(409);
    expect((pendingRes.body as { message: string }).message).toContain(
      'chưa chấm',
    );
    await prisma.examAttempt.update({
      where: { id: late.attempt!.id },
      data: { status: 'GRADED' },
    });

    fake.text.EXAM_SUMMARY = '- Lớp yếu phần GET.';
    const res = await summary().expect(200);
    expect(res.body).toMatchObject({
      stats: {
        candidates: 3,
        graded: 2,
        average: 6.5,
        median: 6.5,
        min: 4,
        max: 9,
        distribution: [
          { range: '0–2', count: 0 },
          { range: '2–4', count: 0 },
          { range: '4–6', count: 1 },
          { range: '6–8', count: 0 },
          { range: '8–10', count: 1 },
        ],
        hardest: [{ content: qA.content, wrongRate: 0.5, answered: 2 }],
        topics: [{ name: 'HTTP', accuracy: 0.5, answered: 2 }],
      },
      summary: { source: 'AI', content: '- Lớp yếu phần GET.' },
    });
    // AI chỉ nhận số liệu tổng hợp, không có tên hay email thí sinh
    const prompt = fake.last.EXAM_SUMMARY?.prompt ?? '';
    expect(prompt).toContain('"average": 6.5');
    expect(prompt).not.toContain('@e2e.local');

    // Gọi lại dùng bản đã lưu
    const calls = fake.count('EXAM_SUMMARY');
    await summary().expect(200);
    expect(fake.count('EXAM_SUMMARY')).toBe(calls);

    // AI lỗi (bản lưu bị xóa): vẫn có số liệu và nhận xét soạn sẵn
    await prisma.aiReport.deleteMany({ where: { subjectId: exam.id } });
    fake.failing = true;
    const fb = (await summary().expect(200)).body as {
      stats: { graded: number };
      summary: { source: string; content: string };
    };
    expect(fb.stats.graded).toBe(2);
    expect(fb.summary.source).toBe('FALLBACK');
    expect(fb.summary.content).toContain('điểm trung bình 6.5');
  });
});
