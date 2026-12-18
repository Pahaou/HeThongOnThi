import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AI_CLIENT } from '../src/ai/ai-client';
import { AppModule } from '../src/app.module';
import { Role } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { FakeAi } from './fake-ai';

const PASSWORD = 'Password@123';
const ADVICE = '**Lời khuyên của AI**\n\nXin chào';

describe('Chat trả lời nhanh từ số liệu (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const fake = new FakeAi();
  const emails: string[] = [];
  let instructor: { id: string; token: string };
  let student: { id: string; token: string };
  let slug: string;
  let otherSlug: string;
  let lessons: { id: string; title: string }[];

  const http = () => request(app.getHttpServer());
  const as = (u: { token: string }) => ({ Authorization: `Bearer ${u.token}` });
  const chat = (message: string, body: object = {}, u = student) =>
    http()
      .post('/api/ai/chat')
      .set(as(u))
      .send({ message, ...body });
  const usage = (userId = student.id) =>
    prisma.aiUsage.findMany({ where: { userId, feature: 'CHAT' } });

  async function createUser(role: Role) {
    const email = `quick-${randomUUID()}@e2e.local`;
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

  /** Khóa có chủ đề HTML và CSS, hai bài học, học viên đã ghi danh */
  const createCourse = (title: string) =>
    prisma.course.create({
      data: {
        slug: `quick-${randomUUID()}`,
        title,
        instructorId: instructor.id,
        published: true,
        topics: { create: [{ name: 'HTML' }, { name: 'CSS' }] },
        chapters: {
          create: {
            title: 'C',
            position: 0,
            lessons: {
              create: [0, 1].map((position) => ({
                type: 'READING' as const,
                title: `${title} bài ${position + 1}`,
                content: 'nội dung',
                position,
              })),
            },
          },
        },
        enrollments: { create: { userId: student.id } },
      },
      include: {
        topics: true,
        enrollments: true,
        chapters: {
          include: { lessons: { orderBy: { position: 'asc' } } },
        },
      },
    });

  /** Một lượt ôn đã nộp: câu `content` của chủ đề, đúng `right` trên `total` lần */
  async function practise(
    courseId: string,
    topicId: string,
    content: string,
    right: number,
    total: number,
  ) {
    const q = await prisma.question.create({
      data: {
        courseId,
        topicId,
        createdById: instructor.id,
        type: 'SINGLE',
        difficulty: 'EASY',
        content,
        options: {
          create: [
            { content: 'đúng', isCorrect: true, position: 0 },
            { content: 'sai', isCorrect: false, position: 1 },
          ],
        },
      },
    });
    for (let i = 0; i < total; i++) {
      // Lần đúng trước, lần sai sau: câu vẫn chưa khắc phục
      const at = new Date(Date.now() - (total - i) * 60_000);
      await prisma.practiceAttempt.create({
        data: {
          userId: student.id,
          courseId,
          mode: 'TOPIC',
          title: 'Ôn',
          totalCount: 1,
          startedAt: at,
          submittedAt: at,
          answers: {
            create: {
              questionId: q.id,
              position: 0,
              optionOrder: [],
              isCorrect: i < right,
              answeredAt: at,
            },
          },
        },
      });
    }
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(AI_CLIENT)
      .useValue(fake)
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.listen(0);
    prisma = app.get(PrismaService);
    instructor = await createUser(Role.INSTRUCTOR);
    student = await createUser(Role.STUDENT);

    const web = await createCourse('Web');
    slug = web.slug;
    lessons = web.chapters[0].lessons;
    const topic = (c: typeof web, name: string) =>
      c.topics.find((t) => t.name === name)!.id;
    await practise(web.id, topic(web, 'HTML'), 'Thẻ nào tạo liên kết?', 1, 5);
    await practise(web.id, topic(web, 'CSS'), 'Màu chữ?', 5, 5);
    await prisma.lessonProgress.create({
      data: {
        enrollmentId: web.enrollments[0].id,
        lessonId: lessons[0].id,
        completedAt: new Date(),
      },
    });
    const other = await createCourse('Khác');
    otherSlug = other.slug;
    await practise(other.id, topic(other, 'CSS'), 'Câu khóa khác', 0, 6);
  });

  afterAll(async () => {
    await prisma.practiceAttempt.deleteMany({ where: { userId: student.id } });
    await prisma.course.deleteMany({ where: { instructorId: instructor.id } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  beforeEach(async () => {
    fake.failing = false;
    fake.available = true;
    fake.itemDelayMs = 0;
    await prisma.aiUsage.deleteMany({ where: { userId: student.id } });
  });

  it('chủ đề yếu: đúng số liệu thống kê, có lời khuyên AI ở dưới', async () => {
    const { text } = await chat('Chủ đề nào em yếu?').expect(200);
    expect(text).toContain('- HTML: đúng 1/5 câu gần nhất (20%), mức yếu');
    expect(text).not.toContain('CSS: đúng 5/5');
    expect(text).toContain(`/courses/${otherSlug}/stats`);
    expect(text.endsWith(ADVICE)).toBe(true);
    // AI nhận số liệu để khuyên, không phải câu hỏi trần
    expect(fake.lastChat?.messages.at(-1)?.content).toContain(
      '<so_lieu_hoc_tap>',
    );
  });

  it('câu hay sai: câu sai nhiều lần nhất xếp trước, kèm link sổ câu sai', async () => {
    const { text } = await chat('Câu em hay sai').expect(200);
    expect(text).toContain('1. Câu khóa khác (CSS, sai 6 lần)');
    expect(text).toContain('2. Thẻ nào tạo liên kết? (HTML, sai 4 lần)');
    expect(text).not.toContain('Màu chữ?');
    expect(text).toContain(`/courses/${slug}/wrong) (1 câu)`);
  });

  it('kế hoạch tuần này: câu sai, chủ đề yếu và bài chưa học của khóa đang mở', async () => {
    const { text } = await chat('Kế hoạch ôn tuần này', {
      context: { lessonId: lessons[0].id },
    }).expect(200);
    expect(text).toContain(
      `Làm lại 1 câu trong [sổ câu sai](/courses/${slug}/wrong)`,
    );
    expect(text).toContain('HTML (đang đúng 20%)');
    expect(text).toContain(`[Web bài 2](/learn/${slug}/${lessons[1].id})`);
    expect(text).not.toContain('Web bài 1');
    expect(text).not.toContain(otherSlug);
  });

  it('đã học được bao nhiêu: số bài và số câu', async () => {
    const { text } = await chat('Em đã học được bao nhiêu?').expect(200);
    expect(text).toContain('**1/4 bài** trong 2 khóa');
    expect(text).toContain('**16 câu** ôn tập (đúng 38%)');
    expect(text).toContain(`[Web](/courses/${slug}): 1/2 bài (50%)`);
  });

  it('số liệu tới trong 0,5 giây dù AI chậm; hội thoại lưu đủ cả hai phần', async () => {
    fake.itemDelayMs = 1500;
    const start = Date.now();
    const res = await fetch(`${await app.getUrl()}/api/ai/chat`, {
      method: 'POST',
      headers: { ...as(student), 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Chủ đề nào em yếu?' }),
    });
    const reader = res.body!.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    expect(Date.now() - start).toBeLessThan(500);
    expect(first).toContain('- HTML: đúng 1/5');
    expect(first).not.toContain('Lời khuyên của AI');
    while (!(await reader.read()).done);

    const conv = await http()
      .get(`/api/ai/chats/${res.headers.get('x-conversation-id')}`)
      .set(as(student))
      .expect(200);
    const { messages } = conv.body as { messages: { content: string }[] };
    expect(messages).toHaveLength(2);
    expect(messages[1].content.startsWith(first)).toBe(true);
    expect(messages[1].content.endsWith(ADVICE)).toBe(true);
  });

  it('AI tắt, lỗi hoặc hết lượt: vẫn trả số liệu, không trừ lượt', async () => {
    const calls = fake.count('CHAT');
    fake.available = false;
    const off = await chat('Câu em hay sai').expect(200);
    expect(off.text).toContain('Thẻ nào tạo liên kết?');
    expect(off.text).not.toContain('Lời khuyên của AI');
    expect(fake.count('CHAT')).toBe(calls);
    expect(await usage()).toHaveLength(0);

    fake.available = true;
    fake.failing = true;
    const failed = await chat('Câu em hay sai').expect(200);
    expect(failed.text).toBe(off.text);
    expect((await usage()).map((u) => u.status)).toEqual(['FAILED']);

    fake.failing = false;
    await prisma.aiUsage.createMany({
      data: Array.from({ length: 50 }, () => ({
        userId: student.id,
        feature: 'CHAT' as const,
        status: 'SUCCESS' as const,
      })),
    });
    expect((await chat('Câu em hay sai').expect(200)).text).toBe(off.text);
    await chat('Thẻ a là gì?').expect(429);
  });

  it('câu không khớp, hoặc người hỏi là giảng viên: đi luồng AI cũ', async () => {
    const q = 'Thẻ a là gì?';
    expect((await chat(q).expect(200)).text).toBe('Xin chào');
    expect(fake.lastChat?.messages.at(-1)?.content).toBe(q);
    expect(await usage()).toHaveLength(1);

    const gv = await chat('Chủ đề nào em yếu?', {}, instructor).expect(200);
    expect(gv.text).toBe('Xin chào');
  });

  it('học viên mới: hướng dẫn bắt đầu, không lỗi', async () => {
    const fresh = await createUser(Role.STUDENT);
    fake.available = false;
    for (const [ask, reply] of [
      ['Chủ đề nào em yếu?', 'chưa làm câu ôn tập nào'],
      ['Câu em hay sai', 'đang trống'],
      ['Kế hoạch ôn tuần này', 'chưa ghi danh khóa nào'],
      ['Em đã học được bao nhiêu?', 'chưa ghi danh khóa nào'],
    ])
      expect((await chat(ask, {}, fresh).expect(200)).text).toContain(reply);
  });
});
