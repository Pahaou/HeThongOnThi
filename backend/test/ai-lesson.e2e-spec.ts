import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AI_CLIENT } from '../src/ai/ai-client';
import { AppModule } from '../src/app.module';
import { AiFeature, LessonType, Role } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';
import { FakeAi } from './fake-ai';

const PASSWORD = 'Password@123';

describe('AI soạn nháp bài học (e2e, AI giả)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const fake = new FakeAi();
  const emails: string[] = [];
  let instructor: { id: string; token: string };
  let other: { id: string; token: string };
  let student: { id: string; token: string };
  let courseId: string;

  const http = () => request(app.getHttpServer());

  async function createUser(role: Role) {
    const email = `ai-lesson-${randomUUID()}@e2e.local`;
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

  const draft = (
    fields: Record<string, string>,
    u = instructor,
    file?: { buffer: Buffer; name: string },
  ) => {
    const req = http()
      .post(`/api/manage/courses/${courseId}/ai/draft-lesson`)
      .set('Authorization', `Bearer ${u.token}`);
    for (const [k, v] of Object.entries(fields)) void req.field(k, v);
    if (file) void req.attach('file', file.buffer, file.name);
    return req;
  };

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
    other = await createUser(Role.INSTRUCTOR);
    student = await createUser(Role.STUDENT);
    const course = await prisma.course.create({
      data: {
        slug: `ai-lesson-${randomUUID()}`,
        title: 'Toán 8 e2e',
        level: 'THCS',
        instructorId: instructor.id,
        chapters: {
          create: {
            title: 'Chương 1: Đa thức',
            position: 0,
            lessons: {
              create: {
                type: LessonType.READING,
                title: 'Đơn thức',
                position: 0,
              },
            },
          },
        },
      },
    });
    courseId = course.id;
  });

  afterAll(async () => {
    await prisma.course.deleteMany({ where: { id: courseId } });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it('trả về nháp Markdown, gửi AI tiêu đề bài, cấp học và dàn bài khóa', async () => {
    fake.text.DRAFT_LESSON =
      '\n## 1. Hằng đẳng thức\n\n(a + b)² = a² + 2ab + b²\n';
    const res = await draft({
      title: 'Hằng đẳng thức đáng nhớ',
      notes: 'Có 3 ví dụ',
    }).expect(200);
    expect(res.body).toEqual({
      content: '## 1. Hằng đẳng thức\n\n(a + b)² = a² + 2ab + b²',
    });
    const prompt = fake.last.DRAFT_LESSON!.prompt;
    expect(prompt).toContain('Hằng đẳng thức đáng nhớ');
    expect(prompt).toContain('Trung học cơ sở');
    expect(prompt).toContain('Chương 1: Đa thức: Đơn thức');
    expect(prompt).toContain('Có 3 ví dụ');

    // Không lưu gì vào khóa học: vẫn chỉ có bài cũ
    expect(
      await prisma.lesson.count({ where: { chapter: { courseId } } }),
    ).toBe(1);

    // Bản nháp bị bọc trong ```markdown thì bỏ khung, giữ khối code bên trong
    fake.text.DRAFT_LESSON =
      '```markdown\n## Ví dụ\n\n```\nx = 1\n```\n```\n```';
    const fenced = await draft({ title: 'Bài 2' }).expect(200);
    expect(fenced.body).toEqual({ content: '## Ví dụ\n\n```\nx = 1\n```' });
    const used = await prisma.aiUsage.count({
      where: { userId: instructor.id, feature: AiFeature.DRAFT_LESSON },
    });
    expect(used).toBe(2);
  });

  it('dùng tài liệu tải lên; chỉ nhận .pdf, .txt, .md', async () => {
    await draft({ title: 'Bài 2' }, instructor, {
      buffer: Buffer.from('Tài liệu: phân tích đa thức thành nhân tử'),
      name: 'tai-lieu.txt',
    }).expect(200);
    expect(fake.last.DRAFT_LESSON!.prompt).toContain(
      'phân tích đa thức thành nhân tử',
    );
    await draft({ title: 'Bài 2' }, instructor, {
      buffer: Buffer.from('x'),
      name: 'tai-lieu.docx',
    }).expect(400);
  });

  it('chỉ giảng viên của khóa dùng được; thiếu tiêu đề thì báo lỗi', async () => {
    await draft({ title: 'X' }, student).expect(403);
    await draft({ title: 'X' }, other).expect(403);
    await draft({ title: '' }).expect(400);
  });

  it('AI lỗi thì báo 503 để giảng viên tự soạn', async () => {
    fake.failing = true;
    try {
      const res = await draft({ title: 'Bài 3' }).expect(503);
      expect((res.body as { message: string }).message).toContain(
        'tự soạn nội dung bài',
      );
    } finally {
      fake.failing = false;
    }
  });
});
