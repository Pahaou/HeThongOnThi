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
import { Role } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';

interface User {
  id: string;
  token: string;
}
interface Incident {
  id: string;
  errorCode: string;
  status: string;
  affected: number;
  reports: {
    id: string;
    message: string;
    reportCount: number;
    hasImage: boolean;
    user: { id: string };
  }[];
}
interface Course {
  id: string;
  chapters: {
    title: string;
    lessons: { title: string; importantNote: string }[];
  }[];
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const lesson = (title: string, over: object = {}) => ({
  type: 'READING',
  title,
  videoUrl: '',
  content: 'Nội dung',
  importantNote: '',
  durationSec: 0,
  ...over,
});

describe('Phân quyền tạo khóa, lưu nháp, sự cố và bảo trì (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const uploads = mkdtempSync(join(tmpdir(), 'hton-incidents-'));
  const users: string[] = [];
  let admin: User;
  let student: User;
  let teacher: User;
  let other: User;

  const http = () => request(app.getHttpServer());
  const as = (u: User) => ({ Authorization: `Bearer ${u.token}` });

  async function createUser(role: Role): Promise<User> {
    const user = await prisma.user.create({
      data: { email: `inc-${randomUUID()}@e2e.local`, fullName: role, role },
    });
    users.push(user.id);
    // Ký thẳng token: test cần hơn 10 tài khoản, đăng nhập thật sẽ đụng giới hạn theo IP
    const token = await app
      .get(JwtService, { strict: false })
      .signAsync(
        { sub: user.id, email: user.email, role },
        { secret: process.env.JWT_ACCESS_SECRET },
      );
    return { id: user.id, token };
  }

  const save = (u: User, id: string, body: object) =>
    http().put(`/api/manage/course-drafts/${id}`).set(as(u)).send(body);

  async function newDraft(u: User, content: object = { title: 'Khóa nháp' }) {
    const id = randomUUID();
    const editorId = randomUUID();
    await save(u, id, { version: 0, editorId, content }).expect(200);
    return { id, editorId };
  }

  const report = (u: User, body: object) =>
    http().post('/api/incidents/reports').set(as(u)).send(body);

  const incidents = async (errorCode: string) => {
    const res = await http().get('/api/incidents').set(as(admin)).expect(200);
    return (res.body as Incident[]).filter((i) => i.errorCode === errorCode);
  };
  const setStatus = (id: string, status: string) =>
    http().patch(`/api/incidents/${id}`).set(as(admin)).send({ status });
  const maintenance = '/api/maintenance/course-create';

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
    student = await createUser(Role.STUDENT);
    teacher = await createUser(Role.INSTRUCTOR);
    other = await createUser(Role.INSTRUCTOR);
  });

  afterEach(async () => {
    await prisma.featureMaintenance.deleteMany();
  });

  afterAll(async () => {
    await prisma.incident.deleteMany({
      where: { reports: { some: { userId: { in: users } } } },
    });
    await prisma.course.deleteMany({ where: { instructorId: { in: users } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await app.close();
    rmSync(uploads, { recursive: true, force: true });
  });

  it('admin và học viên không tạo được khóa hay bản nháp; API tạo hộ đã bỏ', async () => {
    for (const u of [admin, student]) {
      await http()
        .post('/api/manage/courses')
        .set(as(u))
        .send({ title: 'X' })
        .expect(403);
      await save(u, randomUUID(), {
        version: 0,
        editorId: randomUUID(),
        content: {},
      }).expect(403);
    }
    await http()
      .post('/api/manage/course-requests')
      .set(as(teacher))
      .send({ title: 'X' })
      .expect(404);
    // Không tạo được khóa đứng tên người khác
    await http()
      .post('/api/manage/courses')
      .set(as(teacher))
      .send({ title: 'X', instructorId: other.id })
      .expect(400);
  });

  it('nháp giữ đúng thứ tự chương, mục và thành khóa học đúng một lần', async () => {
    const { id } = await newDraft(teacher, {
      title: 'Khóa từ nháp',
      chapters: [
        {
          title: 'Chương B',
          lessons: [
            lesson('Mục 2', { importantNote: 'Nhớ điều này' }),
            lesson('Mục 1'),
          ],
        },
        { title: 'Chương A', lessons: [] },
      ],
    });
    const create = () =>
      http()
        .post('/api/manage/courses')
        .set(as(teacher))
        .send({ title: 'Khóa từ nháp', draftId: id });
    const both = await Promise.all([create(), create()]);
    expect(both.map((r) => r.status)).toEqual([201, 201]);
    await create().expect(201);
    const res = await http()
      .get(`/api/manage/courses/${id}`)
      .set(as(teacher))
      .expect(200);
    const course = res.body as Course;
    expect(
      course.chapters.map((c) => [c.title, c.lessons.map((l) => l.title)]),
    ).toEqual([
      ['Chương B', ['Mục 2', 'Mục 1']],
      ['Chương A', []],
    ]);
    expect(course.chapters[0].lessons[0].importantNote).toBe('Nhớ điều này');
    // Lần tự lưu đến muộn không dựng lại nháp
    await save(teacher, id, {
      version: 0,
      editorId: randomUUID(),
      content: {},
    }).expect(409);
    expect(await prisma.courseDraft.count({ where: { id } })).toBe(0);
  });

  it('nháp thiếu thông tin: không tạo khóa và nháp còn nguyên', async () => {
    const { id } = await newDraft(teacher, {
      title: 'Thiếu',
      chapters: [{ title: '', lessons: [] }],
    });
    await http()
      .post('/api/manage/courses')
      .set(as(teacher))
      .send({ title: 'Thiếu', draftId: id })
      .expect(400);
    expect(await prisma.courseDraft.count({ where: { id } })).toBe(1);
  });

  it('nháp của ai người đó xem; tab cũ không ghi đè tab mới; nhận nháp lớn hơn 100kb', async () => {
    const { id, editorId } = await newDraft(teacher);
    const url = `/api/manage/course-drafts/${id}`;
    await http().get(url).set(as(other)).expect(404);
    await http()
      .post('/api/manage/courses')
      .set(as(other))
      .send({ title: 'X', draftId: id })
      .expect(404);
    await save(other, id, {
      version: 0,
      editorId: randomUUID(),
      content: {},
    }).expect(409);
    // Cùng tab, mất phản hồi nên còn gửi version cũ: vẫn nhận
    await save(teacher, id, {
      version: 0,
      editorId,
      content: {
        title: 'Lần 2',
        chapters: [
          {
            title: 'C',
            lessons: [
              lesson('Dài', { content: 'ữ'.repeat(90_000) }),
              lesson('Dài', { content: 'ữ'.repeat(90_000) }),
            ],
          },
        ],
      },
    }).expect(200);
    const stale = await save(teacher, id, {
      version: 1,
      editorId: randomUUID(),
      content: { title: 'Tab cũ' },
    }).expect(409);
    expect((stale.body as { code: string }).code).toBe('DRAFT_CONFLICT');
    const res = await http().get(url).set(as(teacher)).expect(200);
    expect(res.body).toMatchObject({
      version: 2,
      content: { title: 'Lần 2' },
    });
  });

  it('nháp bài học: chỉ chủ khóa lưu được, học viên không thấy, xóa bài thì nháp mất', async () => {
    const { id: courseId } = await newDraft(teacher, {
      title: 'Khóa có bài',
      chapters: [{ title: 'C', lessons: [lesson('Bài gốc')] }],
    });
    await http()
      .post('/api/manage/courses')
      .set(as(teacher))
      .send({ title: 'K', draftId: courseId })
      .expect(201);
    const row = await prisma.lesson.findFirstOrThrow({
      where: { chapter: { courseId } },
    });
    const body = {
      version: 0,
      editorId: randomUUID(),
      courseId,
      lessonKey: row.id,
      content: { lesson: lesson('Đang sửa') },
    };
    await save(other, randomUUID(), body).expect(403);
    const draftId = randomUUID();
    await save(teacher, draftId, body).expect(200);
    const after = await prisma.lesson.findUniqueOrThrow({
      where: { id: row.id },
    });
    expect(after.title).toBe('Bài gốc');
    await http()
      .delete(`/api/manage/lessons/${row.id}`)
      .set(as(teacher))
      .expect(204);
    expect(await prisma.courseDraft.count({ where: { id: draftId } })).toBe(0);
  });

  it('khóa bị admin khóa: giảng viên không tự công bố lại được', async () => {
    const { id } = await newDraft(teacher, {
      title: 'Khóa vi phạm',
      chapters: [{ title: 'C', lessons: [lesson('Bài')] }],
    });
    await http()
      .post('/api/manage/courses')
      .set(as(teacher))
      .send({ title: 'K', draftId: id })
      .expect(201);
    const url = `/api/manage/courses/${id}`;
    const publish = () =>
      http().patch(url).set(as(teacher)).send({ published: true });
    await publish().expect(200);
    await http()
      .put(`${url}/lock`)
      .set(as(teacher))
      .send({ reason: 'x' })
      .expect(403);
    await http()
      .put(`${url}/lock`)
      .set(as(admin))
      .send({ reason: ' ' })
      .expect(400);
    await http()
      .put(`${url}/lock`)
      .set(as(admin))
      .send({ reason: 'Vi phạm bản quyền' })
      .expect(200);
    await publish().expect(403);
    // Vẫn sửa được nội dung để khắc phục vi phạm
    await http()
      .patch(url)
      .set(as(teacher))
      .send({ title: 'Đã sửa' })
      .expect(200);
    await http().delete(`${url}/lock`).set(as(teacher)).expect(403);
    await http().delete(`${url}/lock`).set(as(admin)).expect(200);
    await publish().expect(200);
  });

  it('10 giảng viên cùng lỗi: 1 sự cố, 10 người; khắc phục xong cả 10 nhận thông báo và mở được nháp', async () => {
    const errorCode = `E2E_${Date.now()}`;
    const teachers = await Promise.all(
      Array.from({ length: 10 }, () => createUser(Role.INSTRUCTOR)),
    );
    const drafts = await Promise.all(teachers.map((t) => newDraft(t)));
    const send = (i: number) =>
      report(teachers[i], {
        feature: 'COURSE_CREATE',
        errorCode,
        draftId: drafts[i].id,
      });
    const sent = await Promise.all(teachers.map((_, i) => send(i)));
    expect(sent.every((r) => r.status === 204)).toBe(true);
    await send(0).expect(204);

    let [incident, ...rest] = await incidents(errorCode);
    expect(rest).toHaveLength(0);
    expect(incident).toMatchObject({ affected: 10, status: 'NEW' });
    expect(
      incident.reports.find((r) => r.user.id === teachers[0].id)?.reportCount,
    ).toBe(2);

    // Bật bảo trì, không đi tắt trạng thái, không đóng khi còn bảo trì
    await http()
      .put(maintenance)
      .set(as(admin))
      .send({ reason: 'Đang sửa' })
      .expect(200);
    await setStatus(incident.id, 'RESOLVED').expect(409);
    await setStatus(incident.id, 'IN_PROGRESS').expect(204);
    await setStatus(incident.id, 'RESOLVED').expect(409);
    await http().delete(maintenance).set(as(admin)).expect(204);
    await setStatus(incident.id, 'RESOLVED').expect(204);

    for (const [i, t] of teachers.entries()) {
      const res = await http().get('/api/notifications').set(as(t)).expect(200);
      expect(res.body).toMatchObject([
        { readAt: null, link: `/manage/courses/new?draft=${drafts[i].id}` },
      ]);
      await http()
        .get(`/api/manage/course-drafts/${drafts[i].id}`)
        .set(as(t))
        .expect(200);
    }
    await http()
      .post('/api/notifications/read')
      .set(as(teachers[0]))
      .expect(204);
    expect(
      await prisma.notification.count({
        where: { userId: teachers[0].id, readAt: null },
      }),
    ).toBe(0);

    // Lỗi tái diễn sau khi đã khắc phục: mở sự cố mới
    await send(1).expect(204);
    [incident, ...rest] = await incidents(errorCode);
    expect(incident).toMatchObject({ status: 'NEW', affected: 1 });
    expect(rest).toHaveLength(1);
  });

  it('sự cố nhiều người bị ảnh hưởng xếp trước', async () => {
    const few = `E2E_FEW_${Date.now()}`;
    const many = `E2E_MANY_${Date.now()}`;
    const body = { feature: 'DRAFT_SAVE' };
    await report(teacher, { ...body, errorCode: few }).expect(204);
    await report(teacher, { ...body, errorCode: many }).expect(204);
    await report(other, { ...body, errorCode: many }).expect(204);
    const res = await http().get('/api/incidents').set(as(admin)).expect(200);
    const codes = (res.body as Incident[]).map((i) => i.errorCode);
    expect(codes.indexOf(many)).toBeLessThan(codes.indexOf(few));
  });

  it('báo lỗi kèm ảnh: chỉ admin xem; file không phải ảnh bị từ chối', async () => {
    const errorCode = `E2E_IMG_${Date.now()}`;
    const send = (buf: Buffer) =>
      http()
        .post('/api/incidents/reports')
        .set(as(teacher))
        .field('feature', 'COURSE_EDIT')
        .field('errorCode', errorCode)
        .field('message', 'Bấm Lưu thì lỗi')
        .attach('file', buf, 'a.png');
    await send(Buffer.from('<svg onload=alert(1)>')).expect(400);
    await send(PNG).expect(204);
    await send(PNG).expect(204);
    // Ảnh gửi lại thay ảnh cũ, không để file mồ côi
    expect(readdirSync(join(uploads, 'incidents'))).toHaveLength(1);
    const [incident] = await incidents(errorCode);
    expect(incident.reports[0]).toMatchObject({
      message: 'Bấm Lưu thì lỗi',
      hasImage: true,
    });
    const url = `/api/incidents/reports/${incident.reports[0].id}/image`;
    await http().get(url).set(as(teacher)).expect(403);
    const img = await http().get(url).set(as(admin)).expect(200);
    expect(img.body).toEqual(PNG);
  });

  it('chỉ giảng viên báo lỗi, chỉ admin xử lý sự cố và bảo trì', async () => {
    const body = { feature: 'COURSE_CREATE', errorCode: 'HTTP_500' };
    for (const u of [admin, student]) await report(u, body).expect(403);
    await report(teacher, { ...body, errorCode: '<b>' }).expect(400);
    await report(teacher, { ...body, userId: other.id }).expect(400);
    for (const u of [teacher, student]) {
      await http().get('/api/incidents').set(as(u)).expect(403);
      await http()
        .put(maintenance)
        .set(as(u))
        .send({ reason: 'x' })
        .expect(403);
      await http().delete(maintenance).set(as(u)).expect(403);
    }
  });

  it('đang bảo trì, kể cả quá giờ dự kiến: chặn tạo khóa, vẫn lưu nháp, học viên vẫn học và vào kỳ thi', async () => {
    const { id: courseId } = await newDraft(teacher, {
      title: 'Khóa đang học',
      chapters: [{ title: 'C', lessons: [lesson('Bài')] }],
    });
    await http()
      .post('/api/manage/courses')
      .set(as(teacher))
      .send({ title: 'K', draftId: courseId })
      .expect(201);
    await http()
      .patch(`/api/manage/courses/${courseId}`)
      .set(as(teacher))
      .send({ published: true })
      .expect(200);

    const on = await http()
      .put(maintenance)
      .set(as(admin))
      .send({ reason: 'Nâng cấp' })
      .expect(200);
    const end = new Date(
      (on.body as { expectedEndAt: string }).expectedEndAt,
    ).getTime();
    expect(Math.abs(end - Date.now() - 2 * 3600_000)).toBeLessThan(60_000);
    await http()
      .put(maintenance)
      .set(as(admin))
      .send({ reason: 'x', expectedEndAt: '2020-01-01T00:00:00Z' })
      .expect(400);
    // Quá giờ dự kiến: không tự mở lại
    await prisma.featureMaintenance.updateMany({
      data: { expectedEndAt: new Date(Date.now() - 1000) },
    });

    const { id: draftId } = await newDraft(teacher);
    for (const body of [{ title: 'Mới' }, { title: 'Mới', draftId }]) {
      const res = await http()
        .post('/api/manage/courses')
        .set(as(teacher))
        .send(body)
        .expect(503);
      expect((res.body as { code: string }).code).toBe('FEATURE_MAINTENANCE');
    }
    expect(await prisma.courseDraft.count({ where: { id: draftId } })).toBe(1);

    await http()
      .post(`/api/courses/${courseId}/enroll`)
      .set(as(student))
      .expect(201);
    const row = await prisma.lesson.findFirstOrThrow({
      where: { chapter: { courseId } },
    });
    await http().get(`/api/lessons/${row.id}`).set(as(student)).expect(200);
    await http().get('/api/exams').set(as(student)).expect(200);

    await http().delete(maintenance).set(as(admin)).expect(204);
    await http()
      .post('/api/manage/courses')
      .set(as(teacher))
      .send({ title: 'Mới', draftId })
      .expect(201);
  });
});
