import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { LessonType, OrderStatus, Role } from '../src/generated/prisma/client';
import { signParams, validSignature } from '../src/payments/vnpay';
import { PrismaService } from '../src/prisma/prisma.service';
import { setupApp } from '../src/setup-app';

const PASSWORD = 'Password@123';
const SECRET = 'e2e-hash-secret';
process.env.VNPAY_TMN_CODE = 'E2ETEST1';
process.env.VNPAY_HASH_SECRET = SECRET;

interface User {
  id: string;
  token: string;
}

/** Tham số IPN theo tài liệu VNPay, ký bằng hash secret */
function ipnParams(
  orderCode: number,
  amountVnd: number,
  opts: { secret?: string; status?: string } = {},
) {
  const params: Record<string, string> = {
    vnp_Amount: String(amountVnd * 100),
    vnp_BankCode: 'NCB',
    vnp_BankTranNo: 'VNP14000000',
    vnp_CardType: 'ATM',
    vnp_OrderInfo: `Thanh toan don HT${orderCode}`,
    vnp_PayDate: '20261218100500',
    vnp_ResponseCode: opts.status ?? '00',
    vnp_TmnCode: 'E2ETEST1',
    vnp_TransactionNo: '14000000',
    vnp_TransactionStatus: opts.status ?? '00',
    vnp_TxnRef: String(orderCode),
  };
  params.vnp_SecureHash = signParams(params, opts.secret ?? SECRET);
  return params;
}

