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
    expect(result.questions[0]).toMatchObject({
      isCorrect: false,
      explanation: 'Vì thế',
    });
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

  it('làm lại sinh bộ câu mới; bài đang dở thì trả lại đúng bài đó', async () => {
    const c = await setup(20);
    for (const l of c.lessons) await c.learn(l);
    // Hai request cùng lúc vẫn chỉ mở một bài
    const [x, y] = await Promise.all([c.start(), c.start()]);
    expect([x.status, y.status]).toEqual([201, 201]);
    const a = x.body as Attempt;
    expect((y.body as Attempt).id).toBe(a.id);
    expect(((await c.start().expect(201)).body as Attempt).id).toBe(a.id);

    await c.finish(a, 1);
    const b = (await c.start().expect(201)).body as Attempt;
    expect(b.id).not.toBe(a.id);
    expect(b.questions).toHaveLength(10);
    expect(ids(b).filter((id) => ids(a).includes(id))).toEqual([]);
  });

  it('chương không đủ câu mới thì dùng hết câu mới rồi mới lấy lại câu cũ', async () => {
    const c = await setup(12);
    for (const l of c.lessons) await c.learn(l);
    const a = (await c.start().expect(201)).body as Attempt;
    await c.finish(a, 1);
    const b = (await c.start().expect(201)).body as Attempt;
    expect(new Set(ids(b)).size).toBe(10);
    expect(ids(b).filter((id) => !ids(a).includes(id))).toHaveLength(2);
  });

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
