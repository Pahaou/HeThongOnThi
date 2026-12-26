# Spec: Đăng nhập Google và bán khóa học qua PayOS — V1

Trạng thái: **đã duyệt** 18/12/2026 (viết 16/12/2026), phần A cài trên nhánh `feat/google-login`. **Phần B đã được thay bằng VNPay sandbox**, xem [vnpay-thay-payos.md](vnpay-thay-payos.md) (nhánh `feat/vnpay`).

| Phần | Phụ trách | Phụ thuộc |
|---|---|---|
| A. `google-login` | Đăng nhập, gắn tài khoản bằng Google | Không |
| B. `paid-courses` | Giá khóa học, đơn hàng, webhook PayOS | Không |

Hai phần độc lập, làm A trước vì nhỏ hơn. Mỗi phần một migration và một commit riêng.

## Câu hỏi cần chốt

1. **PayOS không có sandbox.** Tài liệu PayOS ghi "không cung cấp môi trường test (sandbox/staging) riêng biệt"; thử nghiệm chạy trên hệ thống thật, cần xác thực CCCD và liên kết tài khoản ngân hàng. Đề xuất: vẫn dùng PayOS. Test tự động và demo dùng webhook giả được ký đúng bằng checksum key; chỉ chuyển tiền thật số nhỏ một lần để nghiệm thu. Nếu không muốn đăng ký bằng CCCD thì phải đổi sang cổng khác và sửa lại phần B.
2. **Gắn Google vào tài khoản học viên có sẵn thì xử lý mật khẩu cũ thế nào?** HTON không xác minh email khi đăng ký, nên kẻ xấu có thể đăng ký trước bằng email của người khác. Chủ email sau đó đăng nhập Google sẽ vào đúng tài khoản mà kẻ xấu vẫn biết mật khẩu. Đề xuất: lần gắn đầu tiên xóa mật khẩu cũ và đăng xuất các phiên cũ; từ đó đăng nhập bằng Google, hoặc nhờ admin đặt lại mật khẩu. Tài khoản giảng viên và admin do hệ thống cấp nên giữ mật khẩu.
3. **Ai đặt giá?** Tiền của mọi khóa về một tài khoản PayOS của hệ thống. Đề xuất: giảng viên chủ khóa tự đặt giá, admin chỉ xem, đúng quy tắc hiện tại (admin không sửa nội dung khóa).

## A. Đăng nhập Google

**Mục tiêu:** người dùng bấm nút Google ở trang đăng nhập là vào được, không cần tạo mật khẩu.

**Dữ liệu:** `User.passwordHash` cho phép null; thêm `User.googleId` (`google_id`, unique, null được), lưu `sub` của Google.

**API**
- `GET /api/auth/google` (công khai) trả `{ clientId }`, null nếu chưa đặt `GOOGLE_CLIENT_ID`. Nhờ vậy Client ID chỉ khai ở một chỗ, frontend không cần biến lúc build.
- `POST /api/auth/google` (công khai, dùng giới hạn chung 300 lần/phút theo IP; không siết hơn vì cả phòng thi có thể chung một IP và token Google không dò được như mật khẩu), body `{ credential, remember? }`. Trả giống `/auth/login`: access token, thông tin người dùng và cookie refresh, qua `issueTokens`.

**Xử lý theo thứ tự**
1. `verifyIdToken` với `audience = GOOGLE_CLIENT_ID`. Token sai, hết hạn hoặc sai audience: 401. `email_verified` khác true: 401. Chưa cấu hình: 503.
2. Có tài khoản mang `googleId` này: dùng tài khoản đó, kể cả khi email Google đã đổi.
3. Không có thì tìm theo email viết thường. Tài khoản chưa có `googleId`: gắn vào, vai trò giữ nguyên, mật khẩu theo câu hỏi 2. Đã gắn Google khác: 409.
4. Không có nữa thì tạo học viên mới, `passwordHash` null, họ tên lấy từ Google.
5. Tài khoản `PENDING` hoặc `DISABLED` bị từ chối 403 như đăng nhập thường và không bị gắn Google.

**Nơi khác bị ảnh hưởng**
- Đăng nhập bằng mật khẩu vào tài khoản không có mật khẩu: 401 như sai mật khẩu, không lộ email. `login()` hiện đã so với hash giả khi thiếu hash.
- Đổi mật khẩu khi `passwordHash` null: 400. Trang cá nhân ẩn mục đổi mật khẩu.
- `toPublicUser` bỏ cả `passwordHash` lẫn `googleId`, thêm `googleOnly` (true khi chưa có mật khẩu). Không đặt tên có chữ "password" vì e2e hiện có chặn chữ này trong danh sách người dùng.
- Admin đặt lại mật khẩu vẫn dùng được cho tài khoản chỉ có Google.

