import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import {
  Difficulty,
  LessonType,
  QuestionType,
  Role,
} from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';

const PASSWORD = 'Password@123';

interface Attempt {
  id: string;
  mode: string;
  submittedAt: string | null;
  correctCount: number | null;
  totalCount: number;
  questions: {
    questionId: string;
    options: { id: string; content: string }[];
    correctOptionIds?: string[];
    explanation?: string;
    isCorrect?: boolean;
  }[];
}

describe('Kiểm tra chương (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const emails: string[] = [];
  let instructor: { id: string; token: string };

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const ids = (a: Attempt) => a.questions.map((q) => q.questionId);

  async function createUser(role: Role) {
    const email = `chapter-${randomUUID()}@e2e.local`;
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

  /** Khóa 1 chương 2 bài, câu hỏi chia đều hai bài; học viên mới đã ghi danh. */
  async function setup(questionCount: number) {
    const slug = `chapter-${randomUUID()}`;
    const course = await prisma.course.create({
      data: {
        slug,
        title: slug,
        instructorId: instructor.id,
        published: true,
        topics: { create: { name: 'T' } },
        chapters: {
          create: {
            title: 'C1',
            position: 0,
            lessons: {
              create: [0, 1].map((position) => ({
                type: LessonType.READING,
                title: `L${position}`,
                position,
              })),
            },
          },
        },
      },
      include: { topics: true, chapters: { include: { lessons: true } } },
    });
    const chapter = course.chapters[0];
    const lessons = chapter.lessons.map((l) => l.id);
    // 10 câu đầu là câu cố định của chương, còn lại chỉ nằm trong ngân hàng
    for (let i = 0; i < questionCount; i++) {
      await prisma.question.create({
        data: {
          courseId: course.id,
          topicId: course.topics[0].id,
          lessonId: lessons[i % 2],
          createdById: instructor.id,
          type: QuestionType.SINGLE,
          difficulty: Difficulty.EASY,
          content: `Câu ${i}`,
          explanation: 'Vì thế',
          fixedIn:
            i < 10
              ? { create: { chapterId: chapter.id, position: i } }
              : undefined,
          options: {
            create: [
              { content: 'đúng', isCorrect: true, position: 0 },
              { content: 'sai', isCorrect: false, position: 1 },
            ],
          },
        },
      });
    }
    const { token } = await createUser(Role.STUDENT);
    await http()
      .post(`/api/courses/${course.id}/enroll`)
      .set(as(token))
      .expect(201);

    const learn = (lessonId: string) =>
      http()
        .put(`/api/lessons/${lessonId}/progress`)
        .set(as(token))
        .send({ completed: true })
        .expect(200);
    const start = () =>
      http().post(`/api/chapters/${chapter.id}/check`).set(as(token));
    const final = () =>
      http().post(`/api/courses/${course.id}/final-test`).set(as(token));
    const answer = (a: Attempt, index: number, content: string) => {
      const q = a.questions[index];
      return http()
        .put(`/api/practice/${a.id}/answers/${q.questionId}`)
        .set(as(token))
        .send({
          selectedOptionIds: [q.options.find((o) => o.content === content)!.id],
        })
        .expect(200);
    };
    const submit = (a: Attempt) =>
      http().post(`/api/practice/${a.id}/submit`).set(as(token));
    /** Trả lời cả bài (wrong câu đầu sai) rồi nộp. */
    const finish = async (a: Attempt, wrong: number) => {
      for (let i = 0; i < a.questions.length; i++)
        await answer(a, i, i < wrong ? 'sai' : 'đúng');
      return (await submit(a).expect(200)).body as Attempt;
    };
    const completedChapters = async () =>
      (
        (await http().get(`/api/courses/${slug}`).set(as(token)).expect(200))
          .body as { enrollment: { completedChapterIds: string[] } }
      ).enrollment.completedChapterIds;
    return {
      token,
      courseId: course.id,
      slug,
      final,
      chapterId: chapter.id,
      lessons,
      learn,
      start,
      answer,
      submit,
      finish,
      completedChapters,
    };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    instructor = await createUser(Role.INSTRUCTOR);
  });

  afterAll(async () => {
    await prisma.practiceAttempt.deleteMany({
      where: { course: { instructorId: instructor.id } },
    });
    await prisma.course.deleteMany({ where: { instructorId: instructor.id } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it('chưa hoàn thành mọi bài thì bị từ chối; người chưa ghi danh cũng vậy', async () => {
    const c = await setup(10);
    await c.start().expect(409);
    await c.learn(c.lessons[0]);
    await c.start().expect(409);
    await c.learn(c.lessons[1]);
    await c.start().expect(201);

    const outsider = await createUser(Role.STUDENT);
    await http()
      .post(`/api/chapters/${c.chapterId}/check`)
      .set(as(outsider.token))
      .expect(403);
  });

  it('chương dưới 10 câu thì chưa mở kiểm tra', async () => {
    const c = await setup(9);
    for (const l of c.lessons) await c.learn(l);
    await c.start().expect(400);
    const lesson = await http()
      .get(`/api/lessons/${c.lessons[0]}`)
      .set(as(c.token))
      .expect(200);
    expect(lesson.body).toMatchObject({ chapterCheckReady: false });
  });

  it('đáp án chỉ lộ khi nộp; sai 1 câu thì chương không hoàn thành', async () => {
    const c = await setup(10);
    for (const l of c.lessons) await c.learn(l);
    const a = (await c.start().expect(201)).body as Attempt;
    expect(a).toMatchObject({ mode: 'CHAPTER_CHECK', totalCount: 10 });

    // Trả lời từng câu: không cho biết đúng sai, kể cả khi mở lại bài
    expect((await c.answer(a, 0, 'sai')).body).toEqual({ saved: true });
    const opened = (
      await http().get(`/api/practice/${a.id}`).set(as(c.token)).expect(200)
    ).body as Attempt;
    expect(opened.correctCount).toBeNull();
    for (const q of opened.questions) {
      expect(q).not.toHaveProperty('correctOptionIds');
      expect(q).not.toHaveProperty('explanation');
      expect(q).not.toHaveProperty('isCorrect');
    }

    const result = await c.finish(a, 1);
    expect(result.correctCount).toBe(9);
    // Chưa đạt: biết câu nào sai, chưa biết đáp án đúng, cũng không hỏi AI hay xem sổ câu sai được
    expect(result.questions[0].isCorrect).toBe(false);
    for (const q of result.questions) {
      expect(q).not.toHaveProperty('correctOptionIds');
      expect(q).not.toHaveProperty('explanation');
    }
    await http()
      .post(`/api/ai/questions/${result.questions[0].questionId}/explain`)
      .set(as(c.token))
      .expect(403);
    const wrong = await http()
      .get(`/api/courses/${c.courseId}/wrong-questions`)
      .set(as(c.token))
      .expect(200);
    expect((wrong.body as { items: unknown[] }).items).toEqual([]);
    expect(await c.completedChapters()).toEqual([]);
  });

  it('đúng cả 10 câu thì hoàn thành; làm lại mà sai không mất mốc cũ', async () => {
    const c = await setup(10);
    for (const l of c.lessons) await c.learn(l);
    const a = (await c.start().expect(201)).body as Attempt;
    expect((await c.finish(a, 0)).correctCount).toBe(10);
    expect(await c.completedChapters()).toEqual([c.chapterId]);
    const first = await prisma.chapterProgress.findFirstOrThrow({
      where: { chapterId: c.chapterId },
    });

    const again = (await c.start().expect(201)).body as Attempt;
    await c.finish(again, 1);
    expect(
      await prisma.chapterProgress.findFirstOrThrow({
        where: { chapterId: c.chapterId },
      }),
    ).toEqual(first);
  });

  it('làm lại vẫn đúng 10 câu cố định, chỉ đổi vị trí; bài đang dở thì trả lại đúng bài đó', async () => {
    const c = await setup(20);
    for (const l of c.lessons) await c.learn(l);
    // Hai request cùng lúc vẫn chỉ mở một bài
    const [x, y] = await Promise.all([c.start(), c.start()]);
    expect([x.status, y.status]).toEqual([201, 201]);
    const a = x.body as Attempt;
    expect((y.body as Attempt).id).toBe(a.id);
    expect(((await c.start().expect(201)).body as Attempt).id).toBe(a.id);

    const orders = new Set([ids(a).join()]);
    let last = a;
    for (let i = 0; i < 3; i++) {
      await c.finish(last, 1);
      last = (await c.start().expect(201)).body as Attempt;
      expect([...ids(last)].sort()).toEqual([...ids(a)].sort());
      orders.add(ids(last).join());
    }
    expect(orders.size).toBeGreaterThan(1);
  });

  it('đang làm kiểm tra thì câu đó không lộ đáp án qua ôn tập', async () => {
    const c = await setup(10);
    for (const l of c.lessons) await c.learn(l);
    const topic = (
      await http()
        .post('/api/practice/topic')
        .set(as(c.token))
        .send({ courseId: c.courseId, count: 10 })
        .expect(201)
    ).body as Attempt;
    await c.answer(topic, 0, 'đúng');
    const seen = topic.questions[0].questionId;
    const check = (await c.start().expect(201)).body as Attempt;
    const q = topic.questions[1];
    await http()
      .put(`/api/practice/${topic.id}/answers/${q.questionId}`)
      .set(as(c.token))
      .send({ selectedOptionIds: [q.options[0].id] })
      .expect(409);
    const reopened = (
      await http().get(`/api/practice/${topic.id}`).set(as(c.token)).expect(200)
    ).body as Attempt;
    expect(
      reopened.questions.find((x) => x.questionId === seen),
    ).not.toHaveProperty('correctOptionIds');
    await http()
      .post(`/api/ai/questions/${seen}/explain`)
      .set(as(c.token))
      .expect(403);
    await c.finish(check, 0);
    await c.answer(topic, 1, 'đúng');
  });

  it('test cuối khóa: mở khi xong mọi chương, gom đủ câu, nộp là hoàn thành, giữ điểm cao nhất', async () => {
    const c = await setup(12);
    // Thêm 6 chương đã hoàn thành: 7 chương x 10 câu = 70 câu
    const enrollment = await prisma.enrollment.findFirstOrThrow({
      where: { courseId: c.courseId },
    });
    const sample = await prisma.question.findFirstOrThrow({
      where: { courseId: c.courseId },
    });
    for (let i = 1; i < 7; i++) {
      const chapter = await prisma.chapter.create({
        data: { courseId: c.courseId, title: `C${i + 1}`, position: i },
      });
      for (let position = 0; position < 10; position++) {
        await prisma.question.create({
          data: {
            courseId: c.courseId,
            topicId: sample.topicId,
            createdById: instructor.id,
            type: QuestionType.SINGLE,
            difficulty: Difficulty.EASY,
            content: `Chương ${i} câu ${position}`,
            fixedIn: { create: { chapterId: chapter.id, position } },
            options: {
              create: [
                { content: 'đúng', isCorrect: true, position: 0 },
                { content: 'sai', isCorrect: false, position: 1 },
              ],
            },
          },
        });
      }
      await prisma.chapterProgress.create({
        data: { enrollmentId: enrollment.id, chapterId: chapter.id },
      });
    }
    await c.final().expect(409);
    for (const l of c.lessons) await c.learn(l);
    await c.finish((await c.start().expect(201)).body as Attempt, 0);

    const [x, y] = await Promise.all([c.final(), c.final()]);
    expect([x.status, y.status]).toEqual([201, 201]);
    const a = x.body as Attempt;
    expect((y.body as Attempt).id).toBe(a.id);
    expect(a).toMatchObject({ mode: 'FINAL_TEST', totalCount: 70 });
    expect(new Set(ids(a)).size).toBe(70);
    expect(JSON.stringify(a)).not.toMatch(/isCorrect|correctOptionIds/);

    const state = async () =>
      (
        (
          await http()
            .get(`/api/courses/${c.slug}`)
            .set(as(c.token))
            .expect(200)
        ).body as {
          enrollment: {
            completedAt: string | null;
            finalTest: { unlocked: boolean; bestScore: number | null };
          };
        }
      ).enrollment;
    expect(await state()).toMatchObject({
      completedAt: null,
      finalTest: { unlocked: true, questionCount: 70, bestScore: null },
    });
    expect((await c.finish(a, 7)).correctCount).toBe(63);
    const first = await state();
    expect(first).toMatchObject({
      completedAt: expect.any(String) as string,
      finalTest: { bestScore: 9 },
    });
    // Làm lại điểm thấp hơn: giữ điểm cao nhất và mốc hoàn thành
    const again = (await c.final().expect(201)).body as Attempt;
    await c.submit(again).expect(200);
    expect(await state()).toEqual(first);
    expect(
      await prisma.notification.findMany({
        where: { userId: enrollment.userId },
        orderBy: { createdAt: 'asc' },
        select: { type: true, body: true },
      }),
    ).toMatchObject([
      { type: 'PROGRESS', body: expect.stringContaining('10/10') as string },
      { type: 'PROGRESS', body: expect.stringContaining('63/70') as string },
      { type: 'EXAM_RESULT', body: 'Bạn được 0/70 câu.' },
    ]);
  }, 30_000);

  it('chương có thêm bài trong lúc làm: phải học xong mới nộp được', async () => {
    const c = await setup(10);
    for (const l of c.lessons) await c.learn(l);
    const a = (await c.start().expect(201)).body as Attempt;
    const added = await prisma.lesson.create({
      data: {
        chapterId: c.chapterId,
        type: LessonType.READING,
        title: 'L2',
        position: 2,
      },
    });
    await c.submit(a).expect(409);
    await c.learn(added.id);
    expect((await c.finish(a, 0)).correctCount).toBe(10);
    expect(await c.completedChapters()).toEqual([c.chapterId]);
  });
});
