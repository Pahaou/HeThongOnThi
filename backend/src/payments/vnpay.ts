import { createHmac, timingSafeEqual } from 'node:crypto';

export const VNPAY_SANDBOX_URL =
  'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html';

/** Mã hóa như mã mẫu Node.js của VNPay: encodeURIComponent, dấu cách thành "+" */
const encode = (v: string) => encodeURIComponent(v).replace(/%20/g, '+');

/**
 * Chữ ký VNPay: HMAC-SHA512 (hex) trên các tham số vnp_ (trừ chữ ký) sắp theo tên,
 * nối key=value bằng &. Bỏ giá trị rỗng như mã mẫu Java của VNPay.
 */
export function signParams(
  params: Record<string, string>,
  secret: string,
): string {
  const data = Object.keys(params)
    .filter(
      (k) =>
        k.startsWith('vnp_') &&
        k !== 'vnp_SecureHash' &&
        k !== 'vnp_SecureHashType' &&
        params[k] !== '',
    )
    .sort()
    .map((k) => `${encode(k)}=${encode(params[k])}`)
    .join('&');
  return createHmac('sha512', secret).update(data, 'utf8').digest('hex');
}

export function validSignature(
  params: Record<string, string>,
  secret: string,
): boolean {
  const got = Buffer.from(params.vnp_SecureHash ?? '', 'hex');
  const expected = Buffer.from(signParams(params, secret), 'hex');
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/** yyyyMMddHHmmss theo giờ GMT+7 như VNPay yêu cầu, không phụ thuộc múi giờ máy chủ */
export function vnpDate(d: Date): string {
  return new Date(d.getTime() + 7 * 3600_000)
    .toISOString()
    .slice(0, 19)
    .replace(/\D/g, '');
}

export interface VnpayPayment {
  baseUrl: string;
  tmnCode: string;
  secret: string;
  /** VND, chưa nhân 100 */
  amount: number;
  txnRef: string;
  /** Không dấu, không ký tự đặc biệt */
  orderInfo: string;
  returnUrl: string;
  ipAddr: string;
  createdAt: Date;
  expiresAt: Date;
}

export function paymentUrl(p: VnpayPayment): string {
  const params: Record<string, string> = {
    vnp_Version: '2.1.0',
    vnp_Command: 'pay',
    vnp_TmnCode: p.tmnCode,
    vnp_Amount: String(p.amount * 100),
    vnp_CurrCode: 'VND',
    vnp_TxnRef: p.txnRef,
    vnp_OrderInfo: p.orderInfo,
    vnp_OrderType: 'other',
    vnp_Locale: 'vn',
    vnp_ReturnUrl: p.returnUrl,
    vnp_IpAddr: p.ipAddr,
    vnp_CreateDate: vnpDate(p.createdAt),
    vnp_ExpireDate: vnpDate(p.expiresAt),
  };
  const query = Object.keys(params)
    .sort()
    .map((k) => `${k}=${encode(params[k])}`)
    .join('&');
  return `${p.baseUrl}?${query}&vnp_SecureHash=${signParams(params, p.secret)}`;
}
