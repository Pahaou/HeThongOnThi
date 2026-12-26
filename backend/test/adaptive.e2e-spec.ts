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
import { calibrateQuestions } from '../src/practice/calibration';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { FakeAi } from './fake-ai';

const PASSWORD = 'Password@123';
const LABELS = [Difficulty.EASY, Difficulty.MEDIUM, Difficulty.HARD];

interface User {
  id: string;
  token: string;
}
interface Pending {
  attemptId?: string;
  index: number;
  question: {
    questionId: string;
    options: { id: string }[];
    [key: string]: unknown;
  };
}
interface Result {
  attemptId: string;
  answered: number;
  predicted: number;
  low: number;
  high: number;
  weakTopics: { topicId: string; name: string; pointsLost: number }[];
}
type Step = { done: false } & Pending;
type Done = { done: true; result: Result };

describe('Kiểm tra thích ứng (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const emails: string[] = [];
  let instructor: User;
  let student: User;
  let outsider: User;
  let courseId: string;
  let smallCourseId: string;
  const personalIds = new Set<string>();
  /** Đáp án đúng theo id câu hỏi */
  const correctOf = new Map<string, string>();

  const http = () => request(app.getHttpServer());
  const as = (u: User) => ({ Authorization: `Bearer ${u.token}` });

  async function createUser(role: Role): Promise<User> {
    const email = `adaptive-${randomUUID()}@e2e.local`;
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

  async function addQuestions(
    course: string,
    topicIds: string[],
    n: number,
    personalOwner?: string,
  ) {
    for (let i = 0; i < n; i++) {
      const q = await prisma.question.create({
        data: {
          courseId: course,
          topicId: topicIds[i % topicIds.length],
          createdById: instructor.id,
          type: QuestionType.SINGLE,
          difficulty: LABELS[i % 3],
          content: `Câu ${i}`,
          ownerId: personalOwner,
          status: personalOwner
            ? QuestionStatus.PERSONAL
            : QuestionStatus.ACTIVE,
          options: {
            create: ['A', 'B', 'C'].map((content, position) => ({
              content,
              position,
              isCorrect: position === 0,
            })),
          },
        },
        include: { options: true },
      });
      correctOf.set(q.id, q.options.find((o) => o.isCorrect)!.id);
      if (personalOwner) personalIds.add(q.id);
    }
  }

  async function newCourse(title: string) {
    const course = await prisma.course.create({
      data: {
        slug: `adaptive-${randomUUID()}`,
        title,
        instructorId: instructor.id,
        published: true,
        topics: { create: [{ name: 'Đại cương' }, { name: 'Hữu cơ' }] },
      },
      include: { topics: true },
    });
    await prisma.enrollment.create({
      data: { userId: student.id, courseId: course.id },
    });
    return { id: course.id, topicIds: course.topics.map((t) => t.id) };
  }

  const start = (course: string, u = student) =>
    http().post(`/api/courses/${course}/adaptive`).set(as(u));
  const answer = (attemptId: string, questionId: string, optionId: string) =>
    http()
      .post(`/api/practice/${attemptId}/adaptive/answer`)
      .set(as(student))
      .send({ questionId, selectedOptionIds: [optionId] });
  const wrongOf = (q: Pending['question']) =>
    q.options.find((o) => o.id !== correctOf.get(q.questionId))!.id;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AI_CLIENT)
      .useValue(new FakeAi())
      .compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    instructor = await createUser(Role.INSTRUCTOR);
    student = await createUser(Role.STUDENT);
    outsider = await createUser(Role.STUDENT);

    const main = await newCourse('Hóa');
    courseId = main.id;
    await addQuestions(courseId, main.topicIds, 30);
    await addQuestions(courseId, main.topicIds, 6, student.id);
    const small = await newCourse('Ít câu');
    smallCourseId = small.id;
    await addQuestions(smallCourseId, small.topicIds, 19);
  });

  afterAll(async () => {
    await prisma.practiceAttempt.deleteMany({
      where: { course: { instructorId: instructor.id } },
    });
    await prisma.exam.deleteMany({
      where: { course: { instructorId: instructor.id } },
    });
    await prisma.course.deleteMany({ where: { instructorId: instructor.id } });
    await prisma.user.deleteMany({
      where: {
        OR: [
          { email: { in: emails } },
          { email: { endsWith: '@calib.e2e.local' } },
        ],
      },
    });
    await app.close();
  });

  it('chưa ghi danh thì 403; ngân hàng dưới 20 câu thì 400', async () => {
    await start(courseId, outsider).expect(403);
    await http()
      .get(`/api/courses/${courseId}/adaptive/latest`)
      .set(as(outsider))
      .expect(403);
    const res = await start(smallCourseId).expect(400);
    expect((res.body as { message: string }).message).toContain('20');
  });

  it('đang thi chính thức thì 423', async () => {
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
    });
    const res = await start(courseId).expect(423);
    expect((res.body as { code: string }).code).toBe('EXAM_IN_PROGRESS');
    await prisma.exam.delete({ where: { id: exam.id } });
  });

  it('làm đủ 15–20 câu, không lộ đáp án trước khi xong, chặn trả lời sai luồng', async () => {
    const first = (await start(courseId).expect(201)).body as Pending;
    const attemptId = first.attemptId!;
    expect(first.index).toBe(1);
    expect(JSON.stringify(first)).not.toContain('isCorrect');

    // Bài dở: gọi bắt đầu lại thì trả đúng câu đang chờ
    const again = (await start(courseId).expect(201)).body as Pending;
    expect(again.attemptId).toBe(attemptId);
    expect(again.question.questionId).toBe(first.question.questionId);

    // Route chung của ôn tập không dùng được cho bài này
    await http()
      .put(`/api/practice/${attemptId}/answers/${first.question.questionId}`)
      .set(as(student))
      .send({ selectedOptionIds: [wrongOf(first.question)] })
      .expect(409);
    await http()
      .post(`/api/practice/${attemptId}/submit`)
      .set(as(student))
      .expect(409);

    let current = first;
    const seen: string[] = [];
    let done: Done | undefined;
    for (let i = 0; i < 25 && !done; i++) {
      const q = current.question;
      seen.push(q.questionId);
      // Đúng câu chẵn, sai câu lẻ
      const pick = i % 2 === 0 ? correctOf.get(q.questionId)! : wrongOf(q);
      const res = await answer(attemptId, q.questionId, pick).expect(200);
      const body = res.body as Step | Done;
      if (i === 0) {
        // Trả lời lặp câu vừa xong và câu chưa được hỏi đều 409
        await answer(attemptId, q.questionId, pick).expect(409);
        const other = [...correctOf.keys()].find(
          (id) => !personalIds.has(id) && !seen.includes(id),
        )!;
        await answer(attemptId, other, correctOf.get(other)!).expect(409);
      }
      if (body.done) {
        done = body;
      } else {
        expect(JSON.stringify(body)).not.toContain('isCorrect');
        expect(body.index).toBe(i + 2);
        // Đang làm: xem bài qua route chung cũng không lộ đúng sai
        const view = await http()
          .get(`/api/practice/${attemptId}`)
          .set(as(student))
          .expect(200);
        expect(JSON.stringify(view.body)).not.toContain('isCorrect');
        current = body;
      }
    }

    expect(done).toBeDefined();
    const result = done!.result;
    expect(result.answered).toBeGreaterThanOrEqual(15);
    expect(result.answered).toBeLessThanOrEqual(20);
    expect(new Set(seen).size).toBe(seen.length);
    expect(seen.some((id) => personalIds.has(id))).toBe(false);
    expect(result.low).toBeLessThanOrEqual(result.predicted);
    expect(result.predicted).toBeLessThanOrEqual(result.high);
    expect(result.predicted).toBeGreaterThanOrEqual(0);
    expect(result.high).toBeLessThanOrEqual(10);
    expect(result.weakTopics.length).toBeGreaterThan(0);
    expect(result.weakTopics[0].name).toBeTruthy();

    // Xong bài: trả lời thêm bị 409, xem lại thì có đáp án
    await answer(attemptId, seen[0], correctOf.get(seen[0])!).expect(409);
    const view = await http()
      .get(`/api/practice/${attemptId}`)
      .set(as(student))
      .expect(200);
    const attempt = view.body as {
      mode: string;
      score: number;
      questions: { isCorrect?: boolean }[];
    };
    expect(attempt.mode).toBe(PracticeMode.ADAPTIVE);
    expect(attempt.score).toBe(result.predicted);
    expect(attempt.questions.every((q) => q.isCorrect !== undefined)).toBe(
      true,
    );

    const latest = await http()
      .get(`/api/courses/${courseId}/adaptive/latest`)
      .set(as(student))
      .expect(200);
    const body = latest.body as {
      latest: { attemptId: string; predicted: number };
      bestScore: number;
      nextAllowedAt: string | null;
      inProgressId: string | null;
    };
    expect(body.latest.attemptId).toBe(attemptId);
    expect(body.bestScore).toBe(result.predicted);
    expect(body.inProgressId).toBeNull();
    expect(body.nextAllowedAt).not.toBeNull();
  });

  it('bài thứ hai trong 24 giờ ở cùng khóa bị 429; khóa khác vẫn làm được', async () => {
    const res = await start(courseId).expect(429);
    expect((res.body as { retryAt: string }).retryAt).toBeTruthy();

    const other = await newCourse('Khóa khác');
    await addQuestions(other.id, other.topicIds, 20);
    await start(other.id).expect(201);

    // Hết thời gian chờ thì làm lại được
    await prisma.practiceAttempt.updateMany({
      where: { userId: student.id, courseId, mode: PracticeMode.ADAPTIVE },
      data: { startedAt: new Date(Date.now() - 25 * 3_600_000) },
    });
    await start(courseId).expect(201);
  });

  it('hiệu chỉnh chỉ tính lần trả lời đầu tiên và chỉ câu từ 30 lượt', async () => {
    const calib = await newCourse('Hiệu chỉnh');
    await addQuestions(calib.id, calib.topicIds, 2);
    const [enough, notEnough] = await prisma.question.findMany({
      where: { courseId: calib.id },
      // EASY trước MEDIUM (thứ tự enum)
      orderBy: { difficulty: 'asc' },
      select: { id: true },
    });
    const users = await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        prisma.user.create({
          data: {
            email: `u${i}-${randomUUID()}@calib.e2e.local`,
            fullName: 'Ảo',
            role: Role.STUDENT,
            passwordHash: 'x',
          },
        }),
      ),
    );
    const t0 = Date.now() - 3_600_000;
    const answerAt = async (
      userId: string,
      questionId: string,
      isCorrect: boolean,
      at: number,
    ) =>
      prisma.practiceAttempt.create({
        data: {
          userId,
          courseId: calib.id,
          mode: PracticeMode.TOPIC,
          title: 'Ôn',
          totalCount: 1,
          answers: {
            create: {
              questionId,
              position: 0,
              optionOrder: [],
              isCorrect,
              answeredAt: new Date(at),
            },
          },
        },
      });
    // Câu 1: 30 người làm lần đầu (đều sai), có thêm lần ôn lại đúng sau đó
    // Câu 2: 29 người làm lần đầu + 10 lần ôn lại: vẫn chưa đủ 30
    for (const [i, u] of users.entries()) {
      await answerAt(u.id, enough.id, false, t0 + i);
      if (i < 10) await answerAt(u.id, enough.id, true, t0 + 100_000 + i);
      if (i < 29) await answerAt(u.id, notEnough.id, i % 2 === 0, t0 + i);
      if (i < 10) await answerAt(u.id, notEnough.id, true, t0 + 200_000 + i);
    }

    const updated = await calibrateQuestions(prisma, calib.id);
    expect(updated).toBe(1);
    const rows = await prisma.questionCalibration.findMany({
      where: { questionId: { in: [enough.id, notEnough.id] } },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].questionId).toBe(enough.id);
    expect(rows[0].responses).toBe(30);
    // Lần đầu ai cũng sai nên câu khó hơn nhãn (EASY = -1); các lần ôn lại đúng không được tính
    expect(rows[0].difficultyB).toBeGreaterThan(-1);
  });

  it('đang làm bài thích ứng: giải thích, thống kê và sổ câu sai không lộ đúng sai câu vừa trả lời', async () => {
    const c = await newCourse('Giải thích');
    await addQuestions(c.id, c.topicIds, 20);
    const first = (await start(c.id).expect(201)).body as Pending;
    const attemptId = first.attemptId!;
    const q1 = first.question.questionId;
    let step = (
      await answer(attemptId, q1, wrongOf(first.question)).expect(200)
    ).body as Step | Done;

    const explain = () =>
      http().post(`/api/ai/questions/${q1}/explain`).set(as(student));
    const stats = async () =>
      (
        await http()
          .get(`/api/courses/${c.id}/stats`)
          .set(as(student))
          .expect(200)
      ).body as { total: { answered: number } };
    const wrong = async () =>
      JSON.stringify(
        (
          await http()
            .get(`/api/courses/${c.id}/wrong-questions`)
            .set(as(student))
            .expect(200)
        ).body,
      );
    await explain().expect(403);
    expect((await stats()).total.answered).toBe(0);
    expect(await wrong()).not.toContain(q1);

    while (!step.done) {
      const q = step.question;
      step = (await answer(attemptId, q.questionId, wrongOf(q)).expect(200))
        .body as Step | Done;
    }
    await explain().expect(200);
    expect((await stats()).total.answered).toBe(step.result.answered);
    expect(await wrong()).toContain(q1);
  });

  it('bắt đầu cùng lúc nhiều lần: chỉ một bài, mọi request nhận cùng câu đang chờ', async () => {
    const c = await newCourse('Song song');
    await addQuestions(c.id, c.topicIds, 20);
    const res = await Promise.all(Array.from({ length: 5 }, () => start(c.id)));
    expect(res.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    const bodies = res.map((r) => r.body as Pending);
    expect(new Set(bodies.map((b) => b.attemptId)).size).toBe(1);
    expect(new Set(bodies.map((b) => b.question.questionId)).size).toBe(1);
    expect(
      await prisma.practiceAttempt.count({
        where: { userId: student.id, courseId: c.id },
      }),
    ).toBe(1);
  });

  it('chấm xong câu nhưng chưa kịp tạo câu tiếp (lỗi giữa hai bước): bắt đầu lại vẫn làm tiếp được', async () => {
    const c = await newCourse('Kẹt');
    await addQuestions(c.id, c.topicIds, 20);
    const first = (await start(c.id).expect(201)).body as Pending;
    const attemptId = first.attemptId!;
    // Trạng thái sau khi bước chấm đã ghi mà bước tạo câu tiếp thất bại
    await prisma.practiceAnswer.update({
      where: {
        attemptId_questionId: {
          attemptId,
          questionId: first.question.questionId,
        },
      },
      data: {
        selectedOptionIds: [correctOf.get(first.question.questionId)!],
        isCorrect: true,
        answeredAt: new Date(),
      },
    });
    const resumed = (await start(c.id).expect(201)).body as Pending;
    expect(resumed.attemptId).toBe(attemptId);
    expect(resumed.index).toBe(2);
    expect(resumed.question.questionId).not.toBe(first.question.questionId);
    // Gọi lại lần nữa không tạo thêm câu
    const again = (await start(c.id).expect(201)).body as Pending;
    expect(again.question.questionId).toBe(resumed.question.questionId);
    const q = resumed.question;
    const step = (
      await answer(
        attemptId,
        q.questionId,
        correctOf.get(q.questionId)!,
      ).expect(200)
    ).body as Step;
    expect(step.index).toBe(3);
  });
});
