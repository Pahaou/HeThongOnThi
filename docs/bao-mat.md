# Rà soát bảo mật (giai đoạn 5)

| Hạng mục | Cách làm | Kiểm chứng |
|---|---|---|
| Xác thực | JWT 15 phút giữ trong bộ nhớ; refresh token ngẫu nhiên trong cookie `httpOnly`, `SameSite=Strict`, `Path=/api/auth`, DB chỉ lưu SHA-256; xoay vòng, dùng lại token cũ thì thu hồi cả chuỗi; token hết hạn quá 7 ngày được job hằng ngày xóa khỏi DB | e2e auth |
| Trạng thái tài khoản | Giảng viên tự đăng ký phải chờ admin duyệt, không ai tự chọn được admin; đăng nhập tài khoản chờ duyệt hoặc bị ngưng trả 403 sau khi kiểm mật khẩu, nên không dò được email nào bị ngưng; làm mới phiên cũng bị từ chối. Ngưng thu hồi mọi refresh token, nhưng access token đã phát còn dùng được tối đa 15 phút ([ADR-008](decisions/ADR-008-vai-tro-va-trang-thai-tai-khoan.md)) | e2e auth, roles |
| Quên mật khẩu | Không có tự phục vụ: admin đặt lại, API trả mật khẩu tạm ngẫu nhiên (72 bit) đúng một lần, DB chỉ lưu hash, thu hồi mọi refresh token; không áp dụng cho tài khoản admin | e2e auth |
| Đăng nhập Google | Backend tự kiểm ID token bằng `google-auth-library` (`verifyIdToken`, đúng `GOOGLE_CLIENT_ID`), bắt buộc `email_verified`; tìm theo `google_id` rồi theo email. Email đã có tài khoản thì phải nhập mật khẩu cũ hoặc mã gửi qua email mới liên kết được ([ADR-013](decisions/ADR-013-avatar-va-lien-ket-google.md)); liên kết bằng mã thì xóa mật khẩu và phiên cũ (tránh người tạo trước tài khoản bằng email của người khác giữ được quyền vào). Email đã gắn với Google khác trả 409. Không ghi log ID token | e2e auth-google |
| Đăng nhập Facebook | Access token được kiểm ở server bằng `debug_token` (đúng `FACEBOOK_APP_ID`, còn hạn, đúng người); App Secret chỉ ở server và không ghi log; `state` ngẫu nhiên cho mỗi lần đăng nhập; liên kết email có sẵn theo luật như Google | unit facebook-verifier, e2e auth-google |
| Thanh toán VNPay | Chỉ ghi danh khi IPN có chữ ký HMAC-SHA512 đúng (so bằng `timingSafeEqual`), không dựa vào URL quay về; số tiền phải khớp đơn; xử lý idempotent bằng cập nhật có điều kiện, gọi lặp trả `02`. Hash secret chỉ ở server, không ghi log tham số IPN. `enroll()` trả 402 với khóa có phí khi chưa có đơn đã trả | e2e payments (sai chữ ký, sửa số tiền sau khi ký, gọi lặp tuần tự và cùng lúc, ghi danh khi chưa trả); unit test chữ ký và URL thanh toán |
| Token giả mạo | Sửa payload hoặc `alg: none` bị từ chối | e2e security |
| Phân quyền | Mọi API mặc định cần đăng nhập; `@Roles` theo vai trò; kiểm tra chủ khóa học ở từng thao tác; admin chỉ xem, ẩn/hiện, khóa khóa học, duyệt yêu cầu xóa, không tạo hay soạn khóa, không thi ([ADR-008](decisions/ADR-008-vai-tro-va-trang-thai-tai-khoan.md), [ADR-009](decisions/ADR-009-su-co-bao-tri-va-luu-nhap.md)). Nháp chỉ người soạn đọc được; cuộc trò chuyện và ảnh trong chat chỉ người đó và admin xem | e2e security (14 API quản lý, học viên đều nhận 403), incidents và e2e từng module |
| Không lộ đáp án | Ôn tập: đáp án chỉ gửi khi câu đã chấm; thi thử: sau khi nộp; thi chính thức: không bao giờ gửi, đề đóng băng ở server. Đang thi chính thức thì mọi route `/practice/*` và sổ câu sai trả 423, vì câu ôn tập lấy từ cùng ngân hàng | e2e kiểm tra JSON không có `isCorrect`; e2e practice gọi từng route khi đang thi |
| Rate limit | Theo người dùng, theo IP khi chưa đăng nhập ([ADR-004](decisions/ADR-004-rate-limit-theo-nguoi-dung.md)): 300/phút chung; đăng nhập/đăng ký 10/phút; AI 10/phút cộng giới hạn lượt/ngày | e2e security |
| Header bảo mật | `helmet` (nosniff, `X-Frame-Options: SAMEORIGIN`, ẩn `X-Powered-By`...) | e2e security |
| Dữ liệu vào | `ValidationPipe` whitelist + forbidNonWhitelisted; UUID kiểm ở route; giới hạn kích thước và đuôi file (tài liệu 20 MB, Excel 5 MB, tài liệu AI 10 MB) | e2e từng module |
| SQL injection | Prisma; câu SQL thô dùng tagged template (tham số hóa) | đọc code |
| File tải lên | Tên lưu ngẫu nhiên, không phục vụ tĩnh, tải qua API có kiểm quyền | e2e courses |
| Thi cử | Server giữ giờ; một phiên ghi mỗi lượt; giờ client bị kẹp; nộp idempotent; nhật ký sự kiện và phân xử | e2e exams, integrity, proctor |
| AI | Tài liệu đưa vào được đánh dấu là dữ liệu (giảm prompt injection); câu AI sinh phải duyệt; khóa API chỉ ở server ([ADR-005](decisions/ADR-005-ai-co-du-phong.md)) | e2e ai |
| WebSocket | Xác thực JWT trong middleware handshake; chỉ giảng viên của khóa vào phòng kỳ thi (admin bị từ chối) | e2e proctor |

**Chưa làm:** giám sát camera (tùy chọn, cắt theo nguyên tắc ưu tiên của roadmap), xác thực hai lớp, quét lỗ hổng phụ thuộc tự động trong CI.
