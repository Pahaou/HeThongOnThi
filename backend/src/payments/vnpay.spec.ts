import { paymentUrl, signParams, validSignature, vnpDate } from './vnpay';

const SECRET = 'test-secret';

function build() {
  return paymentUrl({
    baseUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
    tmnCode: 'TESTCODE',
    secret: SECRET,
    amount: 199_000,
    txnRef: '1234567',
    orderInfo: 'Thanh toan don HT1234567',
    returnUrl: 'http://localhost:5173/courses/khoa-a?payment=return',
    ipAddr: '127.0.0.1',
    createdAt: new Date('2026-12-18T03:00:00Z'),
    expiresAt: new Date('2026-12-18T03:15:00Z'),
  });
}

describe('vnpay', () => {
  it('ngày theo GMT+7, dạng yyyyMMddHHmmss', () => {
    expect(vnpDate(new Date('2026-12-18T17:30:05Z'))).toBe('20261219003005');
  });

  it('URL thanh toán: số tiền nhân 100, dấu cách thành +, chữ ký kiểm lại được', () => {
    const url = build();
    expect(url).toContain('vnp_Amount=19900000');
    expect(url).toContain('vnp_OrderInfo=Thanh+toan+don+HT1234567');
    expect(url).toContain('vnp_CreateDate=20261218100000');
    const params = Object.fromEntries(new URL(url).searchParams);
    expect(validSignature(params, SECRET)).toBe(true);
    expect(validSignature(params, 'sai-secret')).toBe(false);
    expect(validSignature({ ...params, vnp_Amount: '100' }, SECRET)).toBe(
      false,
    );
  });

  it('chữ ký không phụ thuộc thứ tự, bỏ tham số không phải vnp_ và giá trị rỗng', () => {
    const a = { vnp_B: '2', vnp_A: 'x y', vnp_C: '' };
    const b = { foo: 'bar', vnp_A: 'x y', vnp_B: '2' };
    expect(signParams(a, SECRET)).toBe(signParams(b, SECRET));
  });

  it('thiếu hoặc hỏng chữ ký thì sai', () => {
    const params = Object.fromEntries(new URL(build()).searchParams);
    delete params.vnp_SecureHash;
    expect(validSignature(params, SECRET)).toBe(false);
    expect(validSignature({ ...params, vnp_SecureHash: 'zz' }, SECRET)).toBe(
      false,
    );
  });
});
