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
import { NotificationsService } from '../src/notifications/notifications.service';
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
    reportCount: number;
    conversationId: string;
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

  it('khóa bị admin khóa: giảng viên không tự hiện lại được, vẫn mở được bản sửa', async () => {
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
    const publish = (u: User) =>
      http().patch(url).set(as(u)).send({ published: true });
    await prisma.course.update({ where: { id }, data: { published: true } });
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
    await publish(teacher).expect(403);
    await publish(admin).expect(403);
    // Vẫn sửa được nội dung để khắc phục vi phạm, qua bản sửa
    await http().post(`${url}/revision`).set(as(teacher)).expect(201);
    await http().delete(`${url}/lock`).set(as(teacher)).expect(403);
    await http().delete(`${url}/lock`).set(as(admin)).expect(200);
    await publish(teacher).expect(403);
    await publish(admin).expect(200);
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
      expect(res.body).toMatchObject({
        unread: 1,
        items: [
          {
            type: 'INCIDENT',
            readAt: null,
            link: `/manage/courses/new?draft=${drafts[i].id}`,
          },
        ],
      });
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

  it('báo lỗi kèm ảnh vào chat riêng; admin trả lời chung cho cả sự cố; người này không đọc được chat người khác', async () => {
    const errorCode = `E2E_IMG_${Date.now()}`;
    const send = (u: User, buf: Buffer) =>
      http()
        .post('/api/incidents/reports')
        .set(as(u))
        .field('feature', 'COURSE_EDIT')
        .field('errorCode', errorCode)
        .field('message', 'Bấm Lưu thì lỗi')
        .attach('file', buf, 'a.png');
    await send(teacher, Buffer.from('<svg onload=alert(1)>')).expect(400);
    await send(teacher, PNG).expect(204);
    await send(other, PNG).expect(204);
    // Ảnh bị từ chối không để lại file
    expect(readdirSync(join(uploads, 'incidents'))).toHaveLength(2);
    const [incident] = await incidents(errorCode);
    expect(incident.affected).toBe(2);
    const chatOf = (u: User) =>
      incident.reports.find((r) => r.user.id === u.id)!.conversationId;
    const open = (u: User, id: string) =>
      http().get(`/api/inbox/${id}`).set(as(u));

    const mine = (await open(teacher, chatOf(teacher)).expect(200)).body as {
      messages: { id: string; body: string; hasImage: boolean }[];
    };
    expect(mine.messages).toMatchObject([
      { body: 'Bấm Lưu thì lỗi', hasImage: true },
    ]);
    const image = `/api/inbox/messages/${mine.messages[0].id}/image`;
    await http().get(image).set(as(other)).expect(404);
    await open(other, chatOf(teacher)).expect(404);
    await http()
      .post(`/api/inbox/${chatOf(teacher)}/messages`)
      .set(as(other))
      .send({ body: 'chen vào' })
      .expect(404);
    for (const u of [teacher, admin]) {
      const img = await http().get(image).set(as(u)).expect(200);
      expect(img.body).toEqual(PNG);
    }

    const reply = `/api/incidents/${incident.id}/reply`;
    await http().post(reply).set(as(teacher)).send({ body: 'x' }).expect(403);
    const res = await http()
      .post(reply)
      .set(as(admin))
      .send({ body: 'Đang sửa, bạn chờ chút' })
      .expect(200);
    expect(res.body).toEqual({ sent: 2 });
    for (const u of [teacher, other]) {
      const chat = (await open(u, chatOf(u)).expect(200)).body as {
        messages: { body: string; fromAdmin: boolean }[];
      };
      expect(chat.messages.at(-1)).toMatchObject({
        fromAdmin: true,
        body: 'Đang sửa, bạn chờ chút',
      });
    }
  });

  it('hộp thư: học viên chỉ gửi Báo lỗi và Khác, đếm tin chưa đọc hai chiều, admin lọc và không có chuông', async () => {
    const send = (u: User, body: object) =>
      http().post('/api/inbox').set(as(u)).send(body);
    const subject = `Hỏi ${randomUUID()}`;
    for (const kind of ['PUBLISH_REVIEW', 'DELETE_REVIEW']) {
      await send(student, { kind, subject, body: 'x' }).expect(400);
    }
    await send(student, { kind: 'OTHER', subject }).expect(400);
    await send(admin, { kind: 'OTHER', subject, body: 'x' }).expect(403);
    const made = await send(student, {
      kind: 'OTHER',
      subject,
      body: 'Cho em hỏi',
    }).expect(201);
    const { id } = made.body as { id: string };

    const { email } = await prisma.user.findUniqueOrThrow({
      where: { id: student.id },
    });
    type Row = { id: string; unread: number };
    const rows = async (u: User, qs: string) =>
      (
        (await http().get(`/api/inbox?page=1&${qs}`).set(as(u)).expect(200))
          .body as { items: Row[] }
      ).items.filter((c) => c.id === id);
    const q = `q=${encodeURIComponent(email.slice(0, 20))}`;
    expect(await rows(admin, `${q}&kind=OTHER&role=STUDENT`)).toMatchObject([
      { unread: 1 },
    ]);
    for (const miss of ['role=INSTRUCTOR', 'kind=BUG', 'status=CLOSED']) {
      expect(await rows(admin, `${q}&${miss}`)).toEqual([]);
    }
    // Người khác không thấy, kể cả khi tìm theo email
    expect(await rows(teacher, q)).toEqual([]);

    await http().get(`/api/inbox/${id}`).set(as(admin)).expect(200);
    expect(await rows(admin, q)).toMatchObject([{ unread: 0 }]);
    for (const body of ['Chào em', 'Em cần gì?']) {
      await http()
        .post(`/api/inbox/${id}/messages`)
        .set(as(admin))
        .send({ body })
        .expect(204);
    }
    const unread = await http()
      .get('/api/inbox/unread')
      .set(as(student))
      .expect(200);
    expect(unread.body).toEqual({ unread: 2 });
    // Hai tin liền nhau chỉ một chuông
    const bell = (
      await http().get('/api/notifications').set(as(student)).expect(200)
    ).body as { items: { id: string; link: string; type: string }[] };
    const mine = bell.items.filter((n) => n.link === `/inbox/${id}`);
    expect(mine).toMatchObject([{ type: 'MESSAGE' }]);
    // Đánh dấu một thông báo, không đụng thông báo của người khác
    await http()
      .post('/api/notifications/read')
      .set(as(teacher))
      .send({ id: mine[0].id })
      .expect(204);
    const read = () =>
      prisma.notification.count({
        where: { id: mine[0].id, readAt: { not: null } },
      });
    expect(await read()).toBe(0);
    await http()
      .post('/api/notifications/read')
      .set(as(student))
      .send({ id: mine[0].id })
      .expect(204);
    expect(await read()).toBe(1);

    await http()
      .patch(`/api/inbox/${id}`)
      .set(as(student))
      .send({ status: 'CLOSED' })
      .expect(403);
    await http().get('/api/notifications').set(as(admin)).expect(403);
  });

  it('tắt loại thông báo nào thì không nhận loại đó; địa chỉ đẩy chỉ nhận máy chủ của trình duyệt', async () => {
    const u = await createUser(Role.STUDENT);
    const put = (muted: string[]) =>
      http().put('/api/notifications/settings').set(as(u)).send({ muted });
    await put(['STREAK']).expect(400);
    await put(['MESSAGE']).expect(204);
    const service = app.get(NotificationsService);
    const notice = { userId: u.id, title: 't', body: 'b' };
    await service.send([
      { ...notice, type: 'MESSAGE' },
      { ...notice, type: 'PROGRESS' },
      { ...notice, type: 'PROGRESS', userId: admin.id },
    ]);
    expect(
      await prisma.notification.findMany({
        where: { userId: { in: [u.id, admin.id] } },
        select: { type: true },
      }),
    ).toEqual([{ type: 'PROGRESS' }]);

    const keys = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) };
    const push = (endpoint: string) =>
      http()
        .post('/api/notifications/push')
        .set(as(u))
        .send({ endpoint, keys });
    for (const bad of [
      'http://localhost:6379/',
      'https://169.254.169.254/x',
      'https://fcm.googleapis.com.evil.test/x',
    ]) {
      await push(bad).expect(400);
    }
    const good = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
    await push(good).expect(204);
    await push(good).expect(204);
    expect(
      await prisma.pushSubscription.count({ where: { userId: u.id } }),
    ).toBe(1);
    await http()
      .delete('/api/notifications/push')
      .set(as(u))
      .send({ endpoint: good })
      .expect(204);
    expect(
      await prisma.pushSubscription.count({ where: { userId: u.id } }),
    ).toBe(0);
  });

  it('chỉ giảng viên và học viên báo lỗi, chỉ admin xử lý sự cố và bảo trì', async () => {
    const body = { feature: 'COURSE_CREATE', errorCode: 'HTTP_500' };
    await report(admin, body).expect(403);
    await report(student, {
      feature: 'LESSON',
      errorCode: `E2E_HV_${Date.now()}`,
    }).expect(204);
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
    await prisma.course.update({
      where: { id: courseId },
      data: { published: true },
    });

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
