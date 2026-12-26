# Spec thay đổi: chuyển thanh toán từ PayOS sang VNPay sandbox

Trạng thái: **đã duyệt và cài đặt** 18/12/2026 trên nhánh `feat/vnpay`. Sửa phần B của [google-va-payos.md](google-va-payos.md); phần A (Google) giữ nguyên.

## Mục tiêu
PayOS không có môi trường thử: muốn chạy phải xác thực CCCD và trả tiền thật. VNPay có sandbox miễn phí với thẻ test, chạy được trên tên miền thật, nên hợp với đồ án. Luồng demo trước hội đồng: bấm Mua → trang thanh toán VNPay → nhập thẻ test → quay về và vào học được.

## Giữ nguyên
- `courses.price`, bảng `orders` và migration của nó (không cần migration mới). `orders.reference` lưu `vnp_TransactionNo`.
- Cập nhật có điều kiện `PENDING → PAID` cùng giao dịch với ghi danh, nên gọi lặp hay gọi cùng lúc chỉ ghi danh một lần.
- `enroll()` trả 402 với khóa có phí chưa trả; khóa đã có đơn không xóa được; giá 0 hoặc 2.000–10.000.000 do giảng viên chủ khóa đặt.
- Toàn bộ giao diện (giá, nút Mua, trang quay về chờ tối đa 30 giây, ô nhập giá).

## Thay đổi
Số liệu lấy từ tài liệu VNPay sandbox (sandbox.vnpayment.vn/apis/docs/thanh-toan-pay/pay.html), đọc ngày 18/12/2026.

**Tạo thanh toán** `POST /api/courses/:id/checkout`: tạo đơn như cũ rồi tự dựng URL `https://sandbox.vnpayment.vn/paymentv2/vpcpay.html` (không gọi API nào, nên bỏ được phần gọi mạng của PayOS). Tham số:
- `vnp_Version=2.1.0`, `vnp_Command=pay`, `vnp_TmnCode`, `vnp_CurrCode=VND`, `vnp_Locale=vn`, `vnp_OrderType=other`.
- `vnp_Amount` = giá × 100 (VNPay yêu cầu).
- `vnp_TxnRef` = mã đơn 7 chữ số (VNPay cấm trùng trong ngày; mã của mình là duy nhất trong DB).
- `vnp_OrderInfo` = `Thanh toan don HT<mã>` (VNPay yêu cầu không dấu, không ký tự đặc biệt).
- `vnp_CreateDate`, `vnp_ExpireDate` (= tạo + 15 phút) theo `yyyyMMddHHmmss` giờ GMT+7.
- `vnp_IpAddr` = IP người mua; `vnp_ReturnUrl` = `<CORS_ORIGIN>/courses/<slug>?payment=return`.
- `vnp_SecureHash` = HMAC-SHA512 (hex) bằng `vnp_HashSecret` trên các tham số `vnp_` sắp theo tên, nối `key=value` bằng `&`, khóa và giá trị mã hóa URL, dấu cách thành `+` (theo mã mẫu Node.js của VNPay).

**IPN** `GET /api/payments/vnpay/ipn` (công khai, không giới hạn lượt): VNPay gọi server-to-server, phải trả HTTP 200 kèm JSON `{ RspCode, Message }` (giao thức của VNPay, khác PayOS nên không trả 400 khi sai chữ ký nữa):

| Trường hợp | RspCode | Ghi chú |
|---|---|---|
| Sai hoặc thiếu chữ ký | `97` | không ghi gì |
| Không có đơn | `01` | |
| Số tiền khác đơn | `04` | |
| Đơn đã `PAID` (gọi lặp) | `02` | không ghi danh thêm |
| Giao dịch thất bại (`vnp_ResponseCode` hoặc `vnp_TransactionStatus` khác `00`) | `00` | đã nhận, đơn giữ `PENDING` |
| Thành công | `00` | chuyển `PAID` và ghi danh |

