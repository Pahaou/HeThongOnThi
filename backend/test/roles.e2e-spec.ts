import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import {
  Difficulty,
  ExamAttemptStatus,
  ExamStatus,
  LessonType,
  QuestionType,
  Role,
} from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';

const PASSWORD = 'Password@123';
const HOUR = 3_600_000;

interface User {
  id: string;
  email: string;
  token: string;
}
interface Detail {
  canManage: boolean;
  canView: boolean;
}

describe('Quyền theo vai trò (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const emails: string[] = [];
  let admin: User;
  let teacherA: User;
  let teacherB: User;
  let student: User;

  const http = () => request(app.getHttpServer());
  const as = (u: User) => ({ Authorization: `Bearer ${u.token}` });

  async function createUser(role: Role): Promise<User> {
    const email = `roles-${randomUUID()}@e2e.local`;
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

  async function createCourse(owner: User, published = false) {
    const course = await prisma.course.create({
      data: {
        slug: `roles-${randomUUID()}`,
        title: 'Khóa',
        instructorId: owner.id,
        published,
        topics: { create: { name: 'A' } },
        chapters: {
          create: {
            title: 'C',
            position: 0,
            lessons: {
              create: {
                type: LessonType.READING,
                title: 'L',
                content: 'x',
                position: 0,
                durationSec: 60,
              },
            },
          },
        },
      },
      include: { topics: true, chapters: { include: { lessons: true } } },
    });
    return {
      id: course.id,
      slug: course.slug,
      topicId: course.topics[0].id,
      lessonId: course.chapters[0].lessons[0].id,
      chapterId: course.chapters[0].id,
    };
  }

  async function createPath(owner: User, published = false) {
    return prisma.learningPath.create({
      data: {
        slug: `roles-path-${randomUUID()}`,
        title: 'Lộ trình',
        createdById: owner.id,
        published,
      },
    });
  }

  /** Khóa đã có một bài thi chính thức của học viên. */
  async function courseWithAttempt(owner: User) {
    const c = await createCourse(owner, true);
    const exam = await prisma.exam.create({
      data: {
        courseId: c.id,
        createdById: owner.id,
        title: 'Thi',
        opensAt: new Date(Date.now() - HOUR),
        closesAt: new Date(Date.now() + HOUR),
        durationSec: 600,
        status: ExamStatus.PUBLISHED,
      },
    });
    const candidate = await prisma.examCandidate.create({
      data: { examId: exam.id, userId: student.id },
    });
    await prisma.examAttempt.create({
      data: {
        candidateId: candidate.id,
        deadlineAt: new Date(Date.now() + HOUR),
        totalCount: 3,
        correctCount: 2,
        score: 6.67,
        status: ExamAttemptStatus.GRADED,
      },
    });
    return { ...c, examId: exam.id, candidateId: candidate.id };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    admin = await createUser(Role.ADMIN);
    teacherA = await createUser(Role.INSTRUCTOR);
    teacherB = await createUser(Role.INSTRUCTOR);
    student = await createUser(Role.STUDENT);
  });

  afterAll(async () => {
    await prisma.practiceAttempt.deleteMany({
      where: { course: { instructorId: { in: [teacherA.id, teacherB.id] } } },
    });
    await prisma.course.deleteMany({
      where: { instructorId: { in: [teacherA.id, teacherB.id] } },
    });
    await prisma.learningPath.deleteMany({
      where: { createdById: { in: [teacherA.id, teacherB.id] } },
    });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  describe('admin', () => {
    it('thấy khóa học và lộ trình của mọi giảng viên', async () => {
      const c = await createCourse(teacherA);
      const p = await createPath(teacherB);
      const courses = await http()
        .get('/api/manage/courses')
        .set(as(admin))
        .expect(200);
      expect((courses.body as { id: string }[]).map((x) => x.id)).toContain(
        c.id,
      );
      const paths = await http()
        .get('/api/manage/paths')
        .set(as(admin))
        .expect(200);
      expect((paths.body as { id: string }[]).map((x) => x.id)).toContain(p.id);
    });

    it('khóa: ẩn/hiện được, đổi nội dung thì 403, chỉ xóa khi giảng viên xin', async () => {
      const c = await createCourse(teacherA, true);
      await http()
        .patch(`/api/manage/courses/${c.id}`)
        .set(as(admin))
        .send({ published: false })
        .expect(200);
      await http()
        .patch(`/api/manage/courses/${c.id}`)
        .set(as(admin))
        .send({ title: 'Sửa' })
        .expect(403);
      await http()
        .patch(`/api/manage/courses/${c.id}`)
        .set(as(admin))
        .send({ published: true, title: 'Sửa' })
        .expect(403);
      await http()
        .patch(`/api/manage/courses/${c.id}`)
        .set(as(admin))
        .send({ published: true })
        .expect(200);
      await http()
        .delete(`/api/manage/courses/${c.id}`)
        .set(as(admin))
        .expect(409);
      await http()
        .post(`/api/manage/courses/${c.id}/delete-request`)
        .set(as(teacherA))
        .expect(204);
      await http()
        .delete(`/api/manage/courses/${c.id}`)
        .set(as(admin))
        .expect(204);
    });

    it('lộ trình: ẩn/hiện được, đổi nội dung thì 403, xóa 204', async () => {
      const p = await createPath(teacherA);
      await http()
        .patch(`/api/manage/paths/${p.id}`)
        .set(as(admin))
        .send({ title: 'Sửa' })
        .expect(403);
      const c = await createCourse(teacherA, true);
      await prisma.learningPathCourse.create({
        data: { pathId: p.id, courseId: c.id, position: 0 },
      });
      await http()
        .patch(`/api/manage/paths/${p.id}`)
        .set(as(admin))
        .send({ published: true })
        .expect(200);
      await http()
        .patch(`/api/manage/paths/${p.id}`)
        .set(as(admin))
        .send({ published: false })
        .expect(200);
      await http()
        .delete(`/api/manage/paths/${p.id}`)
        .set(as(admin))
        .expect(204);
    });

    it('xem được khóa nháp, bài học và lộ trình nháp; không phải người quản lý', async () => {
      const c = await createCourse(teacherA);
      const detail = await http()
        .get(`/api/courses/${c.slug}`)
        .set(as(admin))
        .expect(200);
      expect(detail.body).toMatchObject({ canView: true, canManage: false });
      await http().get(`/api/lessons/${c.lessonId}`).set(as(admin)).expect(200);
      const p = await createPath(teacherA);
      await http().get(`/api/paths/${p.slug}`).set(as(admin)).expect(200);
      // Giảng viên khác và học viên vẫn không thấy bản nháp
      await http().get(`/api/courses/${c.slug}`).set(as(teacherB)).expect(404);
      const own = await http()
        .get(`/api/courses/${c.slug}`)
        .set(as(teacherA))
        .expect(200);
      expect((own.body as Detail).canView).toBe(true);
      expect((own.body as Detail).canManage).toBe(true);
    });

    it('nhận 403 ở mọi thao tác soạn, thi, ôn tập và ghi danh', async () => {
      const c = await createCourse(teacherA, true);
      const p = await createPath(teacherA);
      const calls: [string, string, object?][] = [
        ['post', '/api/manage/paths', { title: 'Mới' }],
        ['post', '/api/manage/courses', { title: 'Mới' }],
        ['post', `/api/manage/courses/${c.id}/chapters`, { title: 'Mới' }],
        ['patch', `/api/manage/lessons/${c.lessonId}`, { title: 'Sửa' }],
        ['put', `/api/manage/paths/${p.id}/courses`, { courseIds: [c.id] }],
        ['get', `/api/manage/paths/${p.id}`],
        ['get', `/api/manage/courses/${c.id}`],
        ['get', `/api/manage/courses/${c.id}/topics`],
        ['post', `/api/manage/courses/${c.id}/topics`, { name: 'B' }],
        ['post', `/api/manage/courses/${c.id}/questions`, {}],
        ['get', `/api/manage/courses/${c.id}/blueprints`],
        ['post', `/api/manage/courses/${c.id}/blueprints`, {}],
        ['get', `/api/manage/courses/${c.id}/exams`],
        ['post', `/api/manage/courses/${c.id}/exams`, {}],
        ['post', `/api/manage/courses/${c.id}/ai/generate-questions`, {}],
        ['post', `/api/courses/${c.id}/enroll`],
        ['get', '/api/exams'],
        ['get', `/api/courses/${c.id}/stats`],
        ['post', '/api/practice/topic', { courseId: c.id, count: 1 }],
        ['get', `/api/ai/personal-sets?courseId=${c.id}`],
        ['get', '/api/ai/chats'],
        ['post', '/api/ai/chat', { message: 'Xin chào' }],
        ['post', `/api/courses/${c.id}/ai/recommended-practice`],
      ];
      for (const [method, url, body] of calls) {
        const req = http()[method as 'get'](url).set(as(admin));
        const res = await (body ? req.send(body) : req);
        expect([method, url, res.status]).toEqual([method, url, 403]);
      }
    });
  });

  describe('giảng viên khác', () => {
    it('không sửa được khóa và lộ trình của người khác; ghi danh và ôn tập được', async () => {
      const c = await createCourse(teacherA, true);
      await prisma.question.create({
        data: {
          courseId: c.id,
          topicId: c.topicId,
          createdById: teacherA.id,
          type: QuestionType.SINGLE,
          difficulty: Difficulty.EASY,
          content: 'Câu',
          options: {
            create: ['Đúng', 'Sai'].map((content, position) => ({
              content,
              position,
              isCorrect: position === 0,
            })),
          },
        },
      });
      const p = await createPath(teacherA);
      await http()
        .patch(`/api/manage/courses/${c.id}`)
        .set(as(teacherB))
        .send({ title: 'Chiếm' })
        .expect(403);
      await http()
        .patch(`/api/manage/paths/${p.id}`)
        .set(as(teacherB))
        .send({ title: 'Chiếm' })
        .expect(403);
      await http()
        .post(`/api/courses/${c.id}/enroll`)
        .set(as(teacherB))
        .expect(201);
      await http()
        .post('/api/practice/topic')
        .set(as(teacherB))
        .send({ courseId: c.id, count: 1 })
        .expect(201);
    });
  });

  describe('thí sinh', () => {
    it('email giảng viên nằm trong notStudent và không được thêm', async () => {
      const c = await createCourse(teacherA, true);
      const exam = await prisma.exam.create({
        data: {
          courseId: c.id,
          createdById: teacherA.id,
          title: 'Thi',
          opensAt: new Date(Date.now() - HOUR),
          closesAt: new Date(Date.now() + HOUR),
          durationSec: 600,
        },
      });
      const res = await http()
        .post(`/api/manage/exams/${exam.id}/candidates`)
        .set(as(teacherA))
        .send({ emails: [teacherB.email, student.email, admin.email] })
        .expect(200);
      const body = res.body as { notStudent: string[] };
      body.notStudent.sort();
      expect(res.body).toEqual({
        added: [student.email],
        alreadyAdded: [],
        notFound: [],
        notStudent: [teacherB.email, admin.email].sort(),
      });
      expect(
        await prisma.examCandidate.count({ where: { examId: exam.id } }),
      ).toBe(1);
    });

    it('giảng viên đã là thí sinh từ dữ liệu cũ không vào thi được', async () => {
      const c = await createCourse(teacherA, true);
      const exam = await prisma.exam.create({
        data: {
          courseId: c.id,
          createdById: teacherA.id,
          title: 'Thi',
          opensAt: new Date(Date.now() - HOUR),
          closesAt: new Date(Date.now() + HOUR),
          durationSec: 600,
          status: ExamStatus.PUBLISHED,
        },
      });
      await prisma.examCandidate.create({
        data: { examId: exam.id, userId: teacherB.id },
      });
      await http()
        .post(`/api/exams/${exam.id}/start`)
        .set(as(teacherB))
        .send({ sessionId: randomUUID() })
        .expect(403);
    });

    it('học viên bị ngưng không bắt đầu được bài thi bằng access token còn hạn', async () => {
      const c = await createCourse(teacherA, true);
      const exam = await prisma.exam.create({
        data: {
          courseId: c.id,
          createdById: teacherA.id,
          title: 'Thi',
          opensAt: new Date(Date.now() - HOUR),
          closesAt: new Date(Date.now() + HOUR),
          durationSec: 600,
          status: ExamStatus.PUBLISHED,
        },
      });
      const suspended = await createUser(Role.STUDENT);
      await prisma.examCandidate.create({
        data: { examId: exam.id, userId: suspended.id },
      });
      await http()
        .patch(`/api/users/${suspended.id}/status`)
        .set(as(admin))
        .send({ active: false })
        .expect(200);
      const res = await http()
        .post(`/api/exams/${exam.id}/start`)
        .set(as(suspended))
        .send({ sessionId: randomUUID() })
        .expect(403);
      expect(res.body).toMatchObject({ code: 'ACCOUNT_DISABLED' });
    });

    it('admin không xem được kết quả hay giám sát kỳ thi của giảng viên', async () => {
      const c = await courseWithAttempt(teacherA);
      await http()
        .get(`/api/manage/exams/${c.examId}`)
        .set(as(admin))
        .expect(403);
      await http()
        .post(`/api/manage/exams/${c.examId}/ai/summary`)
        .set(as(admin))
        .expect(403);
      // Giảng viên khác cũng không
      await http()
        .get(`/api/manage/exams/${c.examId}`)
        .set(as(teacherB))
        .expect(403);
      await http()
        .get(`/api/manage/exams/${c.examId}`)
        .set(as(teacherA))
        .expect(200);
    });
  });

  it('ẩn khóa học: học viên đã ghi danh không học, ôn được; hiện lại thì tiếp tục', async () => {
    const c = await createCourse(teacherA, true);
    await http()
      .post(`/api/courses/${c.id}/enroll`)
      .set(as(student))
      .expect((res) => expect(res.status).toBeLessThan(300));
    const setPublished = (published: boolean) =>
      http()
        .patch(`/api/manage/courses/${c.id}`)
        .set(as(admin))
        .send({ published })
        .expect(200);
    const check = async (status: number, listed: boolean) => {
      for (const url of [
        `/api/courses/${c.slug}`,
        `/api/lessons/${c.lessonId}`,
        `/api/courses/${c.id}/practice-options`,
      ]) {
        const res = await http().get(url).set(as(student));
        expect([url, res.status]).toEqual([url, status]);
      }
      const mine = await http().get('/api/me/courses').set(as(student));
      const ids = (mine.body as { id: string }[]).map((x) => x.id);
      expect(ids.includes(c.id)).toBe(listed);
    };
    await check(200, true);
    await setPublished(false);
    await check(404, false);
    await setPublished(true);
    await check(200, true);
  });

  describe('xóa khóa học đã có bài thi chính thức', () => {
    it.each(['chủ khóa', 'admin'])(
      '%s nhận 409, điểm thi còn nguyên',
      async (who) => {
        const c = await courseWithAttempt(teacherA);
        if (who === 'admin') {
          await prisma.course.update({
            where: { id: c.id },
            data: { deleteRequestedAt: new Date() },
          });
        }
        await (
          who === 'admin'
            ? http().delete(`/api/manage/courses/${c.id}`).set(as(admin))
            : http()
                .post(`/api/manage/courses/${c.id}/delete-request`)
                .set(as(teacherA))
        )
          .expect(409)
          .expect((res) => {
            expect((res.body as { message: string }).message).toBe(
              'Khóa học đã có bài thi chính thức hoặc người mua, không thể xóa. Quản trị viên có thể ẩn khóa học.',
            );
          });
        const attempt = await prisma.examAttempt.findUnique({
          where: { candidateId: c.candidateId },
        });
        expect(attempt).toMatchObject({ score: 6.67, correctCount: 2 });
        expect(await prisma.course.count({ where: { id: c.id } })).toBe(1);
      },
    );

    it('giảng viên chỉ xin xóa khóa của mình, admin duyệt mới xóa', async () => {
      const c = await createCourse(teacherA, true);
      const url = `/api/manage/courses/${c.id}`;
      const requestedAt = async () => {
        const res = await http()
          .get('/api/manage/courses')
          .set(as(admin))
          .expect(200);
        return (
          res.body as { id: string; deleteRequestedAt: string | null }[]
        ).find((x) => x.id === c.id)?.deleteRequestedAt;
      };

      await http().delete(url).set(as(teacherA)).expect(403);
      for (const u of [teacherB, admin, student]) {
        await http().post(`${url}/delete-request`).set(as(u)).expect(403);
      }
      expect(await requestedAt()).toBeNull();

      await http().post(`${url}/delete-request`).set(as(teacherA)).expect(204);
      // Chờ duyệt: khóa vẫn còn, admin thấy yêu cầu
      expect(await requestedAt()).toEqual(expect.any(String));

      await http()
        .delete(`${url}/delete-request`)
        .set(as(teacherB))
        .expect(403);
      // Admin từ chối thì phải nêu lý do
      const reject = (body: object, u = admin) =>
        http().post(`${url}/delete-request/reject`).set(as(u)).send(body);
      await reject({ reason: 'x' }, teacherA).expect(403);
      await reject({ reason: ' ' }).expect(400);
      await reject({ reason: 'Còn học viên đang học' }).expect(204);
      expect(await requestedAt()).toBeNull();

      // Giảng viên gửi lại rồi admin duyệt
      await http().post(`${url}/delete-request`).set(as(teacherA)).expect(204);
      await http().delete(url).set(as(admin)).expect(204);
      expect(await requestedAt()).toBeUndefined();
    });
  });
});
