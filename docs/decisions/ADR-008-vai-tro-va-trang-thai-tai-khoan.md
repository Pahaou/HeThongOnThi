# ADR-008: Vai trò chặt hơn, trạng thái tài khoản và giảng viên chờ duyệt

## Trạng thái
Accepted. Phần admin tạo khóa, yêu cầu tạo khóa và admin tự xóa khóa đã được thay bằng [ADR-009](ADR-009-su-co-bao-tri-va-luu-nhap.md).

## Ngày
2026-12-08

## Bối cảnh
Bản đầu cho mọi người đăng ký làm học viên, rồi admin đổi vai trò từng tài khoản (học viên, giảng viên, quản trị). Admin cũng làm được mọi việc của giảng viên và học viên: tạo, sửa, xóa mọi khóa học, ghi danh, ôn tập. Góp ý về vai trò (08/12/2026) chỉ ra ba chỗ chưa ổn:
1. Không có bước duyệt giảng viên: ai muốn soạn khóa phải nhờ admin đổi vai trò, và không phân biệt được người xin với người đã được xét.
2. Admin sửa được nội dung của giảng viên, trong khi người chịu trách nhiệm về nội dung là giảng viên sở hữu khóa.
3. Không có cách ngưng một tài khoản.

## Quyết định
- **Trạng thái tài khoản** `PENDING | ACTIVE | DISABLED` trong cột `users.status`, kèm `users.last_active_at` (ghi mỗi lần cấp phiên: học viên đăng ký xong, đăng nhập, làm mới phiên) để admin lọc người lâu không hoạt động.
- **Giảng viên chờ duyệt.** Đăng ký với vai trò giảng viên tạo tài khoản `PENDING`, chưa nhận token. Học viên đăng ký xong dùng được ngay (`ACTIVE`). Admin bật tài khoản bằng `PATCH /users/:id/status` với `{ "active": true }`; `{ "active": false }` là ngưng.
- **Đăng nhập tài khoản chưa hoạt động** trả 403 với `code` là `ACCOUNT_PENDING` hoặc `ACCOUNT_DISABLED`. Mật khẩu được kiểm trước, để người lạ không dò được email nào đang chờ hay bị ngưng.
- **Ngưng tài khoản** thu hồi mọi refresh token. Từ chối (400) với tài khoản admin; từ chối (409, `EXAM_IN_PROGRESS`) khi người đó đang làm bài thi chính thức, kể cả trong khoảng ân hạn đồng bộ sau hạn nộp. Mở lại không thu hồi phiên.
- **Bỏ đổi vai trò và xóa tài khoản.** Vai trò chọn lúc đăng ký (học viên hoặc giảng viên) và không đổi được; không ai tự chọn admin. Muốn người dùng ngừng truy cập thì ngưng, dữ liệu học tập giữ nguyên.
- **Admin quản trị, không soạn nội dung.** Admin xem mọi khóa học và lộ trình (cả bản nháp), ẩn/hiện và xóa, nhưng không sửa nội dung (403). Admin tạo được khóa học nhưng phải chọn một giảng viên đang hoạt động làm chủ (`instructorId`), khóa đứng tên giảng viên đó (bổ sung 11/12/2026). Xóa khóa đã có bài thi chính thức trả 409, khi đó chỉ ẩn. Admin không ghi danh, ôn tập, thi, không xem kết quả hay giám sát kỳ thi.
- **Giảng viên chỉ quản lý khóa và lộ trình của mình.** Giảng viên vẫn ghi danh và ôn tập khóa của người khác như học viên. Kỳ thi chính thức chỉ dành cho học viên: email giảng viên bị từ chối khi thêm thí sinh (`notStudent`).
- Tìm kiếm khóa học và câu hỏi bỏ dấu trước khi so khớp, nên "Hoá" và "Hóa" ra cùng kết quả.

## Phương án đã cân nhắc
- **Giữ đổi vai trò, thêm bước xác nhận**: vẫn phải đổi tay từng tài khoản và vẫn không ngưng được ai. Loại.
- **Kiểm trạng thái ở mọi request** (trong `JwtAuthGuard`) để ngưng có hiệu lực ngay: thêm một truy vấn cho mỗi request, trong khi mục tiêu là hàng trăm thí sinh thi cùng lúc (ADR-004). Chưa làm, xem hệ quả.
- **Cho admin sửa nội dung khi cần**: làm mờ ranh giới trách nhiệm và để lại hai nơi quyết định nội dung. Loại; cần ẩn khóa thì admin ẩn.