**Frontend:** `LoginForm.tsx` thay nút đang khóa bằng nút do Google vẽ (`renderButton`), vì Google Identity Services không cho nút tự vẽ gọi luồng này. Thiếu Client ID thì ẩn nút và dòng "hoặc". Máy chủ dev của Vite thêm header `Referrer-Policy: no-referrer-when-downgrade`, Google yêu cầu khi chạy `http://localhost`.

**Tiêu chí xong (e2e, thay bộ xác minh Google bằng bản giả)**
- Email mới: tạo học viên, có cookie refresh, `/auth/me` chạy được.
- Email đã có, kể cả khác hoa thường: gắn vào đúng tài khoản cũ, không tạo thêm.
- Học viên vừa gắn Google: mật khẩu và phiên cũ hết dùng được (nếu chọn đề xuất ở câu 2).
- `email_verified=false`, token sai: 401 và không ghi gì vào DB.
- Tài khoản bị ngưng: 403. Tài khoản chỉ có Google đăng nhập bằng mật khẩu: 401.

## B. Bán khóa học qua PayOS

> Đã thay bằng VNPay sandbox ngày 18/12/2026 vì PayOS không có môi trường thử ([vnpay-thay-payos.md](vnpay-thay-payos.md)). Phần dưới giữ lại để biết lý do thiết kế đơn hàng.

**Mục tiêu:** học viên trả tiền xong thì được ghi danh; không có cách nào vào khóa có phí khi chưa trả.

**Dữ liệu**
- `Course.price` số nguyên VND, mặc định 0 (miễn phí). Giá hợp lệ: 0 hoặc 2.000–10.000.000 (khoảng này do spec chọn, tài liệu PayOS không nêu mức tối thiểu).
- `Order`: `id`, `orderCode` (số nguyên ngẫu nhiên, unique), `userId`, `courseId`, `amount` (chốt lúc tạo đơn), `status` (`PENDING` | `PAID`), `expiresAt`, `reference` (mã giao dịch ngân hàng), `paidAt`, `createdAt`. Không lưu tên hay số tài khoản người trả.

**API**
- `POST /api/courses/:id/checkout` (học viên, giảng viên): tạo đơn `PENDING`, gọi PayOS tạo link hết hạn sau 15 phút, trả `{ checkoutUrl }`. Khóa miễn phí: 400. Đã ghi danh: 409. Chưa cấu hình hoặc PayOS lỗi: 503.
- `POST /api/payments/payos/webhook` (công khai, không giới hạn tần suất).
- `POST /api/courses/:id/enroll`: khóa có phí mà chưa có đơn `PAID` thì trả 402. Người đã ghi danh từ trước và chủ khóa không bị ảnh hưởng.

**Xử lý webhook**
1. Tính HMAC-SHA256 của `data` (sắp theo tên trường) với checksum key, so bằng `timingSafeEqual`. Sai hoặc thiếu: 400, không ghi gì.
2. Đơn không tồn tại, số tiền lệch hoặc mã khác `00`: ghi log, trả 200 và không ghi danh. Khi xác nhận URL, PayOS gửi thử một đơn không có thật và chờ mã 2xx (theo các dự án đã tích hợp, tài liệu chính thức không nói rõ).
3. Hợp lệ: trong một transaction, chuyển đơn `PENDING` sang `PAID` bằng câu UPDATE có điều kiện rồi ghi danh. Gửi lặp hoặc gửi cùng lúc thì lần sau không đổi dòng nào, vẫn trả 200.
4. Tiền về sau khi link hết hạn hoặc sau khi khóa đổi giá vẫn tính theo số tiền chốt trên đơn.

Trang quay về từ PayOS **không** ghi danh: tham số trên URL ai cũng sửa được.

**Nơi khác bị ảnh hưởng:** khóa đã có đơn nào (kể cả đơn chờ đã hết hạn, vì tiền có thể về muộn) thì không xóa được (409), chỉ ẩn. Đơn không bao giờ bị xóa. *(Chặt hơn bản duyệt ban đầu, sửa sau review 18/12/2026.)*

**Frontend**
- Danh mục và trang khóa học hiện giá. Nút "Ghi danh miễn phí" thành "Mua khóa học – 199.000đ" khi có phí.
- Quay về từ PayOS: trang khóa học chờ webhook tối đa 30 giây, có kết quả thì hiện "Vào học"; quá giờ thì báo đang chờ xác nhận.
- Trang sửa khóa học của giảng viên có ô giá.

