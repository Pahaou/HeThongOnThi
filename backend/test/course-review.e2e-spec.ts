import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { LessonType, Role } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';

interface User {
  id: string;
  token: string;
}
interface Tree {
  id: string;
  reviewStatus: string;
  rejectReason: string;
  updatedAt: string;
  revisionOfId: string | null;
  chapters: {
    id: string;
    title: string;
    lessons: {
      id: string;
      title: string;
      attachments: { id: string; fileName: string }[];
    }[];
  }[];
}
interface Row {
  id: string;
  revisions: { id: string; reviewStatus: string; updatedAt: string }[];
}

describe('Duyệt khóa học và bản sửa (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const uploads = mkdtempSync(join(tmpdir(), 'hton-review-'));
  const users: string[] = [];
  let admin: User;
  let teacher: User;
  let other: User;
  let student: User;

  const call = (
    u: User,
    method: 'get' | 'post' | 'put' | 'patch' | 'delete',
    path: string,
    body?: object,
  ) =>
    request(app.getHttpServer())
      [method](`/api${path}`)
      .set({ Authorization: `Bearer ${u.token}` })
      .send(body);

  async function createUser(role: Role): Promise<User> {
    const user = await prisma.user.create({
      data: { email: `rev-${randomUUID()}@e2e.local`, fullName: role, role },
    });
    users.push(user.id);
    const token = await app
      .get(JwtService, { strict: false })
      .signAsync(
        { sub: user.id, email: user.email, role },
        { secret: process.env.JWT_ACCESS_SECRET },
      );
    return { id: user.id, token };
  }

  /** Khóa nháp: chương A có hai mục, chương B có một mục. */
  async function createCourse(published = false) {
    const lesson = (title: string, position: number) => ({
      type: LessonType.READING,
      title,
      content: title,
      position,
    });
    const course = await prisma.course.create({
      data: {
        topics: { create: { name: 'T' } },
        slug: `review-${randomUUID()}`,
        title: 'Khóa',
        instructorId: teacher.id,
        published,
        chapters: {
          create: [
            {
              title: 'A',
              position: 0,
              lessons: { create: [lesson('A1', 0), lesson('A2', 1)] },
            },
            {
              title: 'B',
              position: 1,
              lessons: { create: [lesson('B1', 0)] },
            },
          ],
        },
      },
      include: { topics: true, chapters: true },
    });
    for (const ch of course.chapters) {
      await questions(course.id, course.topics[0].id, 10, ch.id);
    }
    return course;
  }

  /** Thêm câu vào ngân hàng; có chapterId thì là câu cố định của chương đó. */
  async function questions(
    courseId: string,
    topicId: string,
    count: number,
    chapterId?: string,
  ) {
    const made: string[] = [];
    for (let position = 0; position < count; position++) {
      const q = await prisma.question.create({
        data: {
          courseId,
          topicId,
          createdById: teacher.id,
          type: 'SINGLE',
          difficulty: 'EASY',
          content: `Câu ${position}`,
          fixedIn: chapterId ? { create: { chapterId, position } } : undefined,
          options: {
            create: [
              { content: 'đúng', isCorrect: true, position: 0 },
              { content: 'sai', isCorrect: false, position: 1 },
            ],
          },
        },
      });
      made.push(q.id);
    }
    return made;
  }

  const tree = async (id: string) =>
    (await call(teacher, 'get', `/manage/courses/${id}`).expect(200))
      .body as Tree;
  const lessonsOf = (t: Tree) =>
    new Map(t.chapters.flatMap((c) => c.lessons).map((l) => [l.title, l]));
  const notices = (userId: string) =>
    prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  const approve = async (id: string) =>
    call(admin, 'post', `/manage/courses/${id}/approve`, {
      updatedAt: (await tree(id)).updatedAt,
    });

  beforeAll(async () => {
    process.env.UPLOAD_DIR = uploads;
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    admin = await createUser(Role.ADMIN);
    teacher = await createUser(Role.INSTRUCTOR);
    other = await createUser(Role.INSTRUCTOR);
    student = await createUser(Role.STUDENT);
  });

  afterAll(async () => {
    await prisma.course.deleteMany({ where: { instructorId: { in: users } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await app.close();
    rmSync(uploads, { recursive: true, force: true });
  });

  it('nháp, chờ duyệt, từ chối kèm lý do, sửa, gửi lại, đăng', async () => {
    const { id, slug } = await createCourse();
    const url = `/manage/courses/${id}`;
    // Giảng viên và admin không đăng tắt được
    await call(teacher, 'patch', url, { published: true }).expect(403);
    await call(admin, 'patch', url, { published: true }).expect(409);

    await call(other, 'post', `${url}/submit`).expect(403);
    await call(student, 'post', `${url}/submit`).expect(403);
    await call(teacher, 'post', `${url}/submit`).expect(204);
    await call(student, 'get', `/courses/${slug}`).expect(404);
    await call(admin, 'get', `/courses/${slug}`).expect(200);
    // Đang chờ duyệt thì nội dung đứng yên
    await call(teacher, 'patch', url, { title: 'Đổi lén' }).expect(409);

    for (const u of [teacher, student]) {
      await call(u, 'post', `${url}/approve`, {
        updatedAt: new Date().toISOString(),
      }).expect(403);
      await call(u, 'post', `${url}/reject`, { reason: 'x' }).expect(403);
    }
    await call(admin, 'post', `${url}/reject`, { reason: '  ' }).expect(400);
    await call(admin, 'post', `${url}/reject`, {
      reason: 'Thiếu ví dụ',
    }).expect(204);
    expect(await tree(id)).toMatchObject({
      reviewStatus: 'REJECTED',
      rejectReason: 'Thiếu ví dụ',
    });
    expect((await notices(teacher.id))[0].body).toBe('Lý do: Thiếu ví dụ');

    await call(teacher, 'patch', url, { title: 'Đã sửa' }).expect(200);
    await call(teacher, 'post', `${url}/submit`).expect(204);
    const seen = (await tree(id)).updatedAt;
    // Rút lại, sửa rồi gửi lại: admin không duyệt được bản chưa xem
    await call(teacher, 'delete', `${url}/submit`).expect(204);
    await call(teacher, 'patch', url, { title: 'Sửa sau lưng' }).expect(200);
    await call(teacher, 'post', `${url}/submit`).expect(204);
    await call(admin, 'post', `${url}/approve`, { updatedAt: seen }).expect(
      409,
    );
    expect((await approve(id)).status).toBe(204);
    await call(student, 'get', `/courses/${slug}`).expect(200);
    expect((await notices(teacher.id))[0].title).toContain('đã được duyệt');
  });

  it('không gửi duyệt khi còn chương trống hoặc mục soạn dở', async () => {
    const { id } = await createCourse();
    const url = `/manage/courses/${id}`;
    const added = await call(teacher, 'post', `${url}/chapters`, {
      title: 'Trống',
    }).expect(201);
    const res = await call(teacher, 'post', `${url}/submit`).expect(400);
    expect((res.body as { message: string }).message).toContain('Trống');
    await call(
      teacher,
      'delete',
      `/manage/chapters/${(added.body as { id: string }).id}`,
    ).expect(204);

    await prisma.courseDraft.create({
      data: {
        id: randomUUID(),
        instructorId: teacher.id,
        courseId: id,
        lessonKey: randomUUID(),
        content: {},
        editorId: randomUUID(),
      },
    });
    await call(teacher, 'post', `${url}/submit`).expect(409);
  });

  it('sửa khóa đã đăng: học viên thấy bản cũ tới khi duyệt, tiến độ giữ nguyên', async () => {
    const draft = await createCourse();
    const { id, slug } = draft;
    const extra = await questions(id, draft.topics[0].id, 11);
    const url = `/manage/courses/${id}`;
    const old = lessonsOf(await tree(id));
    const [a1, a2, b1] = ['A1', 'A2', 'B1'].map((t) => old.get(t)!.id);
    await call(teacher, 'post', `/manage/lessons/${a1}/attachments`)
      .attach('file', Buffer.from('cũ'), 'cu.txt')
      .expect(201);
    await prisma.course.update({ where: { id }, data: { published: true } });
    await call(student, 'post', `/courses/${id}/enroll`).expect(201);
    for (const l of [a1, b1, a2]) {
      await call(student, 'put', `/lessons/${l}/progress`, {
        completed: true,
      }).expect(200);
    }

    // Mọi đường sửa thẳng khóa đã đăng đều bị chặn
    await call(teacher, 'patch', url, { title: 'X' }).expect(409);
    await call(teacher, 'patch', `/manage/lessons/${a1}`, {
      title: 'X',
    }).expect(409);
    await call(teacher, 'delete', `/manage/lessons/${a1}`).expect(409);
    await call(teacher, 'post', `${url}/chapters`, { title: 'X' }).expect(409);
    await call(other, 'post', `${url}/revision`).expect(403);

    const both = await Promise.all([
      call(teacher, 'post', `${url}/revision`),
      call(teacher, 'post', `${url}/revision`),
    ]);
    const revId = (both[0].body as { id: string }).id;
    expect(both.map((r) => (r.body as { id: string }).id)).toEqual([
      revId,
      revId,
    ]);
    const rev = await tree(revId);
    const copy = lessonsOf(rev);
    expect([...copy.keys()]).toEqual(['A1', 'A2', 'B1']);

    // Sửa A1 và đổi tài liệu, gỡ A2, gỡ chương B, thêm chương C
    await call(teacher, 'patch', `/manage/courses/${revId}`, {
      title: 'Khóa mới',
    }).expect(200);
    await call(teacher, 'patch', `/manage/lessons/${copy.get('A1')!.id}`, {
      title: 'A1 mới',
    }).expect(200);
    await call(
      teacher,
      'delete',
      `/manage/attachments/${copy.get('A1')!.attachments[0].id}`,
    ).expect(204);
    // File cũ còn trên đĩa vì khóa đang đăng vẫn dùng
    expect(readdirSync(uploads)).toHaveLength(1);
    await call(
      teacher,
      'post',
      `/manage/lessons/${copy.get('A1')!.id}/attachments`,
    )
      .attach('file', Buffer.from('mới'), 'moi.txt')
      .expect(201);
    await call(
      teacher,
      'delete',
      `/manage/lessons/${copy.get('A2')!.id}`,
    ).expect(204);
    await call(
      teacher,
      'delete',
      `/manage/chapters/${rev.chapters[1].id}`,
    ).expect(204);
    const c = await call(teacher, 'post', `/manage/courses/${revId}/chapters`, {
      title: 'C',
    }).expect(201);
    await call(
      teacher,
      'post',
      `/manage/chapters/${(c.body as { id: string }).id}/lessons`,
      { type: 'READING', title: 'C1' },
    ).expect(201);
    // Chương mới chưa đủ 10 câu kiểm tra: chưa gửi duyệt được, báo đúng tên chương
    const newChapter = (c.body as { id: string }).id;
    const setQuestions = (
      chapterId: string,
      questionIds: string[],
      u = teacher,
    ) =>
      call(u, 'put', `/manage/chapters/${chapterId}/questions`, {
        questionIds,
      });
    await setQuestions(newChapter, extra.slice(0, 9)).expect(204);
    const short = await call(
      teacher,
      'post',
      `/manage/courses/${revId}/submit`,
    ).expect(400);
    expect((short.body as { message: string }).message).toContain('"C" (9/10)');
    await setQuestions(newChapter, extra).expect(400);
    await setQuestions(newChapter, [randomUUID()]).expect(400);
    await setQuestions(newChapter, extra.slice(0, 10), other).expect(403);
    const fixedOfA = await prisma.chapterQuestion.findMany({
      where: { chapterId: rev.chapters[0].id },
      orderBy: { position: 'asc' },
    });
    const idsOfA = fixedOfA.map((q) => q.questionId);
    // Câu đã thuộc chương A thì chương C không dùng được
    await setQuestions(newChapter, [idsOfA[0]]).expect(409);
    await setQuestions(newChapter, extra.slice(0, 10)).expect(204);
    // Thay một câu của chương A; câu của khóa đã đăng thì không sửa thẳng được
    await setQuestions(rev.chapters[0].id, [
      ...idsOfA.slice(1),
      extra[10],
    ]).expect(204);
    await call(teacher, 'patch', `/manage/questions/${idsOfA[0]}`, {
      content: 'Sửa lén',
    }).expect(409);
    await call(teacher, 'delete', `/manage/questions/${idsOfA[0]}`).expect(409);
    await call(teacher, 'patch', `/manage/questions/${idsOfA[0]}`, {
      explanation: 'Lời giải thì sửa được',
    }).expect(200);
    await call(teacher, 'post', `/manage/courses/${revId}/submit`).expect(204);

    const seen = await call(student, 'get', `/courses/${slug}`).expect(200);
    expect((seen.body as { title: string }).title).toBe('Khóa');
    await call(student, 'get', `/lessons/${copy.get('A1')!.id}`).expect(404);
    const rows = (await call(admin, 'get', '/manage/courses').expect(200))
      .body as Row[];
    expect(rows.some((r) => r.id === revId)).toBe(false);
    expect(rows.find((r) => r.id === id)!.revisions).toMatchObject([
      { id: revId, reviewStatus: 'PENDING' },
    ]);
    await call(teacher, 'get', `/manage/revisions/${revId}/changes`).expect(
      403,
    );
    const changes = await call(
      admin,
      'get',
      `/manage/revisions/${revId}/changes`,
    ).expect(200);
    expect(changes.body).toEqual([
      'Sửa thông tin chung',
      'Đổi câu kiểm tra của chương "A"',
      'Sửa mục "A1 mới"',
      'Đổi tài liệu của mục "A1 mới"',
      'Thêm chương "C"',
      'Thêm mục "C1"',
      'Xóa chương "B"',
      'Xóa mục "A2"',
      'Xóa mục "B1"',
    ]);

    expect((await approve(revId)).status).toBe(204);
    const live = await tree(id);
    expect(
      live.chapters.map((ch) => [ch.title, ch.lessons.map((l) => l.title)]),
    ).toEqual([
      ['A', ['A1 mới']],
      ['C', ['C1']],
    ]);
    expect(live.chapters[0].lessons[0].id).toBe(a1);
    const checks = (
      await call(admin, 'get', `/manage/courses/${id}/chapter-questions`)
    ).body as { fixedQuestions: { question: { id: string } }[] }[];
    expect(
      checks.map((ch) => ch.fixedQuestions.map((q) => q.question.id)),
    ).toEqual([[...idsOfA.slice(1), extra[10]], extra.slice(0, 10)]);
    // Câu vừa bị thay ra khỏi chương thì sửa lại được
    await call(teacher, 'patch', `/manage/questions/${idsOfA[0]}`, {
      content: 'Đã sửa',
    }).expect(200);
    expect(
      live.chapters[0].lessons[0].attachments.map((x) => x.fileName),
    ).toEqual(['moi.txt']);
    expect(readdirSync(uploads)).toHaveLength(1);

    const mine = (await call(student, 'get', '/me/courses').expect(200))
      .body as { id: string }[];
    expect(mine.find((m) => m.id === id)).toMatchObject({
      completedLessons: 1,
      totalLessons: 2,
      progressPercent: 50,
      lastLessonId: null,
    });
    const detail = await call(student, 'get', `/courses/${slug}`).expect(200);
    expect(detail.body).toMatchObject({
      title: 'Khóa mới',
      enrollment: { completedLessonIds: [a1], progressPercent: 50 },
    });
    // Mục đã gỡ: ẩn với mọi người, tiến độ vẫn còn trong database
    for (const u of [student, teacher, admin]) {
      await call(u, 'get', `/lessons/${a2}`).expect(404);
      await call(u, 'get', `/lessons/${b1}`).expect(404);
    }
    expect(
      await prisma.lessonProgress.count({
        where: { lessonId: { in: [a1, a2, b1] }, completedAt: { not: null } },
      }),
    ).toBe(3);

    // Sửa tiếp lần hai tạo bản sửa mới; bỏ đi thì khóa đang đăng không đổi
    const again = (await call(teacher, 'post', `${url}/revision`).expect(201))
      .body as { id: string };
    expect(again.id).not.toBe(revId);
    await call(other, 'delete', `/manage/revisions/${again.id}`).expect(403);
    await call(teacher, 'delete', `/manage/revisions/${id}`).expect(400);
    await call(teacher, 'delete', `/manage/revisions/${again.id}`).expect(204);
    expect(readdirSync(uploads)).toHaveLength(1);
    expect(lessonsOf(await tree(id)).size).toBe(2);
  });

  it('duyệt xóa là xóa mềm: ẩn với mọi người, giữ tiến độ học viên', async () => {
    const { id, slug } = await createCourse(true);
    const url = `/manage/courses/${id}`;
    await call(student, 'post', `/courses/${id}/enroll`).expect(201);
    await call(teacher, 'post', `${url}/revision`).expect(201);
    await call(teacher, 'post', `${url}/delete-request`).expect(204);
    await call(admin, 'delete', url).expect(204);
    for (const u of [teacher, admin, student]) {
      await call(u, 'get', `/courses/${slug}`).expect(404);
    }
    await call(teacher, 'get', url).expect(404);
    await call(teacher, 'get', `${url}/topics`).expect(403);
    const rows = (await call(teacher, 'get', '/manage/courses').expect(200))
      .body as Row[];
    expect(rows.some((r) => r.id === id)).toBe(false);
    expect(await prisma.enrollment.count({ where: { courseId: id } })).toBe(1);
    expect((await notices(teacher.id))[0].title).toContain('được đồng ý');
  });
});