## Hệ quả
- **Access token đã phát vẫn dùng được tối đa 15 phút sau khi ngưng** (hết hạn tự nhiên). Refresh token bị thu hồi nên không gia hạn được; tải lại trang là bị đăng xuất. Riêng việc bắt đầu một bài thi chính thức có kiểm trạng thái, để không mở ra bài thi mà thí sinh không nộp được. Nếu cần chặn tức thì thì thêm kiểm trạng thái vào `JwtAuthGuard`.
- Ẩn khóa học có hiệu lực với cả học viên đã ghi danh: không mở bài, không ôn tập, khóa không còn trong **Khóa học của tôi**. Tiến độ giữ nguyên, công bố lại là học tiếp. Kỳ thi chính thức không bị ảnh hưởng, vì quyền thi theo danh sách thí sinh.
- Admin ẩn khóa học thì giảng viên vẫn công bố lại được. Chặn hẳn thì ngưng tài khoản giảng viên đó.
- Khóa học của giảng viên bị ngưng vẫn hiển thị cho học viên đang học. Kỳ thi của giảng viên đó vẫn mở theo lịch nhưng không có người giám thị, nên kiểm lịch thi trước khi ngưng.
- Khóa học do admin tạo từ bản cũ không ai sửa được nữa, chỉ ẩn hoặc xóa; muốn dùng tiếp thì đổi `courses.instructor_id` sang một giảng viên.
- Hệ thống không gửi email báo đã duyệt; giảng viên tự đăng nhập lại để biết.
- Cột mới có migration `20261208150000_account_status`: tài khoản cũ đều `ACTIVE`, `last_active_at` lấy theo phiên đăng nhập gần nhất. Bản đang chạy phải chạy `npx prisma migrate deploy` trước khi bật bản này (Docker tự chạy khi backend khởi động).
- Bộ dữ liệu mẫu có hai giảng viên (`gv@hton.local` và `gv2@hton.local`) để thử phân quyền theo chủ khóa; chạy lại `npm run seed:dataset` trên DB cũ sẽ chia lại chủ khóa.

## Bổ sung 11/12/2026: admin tạo khóa và yêu cầu tạo khóa
- **Admin tạo khóa cho giảng viên.** `POST /manage/courses` mở cho admin, bắt buộc `instructorId` của một giảng viên `ACTIVE` (thiếu hoặc sai trả 400). Khóa là bản nháp đứng tên giảng viên, giảng viên soạn nội dung; admin vẫn không sửa được. Giữ nguyên nguyên tắc "giảng viên chịu trách nhiệm nội dung".
- **Yêu cầu tạo khóa.** Giảng viên tạo khóa bị lỗi thì gửi yêu cầu (`POST /manage/course-requests`: tên, mô tả, ghi chú lỗi). Admin xem mọi yêu cầu (chờ duyệt lên đầu), giảng viên chỉ xem của mình (`GET /manage/course-requests`). Admin `POST .../:id/approve` tạo khóa nháp đứng tên người gửi, `POST .../:id/reject` kèm `adminNote`. Yêu cầu đã xử lý trả 409; duyệt dùng cập nhật có điều kiện trong transaction nên hai admin bấm cùng lúc chỉ tạo một khóa.
- Bảng `course_requests`, migration `20261211120000_course_requests`.
- **Xóa khóa phải được admin duyệt.** `DELETE /manage/courses/:id` chỉ còn cho admin. Giảng viên gửi `POST /manage/courses/:id/delete-request` cho khóa của mình (409 nếu đã có bài thi chính thức); admin duyệt bằng cách xóa khóa, từ chối bằng `DELETE .../delete-request` (giảng viên cũng dùng để rút lại). Trong lúc chờ, khóa vẫn hoạt động. Giảng viên vẫn tự ẩn khóa và tự xóa chương, bài học trong khóa. Lưu ở `courses.delete_requested_at`, migration `20261211150000_course_delete_request`; không lưu lý do từ chối hay lịch sử.

- Mã nguồn kiểm chứng bằng `backend/test/roles.e2e-spec.ts`, `backend/test/incidents.e2e-spec.ts` và `backend/test/auth.e2e-spec.ts`.

## Cập nhật 2026-12-12
Bỏ tự đăng ký giảng viên: trang đăng ký chỉ tạo học viên (`POST /api/auth/register` gửi `role` bị 400), admin cấp tài khoản giảng viên qua `POST /api/users`, vào thẳng `ACTIVE`. Trạng thái `PENDING` và luồng duyệt giữ lại cho tài khoản đã tự đăng ký từ trước.