**Tiêu chí xong (e2e, thay lời gọi PayOS bằng bản giả)**
- Webhook sai chữ ký: 400, đơn vẫn `PENDING`, không có ghi danh. Sửa `amount` sau khi ký cũng vậy.
- Webhook gửi lặp, cả tuần tự lẫn cùng lúc: đúng một ghi danh, `paidAt` không đổi, các lần đều 200.
- Ghi danh khóa có phí khi chưa trả tiền: 402, và bài học, ôn tập vẫn 403.
- Đúng chữ ký nhưng sai số tiền hoặc đơn lạ: 200, không ghi danh.
- Khóa miễn phí ghi danh như cũ; người ghi danh trước khi khóa có phí vẫn học được.
- Hàm ký cho ra đúng chữ ký mẫu của tài liệu PayOS: `412e915d2871504ed31be63c8f62a149a4410d34c4c42affc9006ef9917eaa03` (đã tính lại ngày 18/12, khớp; trang tài liệu còn ghi một chữ ký mẫu khác, `8d8640d8…`, không khớp).

## Cách làm

- **Thư viện mới:** chỉ `google-auth-library` (cần Node 22 trở lên, dự án dùng 24). PayOS gọi bằng `fetch`, chỉ cần một API tạo link và một hàm ký.
- **Vị trí:** A nằm trong `backend/src/auth`; B nằm trong `backend/src/payments` (mới), dùng `EnrollmentService`. Test ở `backend/test/auth-google.e2e-spec.ts` và `payments.e2e-spec.ts`.
- **Biến môi trường:** `GOOGLE_CLIENT_ID`, `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY`. Thêm vào hai file `.env*.example` và `docker-compose.prod.yml`; người dùng tự điền file thật. URL quay về dùng `CORS_ORIGIN` sẵn có.
- **Demo không chuyển tiền:** `scripts/payos-webhook.ts <orderCode>` gửi webhook ký đúng tới máy chủ local.
- **Tài liệu:** README, `erd.md`, `bao-mat.md`, và `dac-ta.md` (đang ghi thanh toán nằm ngoài phạm vi).

Kiểm tra trước khi báo xong:

```
cd backend  && npx eslint src test && npx tsc --noEmit && npm test && npm run test:e2e
cd frontend && npm run lint && npm run build
```

## Ranh giới

- **Luôn làm:** kiểm tra chữ ký trước khi đọc nội dung webhook; chạy đủ test trước khi báo xong.
- **Hỏi trước:** thêm thư viện hoặc bảng ngoài spec; commit, push; chuyển tiền thật.
- **Không bao giờ:** sửa file `.env` thật; ghi log key, ID token hay nội dung webhook; ghi danh dựa vào URL quay về.

## Người dùng cần chuẩn bị

- **Google:** tạo OAuth Client ID loại Web trong Google Cloud Console, thêm origin `http://localhost`, `http://localhost:5173`, `https://localhost`. Không cần client secret.
- **PayOS:** tài khoản đã xác thực và một kênh thanh toán để lấy 3 key.
- **Webhook thật:** PayOS không gọi được vào `localhost`, cần tunnel HTTPS hoặc VPS. Chưa có thì dùng script giả lập.

Code và test tự động làm được trước khi có các key này.

## Chưa làm ở V1

- Hoàn tiền, mã giảm giá, chia tiền cho giảng viên, hóa đơn, trang lịch sử đơn: chưa được yêu cầu.
- Tự đối soát với PayOS khi mất webhook: yêu cầu là chỉ ghi danh qua webhook. Webhook thất lạc phải xử lý tay; tài liệu PayOS không nêu lịch gửi lại.
- Chặn trả hai lần khi mở hai link cùng lúc: cả hai đơn đều được ghi `PAID`, hoàn tiền bằng tay.
- Nút Google ở trang đăng ký, gỡ liên kết Google, One Tap.

## Rủi ro đã biết

- Với email không phải Gmail hay Google Workspace, Google khuyên xác minh thêm vì `email_verified` có thể đã cũ. V1 chỉ kiểm `email_verified` đúng như yêu cầu.

## Nguồn

- PayOS: [môi trường test](https://payos.vn/docs/moi-truong-test/), [chữ ký](https://payos.vn/docs/tich-hop-webhook/kiem-tra-du-lieu-voi-signature/), [API](https://payos.vn/docs/api/), [webhook](https://payos.vn/docs/du-lieu-tra-ve/webhook/)
- Google: [tạo Client ID](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid), [xác minh ID token](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)
