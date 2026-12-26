import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { Workbook } from 'exceljs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { LessonType, Role } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { IMPORT_COLUMNS } from '../src/questions/excel-import';
import { setupApp } from '../src/setup-app';

const PASSWORD = 'Password@123';

interface User {
  id: string;
  token: string;
}
interface Topic {
  id: string;
  name: string;
  questionCount?: number;
}
interface Option {
  id: string;
  content: string;
  isCorrect: boolean;
}
interface Question {
  id: string;
  type: string;
  topic: { id: string; name: string };
  lesson: { id: string } | null;
  source: string;
  options: Option[];
}
interface ImportResult {
  created: number;
  createdTopics: string[];
  errors: { row: number; message: string }[];
}

describe('Question bank (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const emails: string[] = [];
  let instructor: User;
  let otherInstructor: User;
  let student: User;
  let courseId: string;
  let lessonId: string;

  const http = () => request(app.getHttpServer());
  const as = (u: User) => ({ Authorization: `Bearer ${u.token}` });

  async function createUser(role: Role): Promise<User> {
    const email = `qb-${randomUUID()}@e2e.local`;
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

  async function createTopic(name: string, cId = courseId) {
    const res = await http()
      .post(`/api/manage/courses/${cId}/topics`)
      .set(as(instructor))
      .send({ name })
      .expect(201);
    return res.body as Topic;
  }

  const single = (topicId: string, extra: object = {}) => ({
    topicId,
    type: 'SINGLE',
    difficulty: 'EASY',
    content: 'Thủ đô Việt Nam?',
    options: [
      { content: 'Hà Nội', isCorrect: true },
      { content: 'Huế', isCorrect: false },
    ],
    ...extra,
  });

  async function xlsx(rows: string[][]): Promise<Buffer> {
    const wb = new Workbook();
    const sheet = wb.addWorksheet('Câu hỏi');
    sheet.addRow([...IMPORT_COLUMNS]);
    rows.forEach((r) => sheet.addRow(r));
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  /** Dòng Excel: chủ đề, loại, độ khó, câu hỏi, A-F, đáp án đúng, giải thích */
  const excelRow = (
    topic: string,
    type: string,
    content: string,
    options: string[],
    answer: string,
  ) => [
    topic,
    type,
    'Dễ',
    content,
    ...Array.from({ length: 6 }, (_, i) => options[i] ?? ''),
    answer,
    '',
  ];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    instructor = await createUser(Role.INSTRUCTOR);
    otherInstructor = await createUser(Role.INSTRUCTOR);
    student = await createUser(Role.STUDENT);

    const course = await prisma.course.create({
      data: {
        slug: `qb-${randomUUID()}`,
        title: 'Ngân hàng câu hỏi',
        instructorId: instructor.id,
        chapters: {
          create: {
            title: 'C',
            position: 0,
            lessons: {
              create: { type: LessonType.READING, title: 'L', position: 0 },
            },
          },
        },
      },
      include: { chapters: { include: { lessons: true } } },
    });
    courseId = course.id;
    lessonId = course.chapters[0].lessons[0].id;
  });

  afterAll(async () => {
    await prisma.practiceAttempt.deleteMany({
      where: {
        course: { instructorId: { in: [instructor.id, otherInstructor.id] } },
      },
    });
    await prisma.course.deleteMany({
      where: { instructorId: { in: [instructor.id, otherInstructor.id] } },
    });
    await prisma.user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });

  it('chủ đề: không trùng tên, không xóa khi còn câu hỏi', async () => {
    const topic = await createTopic('Mảng');
    await http()
      .post(`/api/manage/courses/${courseId}/topics`)
      .set(as(instructor))
      .send({ name: 'Mảng' })
      .expect(409);

    await http()
      .post(`/api/manage/courses/${courseId}/questions`)
      .set(as(instructor))
      .send(single(topic.id))
      .expect(201);
    await http()
      .delete(`/api/manage/topics/${topic.id}`)
      .set(as(instructor))
      .expect(400);

    const empty = await createTopic('Chủ đề rỗng');
    await http()
      .delete(`/api/manage/topics/${empty.id}`)
      .set(as(instructor))
      .expect(204);
  });

  it('học viên và giảng viên khác không vào được ngân hàng câu hỏi', async () => {
    await http()
      .get(`/api/manage/courses/${courseId}/questions`)
      .set(as(student))
      .expect(403);
    await http()
      .get(`/api/manage/courses/${courseId}/questions`)
      .set(as(otherInstructor))
      .expect(403);
    await http()
      .post(`/api/manage/courses/${courseId}/topics`)
      .set(as(otherInstructor))
      .send({ name: 'X' })
      .expect(403);
  });

  it('kiểm tra đáp án theo loại câu hỏi', async () => {
    const topic = await createTopic(`Luật ${randomUUID()}`);
    const post = (body: object) =>
      http()
        .post(`/api/manage/courses/${courseId}/questions`)
        .set(as(instructor))
        .send(body);

    await post(
      single(topic.id, {
        options: [
          { content: 'A', isCorrect: true },
          { content: 'B', isCorrect: true },
        ],
      }),
    ).expect(400);
    await post(
      single(topic.id, {
        type: 'MULTIPLE',
        options: [
          { content: 'A', isCorrect: false },
          { content: 'B', isCorrect: false },
        ],
      }),
    ).expect(400);
    await post(
      single(topic.id, {
        type: 'TRUE_FALSE',
        options: [
          { content: 'Đúng', isCorrect: true },
          { content: 'Sai', isCorrect: false },
          { content: 'Không rõ', isCorrect: false },
        ],
      }),
    ).expect(400);
    await post(single(topic.id, { difficulty: 'IMPOSSIBLE' })).expect(400);
  });

  it('chủ đề và bài học phải cùng khóa học', async () => {
    const other = await prisma.course.create({
      data: {
        slug: `qb-other-${randomUUID()}`,
        title: 'Khác',
        instructorId: instructor.id,
      },
    });
    const otherTopic = await createTopic('Ngoài', other.id);
    const topic = await createTopic(`Trong ${randomUUID()}`);

    await http()
      .post(`/api/manage/courses/${courseId}/questions`)
      .set(as(instructor))
      .send(single(otherTopic.id))
      .expect(400);

    const ok = await http()
      .post(`/api/manage/courses/${courseId}/questions`)
      .set(as(instructor))
      .send(single(topic.id, { lessonId }))
      .expect(201);
    expect((ok.body as Question).lesson?.id).toBe(lessonId);
  });

  it('sửa phương án giữ id cũ, thêm mới và xóa phương án bị bỏ', async () => {
    const topic = await createTopic(`Sửa ${randomUUID()}`);
    const created = (
      await http()
        .post(`/api/manage/courses/${courseId}/questions`)
        .set(as(instructor))
        .send(
          single(topic.id, {
            options: [
              { content: 'Hà Nội', isCorrect: true },
              { content: 'Huế', isCorrect: false },
              { content: 'Vinh', isCorrect: false },
            ],
          }),
        )
        .expect(201)
    ).body as Question;
    const [hn, hue] = created.options;

    const updated = (
      await http()
        .patch(`/api/manage/questions/${created.id}`)
        .set(as(instructor))
        .send({
          options: [
            { id: hue.id, content: 'Huế (cố đô)', isCorrect: false },
            { id: hn.id, content: 'Hà Nội', isCorrect: true },
            { content: 'Đà Lạt', isCorrect: false },
          ],
        })
        .expect(200)
    ).body as Question;

    expect(updated.options.map((o) => o.content)).toEqual([
      'Huế (cố đô)',
      'Hà Nội',
      'Đà Lạt',
    ]);
    expect(updated.options[0].id).toBe(hue.id);
    expect(updated.options[1].id).toBe(hn.id);

    // Phương án của câu khác thì bị từ chối
    await http()
      .patch(`/api/manage/questions/${created.id}`)
      .set(as(instructor))
      .send({
        options: [
          { id: randomUUID(), content: 'X', isCorrect: true },
          { content: 'Y', isCorrect: false },
        ],
      })
      .expect(400);

    // Đổi sang nhiều đáp án mà không gửi phương án: vẫn hợp lệ (1 đáp án đúng)
    await http()
      .patch(`/api/manage/questions/${created.id}`)
      .set(as(instructor))
      .send({ type: 'MULTIPLE' })
      .expect(200);
  });

  it('lọc theo chủ đề, độ khó và tìm theo nội dung', async () => {
    const topic = await createTopic(`Lọc ${randomUUID()}`);
    const post = (extra: object) =>
      http()
        .post(`/api/manage/courses/${courseId}/questions`)
        .set(as(instructor))
        .send(single(topic.id, extra))
        .expect(201);
    await post({ content: 'Vòng lặp for', difficulty: 'EASY' });
    await post({ content: 'Vòng lặp while', difficulty: 'HARD' });
    await post({ content: 'Hàm đệ quy', difficulty: 'HARD' });

    const res = await http()
      .get(`/api/manage/courses/${courseId}/questions`)
      .query({ topicId: topic.id, difficulty: 'HARD', q: 'VÒNG LẶP' })
      .set(as(instructor))
      .expect(200);
    expect(res.body).toMatchObject({ total: 1 });
  });

  it('tìm câu hỏi không phụ thuộc cách đặt dấu', async () => {
    const code = randomUUID();
    const topic = await createTopic(`Dấu ${code}`);
    await http()
      .post(`/api/manage/courses/${courseId}/questions`)
      .set(as(instructor))
      .send(single(topic.id, { content: `Phản ứng hóa hợp ${code}` }))
      .expect(201);
    const search = async (q: string) =>
      (
        await http()
          .get(`/api/manage/courses/${courseId}/questions`)
          .query({ q })
          .set(as(instructor))
          .expect(200)
      ).body as { total: number };
    expect((await search(`hoá hợp ${code}`)).total).toBe(1);
    expect((await search(randomUUID())).total).toBe(0);
  });

  it('tải được file mẫu .xlsx', async () => {
    const res = await http()
      .get('/api/manage/questions/import-template')
      .set(as(instructor))
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const wb = new Workbook();
    await wb.xlsx.load(res.body as ArrayBuffer);
    expect(wb.worksheets[0].getRow(1).getCell(1).value).toBe('Chủ đề');
  });

  it('import Excel: có dòng lỗi thì không nhập gì và báo đúng số dòng', async () => {
    const before = await prisma.question.count({ where: { courseId } });
    const file = await xlsx([
      excelRow('Import lỗi', '1 đáp án', 'Câu đúng', ['A1', 'B1'], 'A'),
      excelRow('Import lỗi', '1 đáp án', 'Câu sai', ['A2', 'B2'], 'A,B'),
      [],
      excelRow('Import lỗi', 'tự luận', 'Câu sai 2', ['A3', 'B3'], 'A'),
    ]);
    const res = await http()
      .post(`/api/manage/courses/${courseId}/questions/import`)
      .set(as(instructor))
      .attach('file', file, 'cau-hoi.xlsx')
      .expect(201);
    const body = res.body as ImportResult;
    expect(body.created).toBe(0);
    expect(body.errors.map((e) => e.row)).toEqual([3, 5]);
    expect(await prisma.question.count({ where: { courseId } })).toBe(before);
    expect(
      await prisma.topic.count({ where: { courseId, name: 'Import lỗi' } }),
    ).toBe(0);
  });

  it('import Excel hợp lệ: tạo câu hỏi, tự tạo chủ đề mới, khớp chủ đề cũ', async () => {
    await createTopic('Có sẵn');
    const topicName = `Mới ${randomUUID().slice(0, 8)}`;
    const file = await xlsx([
      excelRow('có sẵn', '1 đáp án', 'Câu 1', ['A', 'B', 'C'], 'B'),
      excelRow(topicName, 'Nhiều đáp án', 'Câu 2', ['A', 'B', 'C'], 'A, C'),
      excelRow(topicName, 'Đúng/Sai', 'Câu 3', [], 'Đúng'),
    ]);
    const res = await http()
      .post(`/api/manage/courses/${courseId}/questions/import`)
      .set(as(instructor))
      .attach('file', file, 'cau-hoi.xlsx')
      .expect(201);
    expect(res.body).toEqual({
      created: 3,
      createdTopics: [topicName],
      errors: [],
    });

    const topics = (
      await http()
        .get(`/api/manage/courses/${courseId}/topics`)
        .set(as(instructor))
        .expect(200)
    ).body as Topic[];
    expect(topics.find((t) => t.name === 'Có sẵn')?.questionCount).toBe(1);
    expect(topics.find((t) => t.name === topicName)?.questionCount).toBe(2);

    const tf = await prisma.question.findFirstOrThrow({
      where: { courseId, content: 'Câu 3' },
      include: { options: { orderBy: { position: 'asc' } } },
    });
    expect(tf.source).toBe('IMPORT');
    expect(tf.options.map((o) => [o.content, o.isCorrect])).toEqual([
      ['Đúng', true],
      ['Sai', false],
    ]);
  });

  it('import từ chối file không phải .xlsx hoặc hỏng', async () => {
    await http()
      .post(`/api/manage/courses/${courseId}/questions/import`)
      .set(as(instructor))
      .attach('file', Buffer.from('a,b'), 'cau-hoi.csv')
      .expect(400);
    await http()
      .post(`/api/manage/courses/${courseId}/questions/import`)
      .set(as(instructor))
      .attach('file', Buffer.from('không phải excel'), 'cau-hoi.xlsx')
      .expect(400);
  });

  it('xóa khóa học là xóa mềm: chủ đề và câu hỏi còn nguyên', async () => {
    const course = await prisma.course.create({
      data: {
        slug: `qb-del-${randomUUID()}`,
        title: 'Xóa',
        instructorId: instructor.id,
      },
    });
    const topic = await createTopic('T', course.id);
    await http()
      .post(`/api/manage/courses/${course.id}/questions`)
      .set(as(instructor))
      .send(single(topic.id))
      .expect(201);

    const admin = await createUser(Role.ADMIN);
    await prisma.course.update({
      where: { id: course.id },
      data: { deleteRequestedAt: new Date() },
    });
    await http()
      .delete(`/api/manage/courses/${course.id}`)
      .set(as(admin))
      .expect(204);
    expect(await prisma.topic.count({ where: { courseId: course.id } })).toBe(
      1,
    );
  });

  describe('câu đã dùng', () => {
    const remove = (id: string) =>
      http().delete(`/api/manage/questions/${id}`).set(as(instructor));
    const addQuestion = async (topicId: string) =>
      (
        await http()
          .post(`/api/manage/courses/${courseId}/questions`)
          .set(as(instructor))
          .send(single(topicId))
          .expect(201)
      ).body as Question;
    const practised = (questionId: string, cId = courseId) =>
      prisma.practiceAttempt.create({
        data: {
          userId: student.id,
          courseId: cId,
          mode: 'TOPIC',
          title: 'Ôn',
          totalCount: 1,
          answers: {
            create: {
              questionId,
              position: 0,
              optionOrder: [],
              isCorrect: false,
              answeredAt: new Date(),
            },
          },
        },
      });

    it('đã có lượt ôn hoặc nằm trong bài thi: xóa trả 409, gợi ý lưu trữ; lịch sử làm bài còn nguyên', async () => {
      const topic = await createTopic('Đã dùng');
      const [answered, examined, unused] = [
        await addQuestion(topic.id),
        await addQuestion(topic.id),
        await addQuestion(topic.id),
      ];
      await practised(answered.id);
      await prisma.exam.create({
        data: {
          courseId,
          createdById: instructor.id,
          title: 'Đã thi',
          opensAt: new Date(Date.now() - 7_200_000),
          closesAt: new Date(Date.now() - 3_600_000),
          durationSec: 600,
          candidates: {
            create: {
              userId: student.id,
              attempt: {
                create: {
                  status: 'GRADED',
                  deadlineAt: new Date(Date.now() - 3_600_000),
                  totalCount: 1,
                  questions: {
                    create: {
                      position: 0,
                      questionId: examined.id,
                      snapshot: {},
                    },
                  },
                },
              },
            },
          },
        },
      });

      for (const q of [answered, examined]) {
        const res = await remove(q.id).expect(409);
        expect(res.body).toMatchObject({ code: 'QUESTION_IN_USE' });
        expect((res.body as { message: string }).message).toContain('ARCHIVED');
      }
      expect(
        await prisma.practiceAnswer.count({
          where: { questionId: answered.id },
        }),
      ).toBe(1);
      // Lớp chặn cuối ở DB, kể cả khi code nào đó xóa thẳng
      await expect(
        prisma.question.delete({ where: { id: answered.id } }),
      ).rejects.toMatchObject({ code: 'P2003' });

      await http()
        .patch(`/api/manage/questions/${answered.id}`)
        .set(as(instructor))
        .send({ status: 'ARCHIVED' })
        .expect(200);
      await remove(unused.id).expect(204);
    });

    it('nằm trong đề cố định của kỳ thi chưa đóng: xóa trả 409 QUESTION_IN_EXAM; kỳ thi đã đóng thì xóa được', async () => {
      const topic = await createTopic('Đề cố định');
      const inLive = await addQuestion(topic.id);
      const inClosed = await addQuestion(topic.id);
      const fixedExam = (closesAt: Date, questionId: string) =>
        prisma.exam.create({
          data: {
            courseId,
            createdById: instructor.id,
            title: 'Đề cố định',
            opensAt: new Date(Date.now() - 7_200_000),
            closesAt,
            durationSec: 600,
            questionIds: [questionId],
          },
        });
      await fixedExam(new Date(Date.now() + 3_600_000), inLive.id);
      await fixedExam(new Date(Date.now() - 3_600_000), inClosed.id);

      const res = await remove(inLive.id).expect(409);
      expect(res.body).toMatchObject({ code: 'QUESTION_IN_EXAM' });
      await remove(inClosed.id).expect(204);
    });

    it('khóa học đã có lượt ôn (chưa có bài thi) admin xóa được, lượt ôn còn nguyên', async () => {
      const course = await prisma.course.create({
        data: {
          slug: `qb-used-${randomUUID()}`,
          title: 'Đã ôn',
          instructorId: instructor.id,
        },
      });
      const topic = await createTopic('T', course.id);
      const q = await http()
        .post(`/api/manage/courses/${course.id}/questions`)
        .set(as(instructor))
        .send(single(topic.id))
        .expect(201);
      await practised((q.body as Question).id, course.id);

      const admin = await createUser(Role.ADMIN);
      await prisma.course.update({
        where: { id: course.id },
        data: { deleteRequestedAt: new Date() },
      });
      await http()
        .delete(`/api/manage/courses/${course.id}`)
        .set(as(admin))
        .expect(204);
      expect(
        await prisma.practiceAttempt.count({ where: { courseId: course.id } }),
      ).toBe(1);
    });
  });

  it('kỳ thi đã công bố, chưa đóng: không cho thao tác làm kho thiếu câu, báo tên kỳ thi', async () => {
    const topic = await createTopic('Vào đề thi');
    const other = await createTopic('Chủ đề khác');
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const res = await http()
        .post(`/api/manage/courses/${courseId}/questions`)
        .set(as(instructor))
        .send(single(topic.id))
        .expect(201);
      ids.push((res.body as Question).id);
    }
    const remove = (id: string) =>
      http().delete(`/api/manage/questions/${id}`).set(as(instructor));
    const patch = (id: string, body: object) =>
      http()
        .patch(`/api/manage/questions/${id}`)
        .set(as(instructor))
        .send(body);
    const exam = await prisma.exam.create({
      data: {
        courseId,
        createdById: instructor.id,
        title: 'Cuối kỳ HK1',
        status: 'PUBLISHED',
        opensAt: new Date(Date.now() + 3_600_000),
        closesAt: new Date(Date.now() + 7_200_000),
        durationSec: 600,
        rules: {
          create: { topicId: topic.id, difficulty: 'EASY', count: 2 },
        },
      },
    });

    // Còn dư câu: bỏ bớt được
    await remove(ids[0]).expect(204);

    const blocked = [
      () => remove(ids[1]),
      () => patch(ids[1], { status: 'ARCHIVED' }),
      () => patch(ids[1], { status: 'DRAFT' }),
      () => patch(ids[1], { difficulty: 'HARD' }),
      () => patch(ids[1], { topicId: other.id }),
    ];
    for (const call of blocked) {
      const res = await call().expect(409);
      expect((res.body as { message: string }).message).toContain(
        '"Cuối kỳ HK1"',
      );
    }
    expect(
      await prisma.question.findUniqueOrThrow({ where: { id: ids[1] } }),
    ).toMatchObject({
      topicId: topic.id,
      difficulty: 'EASY',
      status: 'ACTIVE',
    });
    // Sửa nội dung, gửi lại đúng giá trị cũ: không làm giảm kho nên vẫn được
    await patch(ids[1], {
      content: 'Thủ đô nước ta?',
      topicId: topic.id,
      difficulty: 'EASY',
      status: 'ACTIVE',
    }).expect(200);

    // Kỳ thi nháp hoặc đã đóng không giữ câu
    await prisma.exam.update({
      where: { id: exam.id },
      data: { status: 'DRAFT' },
    });
    await patch(ids[1], { status: 'ARCHIVED' }).expect(200);
    await prisma.exam.update({
      where: { id: exam.id },
      data: {
        status: 'PUBLISHED',
        opensAt: new Date(Date.now() - 7_200_000),
        closesAt: new Date(Date.now() - 1000),
      },
    });
    await remove(ids[2]).expect(204);
  });
});