describe('Thanh toán khóa học qua VNPay (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const emails: string[] = [];
  let teacher: User;
  let admin: User;
  let lastUrl: URL;

  const http = () => request(app.getHttpServer());
  const as = (u: User) => ({ Authorization: `Bearer ${u.token}` });
  /** VNPay gọi IPN bằng GET; luôn HTTP 200, kết quả nằm ở RspCode */
  const sendIpn = async (params: Record<string, string>) => {
    const res = await http()
      .get('/api/payments/vnpay/ipn')
      .query(params)
      .expect(200);
    return (res.body as { RspCode: string }).RspCode;
  };

  async function createUser(role: Role): Promise<User> {
    const email = `pay-${randomUUID()}@e2e.local`;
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

  async function createCourse(price: number) {
    const course = await prisma.course.create({
      data: {
        slug: `pay-${randomUUID()}`,
        title: 'Khóa nâng cao',
        instructorId: teacher.id,
        published: true,
        price,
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
      include: { chapters: { include: { lessons: true } } },
    });
    return {
      id: course.id,
      slug: course.slug,
      lessonId: course.chapters[0].lessons[0].id,
    };
  }

  /** Học viên mua khóa: trả đơn vừa tạo, URL VNPay để ở lastUrl */
  async function checkout(student: User, courseId: string) {
    const res = await http()
      .post(`/api/courses/${courseId}/checkout`)
      .set(as(student))
      .expect(201);
    lastUrl = new URL((res.body as { checkoutUrl: string }).checkoutUrl);
    return prisma.order.findFirstOrThrow({
      where: { userId: student.id, courseId },
      orderBy: { createdAt: 'desc' },
    });
  }

  const enrolled = (userId: string, courseId: string) =>
    prisma.enrollment.count({ where: { userId, courseId } });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    teacher = await createUser(Role.INSTRUCTOR);
    admin = await createUser(Role.ADMIN);
  });

  afterAll(async () => {
    const users = await prisma.user.findMany({
      where: { email: { in: emails } },
      select: { id: true },
    });
    const ids = users.map((u) => u.id);
    await prisma.order.deleteMany({ where: { userId: { in: ids } } });
    await prisma.course.deleteMany({ where: { instructorId: teacher.id } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await app.close();
  });

  it('ghi danh khóa có phí khi chưa trả tiền: 402, bài học và ôn tập vẫn bị chặn', async () => {
    const student = await createUser(Role.STUDENT);
    const c = await createCourse(199_000);
    await http()
      .post(`/api/courses/${c.id}/enroll`)
      .set(as(student))
      .expect(402);
    // Có đơn nhưng chưa trả cũng vậy
    await checkout(student, c.id);
    await http()
      .post(`/api/courses/${c.id}/enroll`)
      .set(as(student))
      .expect(402);
    await http().get(`/api/lessons/${c.lessonId}`).set(as(student)).expect(403);
    await http()
      .get(`/api/courses/${c.id}/practice-options`)
      .set(as(student))
      .expect(403);
    expect(await enrolled(student.id, c.id)).toBe(0);
  });

  it('URL thanh toán: sandbox VNPay, số tiền nhân 100, chữ ký đúng', async () => {
    const student = await createUser(Role.STUDENT);
    const c = await createCourse(199_000);
    const order = await checkout(student, c.id);
    expect(order).toMatchObject({
      amount: 199_000,
      status: OrderStatus.PENDING,
    });
    expect(lastUrl.origin + lastUrl.pathname).toBe(
      'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
    );
    const params = Object.fromEntries(lastUrl.searchParams);
    expect(params).toMatchObject({
      vnp_TmnCode: 'E2ETEST1',
      vnp_Amount: '19900000',
      vnp_TxnRef: String(order.orderCode),
      vnp_OrderInfo: `Thanh toan don HT${order.orderCode}`,
    });
    expect(params.vnp_ReturnUrl).toMatch(
      new RegExp(`/courses/${c.slug}\\?payment=return$`),
    );
    expect(validSignature(params, SECRET)).toBe(true);
  });

  it('IPN sai chữ ký: RspCode 97, đơn vẫn chờ, không ghi danh', async () => {
    const student = await createUser(Role.STUDENT);
    const c = await createCourse(199_000);
    const order = await checkout(student, c.id);

    expect(
      await sendIpn(ipnParams(order.orderCode, 199_000, { secret: 'sai' })),
    ).toBe('97');
    // Đổi số tiền sau khi ký
    const tampered = ipnParams(order.orderCode, 2_000);
    tampered.vnp_Amount = '19900000';
    expect(await sendIpn(tampered)).toBe('97');
    // Thiếu chữ ký
    const unsigned = ipnParams(order.orderCode, 199_000);
    delete unsigned.vnp_SecureHash;
    expect(await sendIpn(unsigned)).toBe('97');

    const after = await prisma.order.findUniqueOrThrow({
      where: { id: order.id },
    });
    expect(after.status).toBe(OrderStatus.PENDING);
    expect(await enrolled(student.id, c.id)).toBe(0);
  });

  it('IPN hợp lệ gọi lặp: lần sau trả 02, đúng một ghi danh, paidAt không đổi', async () => {
    const student = await createUser(Role.STUDENT);
    const c = await createCourse(199_000);
    const order = await checkout(student, c.id);
    const params = ipnParams(order.orderCode, 199_000);

    expect(await sendIpn(params)).toBe('00');
    const paid = await prisma.order.findUniqueOrThrow({
      where: { id: order.id },
    });
    expect(paid).toMatchObject({
      status: OrderStatus.PAID,
      reference: '14000000',
    });
    expect(paid.paidAt).not.toBeNull();

    expect(await sendIpn(params)).toBe('02');
    const codes = await Promise.all(
      Array.from({ length: 5 }, () => sendIpn(params)),
    );
    expect(codes).toEqual(['02', '02', '02', '02', '02']);

    const again = await prisma.order.findUniqueOrThrow({
      where: { id: order.id },
    });
    expect(again.paidAt).toEqual(paid.paidAt);
    expect(await enrolled(student.id, c.id)).toBe(1);
    await http().get(`/api/lessons/${c.lessonId}`).set(as(student)).expect(200);
    // Đã trả thì gọi enroll cũng được, không tạo thêm
    await http()
      .post(`/api/courses/${c.id}/enroll`)
      .set(as(student))
      .expect(201);
    expect(await enrolled(student.id, c.id)).toBe(1);
  });

  it('IPN cùng lúc ngay lần đầu: một lần 00, còn lại 02, đúng một ghi danh', async () => {
    const student = await createUser(Role.STUDENT);
    const c = await createCourse(199_000);
    const order = await checkout(student, c.id);
    const params = ipnParams(order.orderCode, 199_000);
    const codes = await Promise.all(
      Array.from({ length: 5 }, () => sendIpn(params)),
    );
    expect(codes.filter((x) => x === '00')).toHaveLength(1);
    expect(codes.filter((x) => x === '02')).toHaveLength(4);
    expect(await enrolled(student.id, c.id)).toBe(1);
  });

  it('bấm mua hai lần liên tiếp: dùng lại đơn chờ còn hạn, không tạo đơn mới', async () => {
    const student = await createUser(Role.STUDENT);
    const c = await createCourse(199_000);
    const first = await checkout(student, c.id);
    const firstRef = lastUrl.searchParams.get('vnp_TxnRef');
    const second = await checkout(student, c.id);
    expect(second.id).toBe(first.id);
    expect(lastUrl.searchParams.get('vnp_TxnRef')).toBe(firstRef);
    expect(
      await prisma.order.count({
        where: { userId: student.id, courseId: c.id },
      }),
    ).toBe(1);
  });

  it('hai đơn của cùng học viên cho cùng khóa đều được trả: chỉ một đơn PAID, đơn sau trả 02', async () => {
    const student = await createUser(Role.STUDENT);
    const c = await createCourse(199_000);
    const first = await checkout(student, c.id);
    // Đơn đầu hết hạn trên hệ thống nhưng khách vẫn trả xong ở VNPay
    await prisma.order.update({
      where: { id: first.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    const second = await checkout(student, c.id);
    expect(second.id).not.toBe(first.id);

    const warn = jest.spyOn(Logger.prototype, 'warn');
    const codes = await Promise.all([
      sendIpn(ipnParams(first.orderCode, 199_000)),
      sendIpn(ipnParams(second.orderCode, 199_000)),
    ]);
    expect(codes.sort()).toEqual(['00', '02']);
    const pending = await prisma.order.findFirstOrThrow({
      where: {
        userId: student.id,
        courseId: c.id,
        status: OrderStatus.PENDING,
      },
    });
    // Đơn bị chặn được ghi cảnh báo kèm mã đơn để hoàn tiền tay
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining(String(pending.orderCode)),
    );
    warn.mockRestore();
    expect(
      await prisma.order.count({
        where: { userId: student.id, courseId: c.id, status: OrderStatus.PAID },
      }),
    ).toBe(1);
    expect(await enrolled(student.id, c.id)).toBe(1);
  });

  it('đúng chữ ký nhưng đơn lạ, sai số tiền hoặc giao dịch thất bại: không ghi danh', async () => {
    const student = await createUser(Role.STUDENT);
    const c = await createCourse(199_000);
    const order = await checkout(student, c.id);

    expect(await sendIpn(ipnParams(123, 3000))).toBe('01');
    expect(await sendIpn(ipnParams(order.orderCode, 2_000))).toBe('04');
    // Khách hủy (24): VNPay coi là đã báo xong, đơn vẫn chờ
    expect(
      await sendIpn(ipnParams(order.orderCode, 199_000, { status: '24' })),
    ).toBe('00');

    const after = await prisma.order.findUniqueOrThrow({
      where: { id: order.id },
    });
    expect(after.status).toBe(OrderStatus.PENDING);
    expect(await enrolled(student.id, c.id)).toBe(0);
  });

  it('khóa miễn phí ghi danh như cũ; người ghi danh trước khi khóa có giá vẫn học được', async () => {
    const student = await createUser(Role.STUDENT);
    const c = await createCourse(0);
    await http()
      .post(`/api/courses/${c.id}/enroll`)
      .set(as(student))
      .expect(201);
    await http()
      .post(`/api/courses/${c.id}/checkout`)
      .set(as(student))
      .expect(400);
    await prisma.course.update({
      where: { id: c.id },
      data: { price: 99_000 },
    });
    await http()
      .post(`/api/courses/${c.id}/enroll`)
      .set(as(student))
      .expect(201);
    await http().get(`/api/lessons/${c.lessonId}`).set(as(student)).expect(200);
    await http()
      .post(`/api/courses/${c.id}/checkout`)
      .set(as(student))
      .expect(409);
  });

  it('giá: giảng viên đặt 0 hoặc 2.000–10.000.000; admin không đặt được', async () => {
    const c = await createCourse(0);
    await prisma.course.update({
      where: { id: c.id },
      data: { published: false },
    });
    const setPrice = (u: User, price: number) =>
      http().patch(`/api/manage/courses/${c.id}`).set(as(u)).send({ price });
    await setPrice(teacher, 1_000).expect(400);
    await setPrice(teacher, 10_000_001).expect(400);
    await setPrice(teacher, 2_000).expect(200);
    await setPrice(teacher, 0).expect(200);
    await setPrice(admin, 50_000).expect(403);
  });

  it('khóa có đơn, kể cả đơn chờ đã hết hạn, không xóa được và đơn được giữ lại', async () => {
    const student = await createUser(Role.STUDENT);
    const c = await createCourse(199_000);
    const order = await checkout(student, c.id);
    await prisma.order.update({
      where: { id: order.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    await prisma.course.update({
      where: { id: c.id },
      data: { deleteRequestedAt: new Date() },
    });
    await http()
      .delete(`/api/manage/courses/${c.id}`)
      .set(as(admin))
      .expect(409);
    expect(await prisma.order.count({ where: { id: order.id } })).toBe(1);
  });

  it('khóa đã có người mua không xóa được', async () => {
    const student = await createUser(Role.STUDENT);
    const c = await createCourse(199_000);
    const order = await checkout(student, c.id);
    expect(await sendIpn(ipnParams(order.orderCode, 199_000))).toBe('00');
    await http()
      .post(`/api/manage/courses/${c.id}/delete-request`)
      .set(as(teacher))
      .expect(409);
    await prisma.course.update({
      where: { id: c.id },
      data: { deleteRequestedAt: new Date() },
    });
    await http()
      .delete(`/api/manage/courses/${c.id}`)
      .set(as(admin))
      .expect(409);
    expect(await prisma.course.count({ where: { id: c.id } })).toBe(1);
  });
});
