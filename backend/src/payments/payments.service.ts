import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomInt } from 'node:crypto';
import type { JwtPayload } from '../auth/auth.types';
import { canManageCourse } from '../courses/course-access';
import { OrderStatus, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { paymentUrl, validSignature, VNPAY_SANDBOX_URL } from './vnpay';

const ORDER_TTL_MS = 15 * 60_000;

/** Phản hồi IPN theo quy ước của VNPay (luôn HTTP 200) */
const RSP = {
  ok: { RspCode: '00', Message: 'Confirm Success' },
  notFound: { RspCode: '01', Message: 'Order not found' },
  confirmed: { RspCode: '02', Message: 'Order already confirmed' },
  badAmount: { RspCode: '04', Message: 'Invalid amount' },
  badSignature: { RspCode: '97', Message: 'Invalid signature' },
  error: { RspCode: '99', Message: 'Unknown error' },
};

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async checkout(user: JwtPayload, courseId: string, ip: string) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
    });
    if (!course || !course.published) {
      throw new NotFoundException('Không tìm thấy khóa học');
    }
    if (course.price === 0) {
      throw new BadRequestException(
        'Khóa học miễn phí, hãy ghi danh trực tiếp',
      );
    }
    if (canManageCourse(course, user)) {
      throw new BadRequestException('Bạn là giảng viên của khóa học này');
    }
    const enrolled = await this.prisma.enrollment.count({
      where: { userId: user.sub, courseId },
    });
    if (enrolled) throw new ConflictException('Bạn đã ghi danh khóa học này');
    const tmnCode = this.config.get<string>('VNPAY_TMN_CODE');
    const secret = this.config.get<string>('VNPAY_HASH_SECRET');
    if (!tmnCode || !secret) {
      throw new ServiceUnavailableException('Chưa bật thanh toán VNPay');
    }

    // Bấm mua lại khi đơn chờ còn hạn và cùng giá: dùng lại đơn đó, không tạo đơn thứ hai
    const order =
      (await this.prisma.order.findFirst({
        where: {
          userId: user.sub,
          courseId,
          status: OrderStatus.PENDING,
          amount: course.price,
          expiresAt: { gt: new Date() },
        },
        orderBy: { createdAt: 'desc' },
      })) ?? (await this.createOrder(user.sub, courseId, course.price));
    const origin = (
      this.config.get<string>('CORS_ORIGIN') ?? 'http://localhost:5173'
    )
      .split(',')[0]
      .trim();
    const checkoutUrl = paymentUrl({
      baseUrl: this.config.get<string>('VNPAY_URL') || VNPAY_SANDBOX_URL,
      tmnCode,
      secret,
      amount: order.amount,
      txnRef: String(order.orderCode),
      orderInfo: `Thanh toan don HT${order.orderCode}`,
      returnUrl: `${origin}/courses/${encodeURIComponent(course.slug)}?payment=return`,
      ipAddr: ipv4(ip),
      createdAt: order.createdAt,
      expiresAt: order.expiresAt,
    });
    return { checkoutUrl };
  }

  /** Mã đơn ngẫu nhiên 7 chữ số (vnp_TxnRef); trùng (hiếm) thì thử lại */
  private async createOrder(userId: string, courseId: string, amount: number) {
    for (let i = 0; ; i++) {
      try {
        return await this.prisma.order.create({
          data: {
            orderCode: randomInt(1_000_000, 10_000_000),
            userId,
            courseId,
            amount,
            expiresAt: new Date(Date.now() + ORDER_TTL_MS),
          },
        });
      } catch (e) {
        const duplicate =
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === 'P2002';
        if (!duplicate || i >= 4) throw e;
      }
    }
  }

  /**
   * IPN của VNPay. Chỉ tin dữ liệu khi chữ ký đúng; gọi lặp hoặc gọi cùng lúc
   * chỉ ghi danh một lần nhờ lệnh cập nhật có điều kiện PENDING → PAID.
   * Không ghi log toàn bộ tham số IPN.
   */
  async ipn(query: Record<string, unknown>) {
    const secret = this.config.get<string>('VNPAY_HASH_SECRET');
    if (!secret) return RSP.error;
    const params = Object.fromEntries(
      Object.entries(query).filter(
        (e): e is [string, string] => typeof e[1] === 'string',
      ),
    );
    if (!validSignature(params, secret)) return RSP.badSignature;

    const orderCode = Number(params.vnp_TxnRef);
    const order = Number.isInteger(orderCode)
      ? await this.prisma.order.findUnique({ where: { orderCode } })
      : null;
    if (!order) return this.mismatch(orderCode, RSP.notFound);
    if (Number(params.vnp_Amount) !== order.amount * 100) {
      return this.mismatch(orderCode, RSP.badAmount);
    }
    if (order.status === OrderStatus.PAID) return RSP.confirmed;
    if (
      params.vnp_ResponseCode !== '00' ||
      params.vnp_TransactionStatus !== '00'
    ) {
      // Khách hủy hoặc thẻ lỗi: báo VNPay đã nhận, đơn vẫn chờ
      return RSP.ok;
    }

    let paid: boolean;
    try {
      paid = await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.order.updateMany({
          where: { id: order.id, status: OrderStatus.PENDING },
          data: {
            status: OrderStatus.PAID,
            paidAt: new Date(),
            reference: params.vnp_TransactionNo ?? null,
          },
        });
        if (count === 0) return false; // lần gọi khác vừa xử lý xong
        await tx.enrollment.upsert({
          where: {
            userId_courseId: { userId: order.userId, courseId: order.courseId },
          },
          update: {},
          create: { userId: order.userId, courseId: order.courseId },
        });
        return true;
      });
    } catch (e) {
      // Chỉ mục orders_one_paid: học viên đã có đơn PAID khác cho khóa này (trả hai lần).
      // Giữ đơn này ở PENDING, trả 02 để VNPay dừng gọi lại; hoàn tiền làm tay qua API refund.
      const paidElsewhere =
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002' &&
        (await this.prisma.order.count({
          where: {
            userId: order.userId,
            courseId: order.courseId,
            status: OrderStatus.PAID,
            id: { not: order.id },
          },
        })) > 0;
      if (paidElsewhere) {
        this.logger.warn(
          `IPN VNPay: đơn ${orderCode} trả tiền cho khóa đã mua, cần hoàn tiền tay`,
        );
        return RSP.confirmed;
      }
      throw e;
    }
    return paid ? RSP.ok : RSP.confirmed;
  }

  // Mức error: chữ ký đúng mà không khớp đơn thì cần đối soát tay
  private mismatch<T>(orderCode: number, rsp: T): T {
    this.logger.error(`IPN VNPay không khớp đơn ${orderCode}`);
    return rsp;
  }
}

/** VNPay yêu cầu vnp_IpAddr dài 7–45 ký tự: bỏ tiền tố IPv6 của IPv4, "::1" thành 127.0.0.1 */
function ipv4(ip: string): string {
  const v = ip.replace(/^::ffff:/, '');
  return v.length >= 7 ? v : '127.0.0.1';
}