VNPay gọi lại tối đa 10 lần, cách 5 phút, khi nhận `01`, `04`, `97`, `99` hoặc hết thời gian chờ.

**Trang quay về**: VNPay gắn các tham số `vnp_` vào URL quay về. Frontend bỏ qua chúng, chỉ hỏi lại backend như hiện tại. Tài liệu VNPay cũng ghi không cập nhật kết quả tại URL quay về.

**Cấu hình**: `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`, `VNPAY_URL` (mặc định URL sandbox). Bỏ `PAYOS_*`. Thiếu khóa thì checkout trả 503 như cũ. IPN URL khai báo ở form đăng ký sandbox, không gửi theo từng đơn; VNPay yêu cầu IPN URL có HTTPS.

**Script demo**: `scripts/payos-webhook.ts` đổi thành `scripts/vnpay-ipn.ts`, dùng khi chạy trên máy mà VNPay không gọi được IPN về.

## Code
- Bỏ `payos-client.ts` và `payos-signature.ts`. Thêm `src/payments/vnpay.ts` gồm hàm dựng URL và hàm kiểm chữ ký, có unit test.
- Sửa `payments.service.ts`, `payments.controller.ts` và `payments.module.ts`.
- Sửa `test/payments.e2e-spec.ts` theo giao thức IPN mới. Ba trường hợp bạn yêu cầu vẫn giữ:
  - IPN sai chữ ký (cả sửa số tiền sau khi ký) trả `97` và không ghi gì.
  - IPN gọi lặp, gọi lần lượt và gọi cùng lúc, chỉ ghi danh một lần. Lần gọi lặp trả `02`.
  - Ghi danh khóa có phí khi chưa trả tiền trả 402.
- Thêm kiểm tra: URL checkout có `vnp_Amount` = giá × 100 và chữ ký kiểm lại được bằng chính secret.
- Cập nhật tài liệu: README, erd, bao-mat, dac-ta, cùng biến trong `.env*.example` và `docker-compose.prod.yml`.
- Lịch sử git: nhánh `feat/payos` chưa push. Đổi tên thành `feat/vnpay` và sửa lại commit cũ (amend) thành một commit thanh toán duy nhất, không để lại commit PayOS.

## Đăng nhập Google khi chạy trên tên miền
Không cần sửa code, và miễn phí:
- Thêm `https://<tên miền>` vào Authorized JavaScript origins của client đã tạo. Google bắt buộc HTTPS với origin không phải localhost.
- Bấm "Publier l'application" để mọi tài khoản Google đăng nhập được. App chỉ xin email và tên, là các quyền cơ bản, nên theo hướng dẫn của Google không cần thẩm định. Không tải logo lên, vì tải logo sẽ phải chờ Google duyệt thương hiệu.

## Ngoài phạm vi
- Hoàn tiền, truy vấn giao dịch (API querydr), thanh toán thật bằng VNPay (cần hợp đồng với VNPay).
- Tự cài công cụ đường hầm (`cloudflared`/ngrok): hỏi trước khi tải.

## Hỏi trước / không bao giờ
- Hỏi trước: đăng ký sandbox VNPay (form cần email của bạn và IPN URL); push, PR.
- Không bao giờ: ghi log `vnp_HashSecret` hay toàn bộ tham số IPN; ghi danh dựa vào URL quay về; sửa file `.env` thật.

## Đã chốt
1. Bỏ hẳn PayOS, chỉ dùng VNPay.
2. Tên miền điền sau (dự định đưa lên Vercel). Trước khi có tên miền, chạy trên máy và giả lập IPN bằng `scripts/vnpay-ipn.ts`. Lưu ý: Vercel phục vụ được frontend, còn backend (Postgres, Redis, hàng đợi chấm, WebSocket) cần một nơi chạy khác, và IPN URL phải trỏ vào backend đó.
