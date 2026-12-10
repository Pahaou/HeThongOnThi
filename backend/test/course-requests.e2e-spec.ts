import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { Role, UserStatus } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';

const PASSWORD = 'Password@123';

interface User {
  id: string;
  token: string;
}
interface Req {
  id: string;
  status: string;
  adminNote: string;
  courseId: string | null;
}

describe('Admin tạo khóa và duyệt yêu cầu tạo khóa (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const emails: string[] = [];
  let admin: User;
  let teacher: User;
  let other: User;
  let student: User;

  const http = () => request(app.getHttpServer());
  const as = (u: User) => ({ Authorization: `Bearer ${u.token}` });

  async function createUser(role: Role): Promise<User> {
    const email = `creq-${randomUUID()}@e2e.local`;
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

  async function sendRequest(title = 'Khóa xin tạo') {
    const res = await http()
      .post('/api/manage/course-requests')
      .set(as(teacher))
      .send({ title, description: 'Mô tả', note: 'Tạo bị lỗi 500' })
      .expect(201);
    return res.body as Req;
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
    teacher = await createUser(Role.INSTRUCTOR);
    other = await createUser(Role.INSTRUCTOR);
    student = await createUser(Role.STUDENT);
  });

  afterAll(async () => {
    await prisma.course.deleteMany({
      where: { instructorId: { in: [teacher.id, other.id] } },
    });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it('admin tạo khóa đứng tên giảng viên được chọn; giảng viên đó soạn được', async () => {
    const res = await http()
      .post('/api/manage/courses')
      .set(as(admin))
      .send({ title: 'Khóa do admin tạo', instructorId: teacher.id })
      .expect(201);
    const course = res.body as { id: string; instructorId: string };
    expect(course.instructorId).toBe(teacher.id);
    await http()
      .post(`/api/manage/courses/${course.id}/chapters`)
      .set(as(teacher))
      .send({ title: 'Chương 1' })
      .expect(201);
    // Admin vẫn không soạn nội dung
    await http()
      .post(`/api/manage/courses/${course.id}/chapters`)
      .set(as(admin))
      .send({ title: 'Chương 2' })
      .expect(403);
  });

  it('admin tạo khóa phải chọn giảng viên đang hoạt động', async () => {
    await http()
      .post('/api/manage/courses')
      .set(as(admin))
      .send({ title: 'Thiếu giảng viên' })
      .expect(400);
    await http()
      .post('/api/manage/courses')
      .set(as(admin))
      .send({ title: 'Sai vai trò', instructorId: student.id })
      .expect(400);
    await prisma.user.update({
      where: { id: other.id },
      data: { status: UserStatus.DISABLED },
    });
    await http()
      .post('/api/manage/courses')
      .set(as(admin))
      .send({ title: 'Đã ngưng', instructorId: other.id })
      .expect(400);
    await prisma.user.update({
      where: { id: other.id },
      data: { status: UserStatus.ACTIVE },
    });
  });

  it('giảng viên gửi yêu cầu, admin duyệt thì có khóa nháp đứng tên người gửi', async () => {
    const req = await sendRequest();
    expect(req.status).toBe('PENDING');

    const mine = await http()
      .get('/api/manage/course-requests')
      .set(as(teacher))
      .expect(200);
    expect((mine.body as Req[]).map((r) => r.id)).toContain(req.id);
    const others = await http()
      .get('/api/manage/course-requests')
      .set(as(other))
      .expect(200);
    expect((others.body as Req[]).map((r) => r.id)).not.toContain(req.id);

    const approved = await http()
      .post(`/api/manage/course-requests/${req.id}/approve`)
      .set(as(admin))
      .expect(201);
    const body = approved.body as Req;
    expect(body.status).toBe('APPROVED');
    const course = await prisma.course.findUniqueOrThrow({
      where: { id: body.courseId! },
    });
    expect(course.instructorId).toBe(teacher.id);
    expect(course.published).toBe(false);

    // Duyệt lại hay từ chối sau khi đã duyệt đều bị chặn
    await http()
      .post(`/api/manage/course-requests/${req.id}/approve`)
      .set(as(admin))
      .expect(409);
    await http()
      .post(`/api/manage/course-requests/${req.id}/reject`)
      .set(as(admin))
      .send({})
      .expect(409);
  });

  it('admin từ chối kèm lý do, không tạo khóa', async () => {
    const req = await sendRequest('Khóa bị từ chối');
    const res = await http()
      .post(`/api/manage/course-requests/${req.id}/reject`)
      .set(as(admin))
      .send({ adminNote: 'Trùng khóa đã có' })
      .expect(201);
    const body = res.body as Req;
    expect(body.status).toBe('REJECTED');
    expect(body.adminNote).toBe('Trùng khóa đã có');
    expect(body.courseId).toBeNull();
  });

  it('chỉ giảng viên gửi được, chỉ admin duyệt được', async () => {
    const req = await sendRequest('Khóa kiểm quyền');
    await http()
      .post('/api/manage/course-requests')
      .set(as(admin))
      .send({ title: 'X' })
      .expect(403);
    await http()
      .post('/api/manage/course-requests')
      .set(as(student))
      .send({ title: 'X' })
      .expect(403);
    await http()
      .post(`/api/manage/course-requests/${req.id}/approve`)
      .set(as(teacher))
      .expect(403);
    await http()
      .post(`/api/manage/course-requests/${req.id}/reject`)
      .set(as(teacher))
      .send({})
      .expect(403);
  });
});
