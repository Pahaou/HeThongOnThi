# ADR-013: Avatar, giảng viên tự đăng ký và liên kết Google, Facebook

## Trạng thái
Accepted. Thay phần "Bỏ tự đăng ký giảng viên" của [ADR-008](ADR-008-vai-tro-va-trang-thai-tai-khoan.md).

## Ngày
2026-12-26

## Bối cảnh
Đăng nhập Google luôn tạo học viên và tự gắn vào tài khoản trùng email. Người mới cần chọn vai trò, và việc liên kết phải được chủ tài khoản xác nhận.

## Quyết định
- **Avatar** là một chuỗi trong `users.avatar`: `sea:1` đến `sea:12` là hình SVG web tự vẽ, `file:<tên>` là ảnh trong `UPLOAD_DIR/site`. Giá trị mặc định của cột chọn ngẫu nhiên một avatar biển, nên mọi cách tạo tài khoản đều có avatar, kể cả tài khoản cũ khi chạy migration.
- Ảnh tải lên được cắt vuông ở trình duyệt rồi gửi. Server nhận diện JPG, PNG, WEBP theo nội dung file, tối đa 5MB.
- `avatar_custom` bật khi người dùng tự đổi. Đăng nhập Google chỉ chép ảnh khi cờ này tắt và tài khoản còn dùng avatar biển. Chỉ tải ảnh từ `*.googleusercontent.com`; lỗi thì giữ avatar biển.
- **Giảng viên tự đăng ký** (form thường hoặc Google) tạo tài khoản `PENDING`, chưa có phiên. Server không nhận vai trò `ADMIN`.
- **Google, người mới:** thiếu vai trò thì trả 409 `ROLE_REQUIRED`, web hỏi rồi gửi lại cùng token.
- **Google, email đã có tài khoản:** trả 409 `LINK_REQUIRED`. Người dùng nhập mật khẩu cũ, hoặc mã 6 số gửi qua email (10 phút, tối đa 5 lần thử, gửi lại sau 1 phút). Liên kết bằng mã thì bỏ mật khẩu và phiên cũ, vì mật khẩu đó có thể do người khác đặt.
- **Facebook** dùng chung các bước trên. Web chuyển sang trang Facebook rồi quay về `/login` kèm access token; `state` lưu trong `sessionStorage` chặn đường dẫn gài sẵn, token bị xóa khỏi địa chỉ ngay. Server hỏi `debug_token` để chắc token do đúng app này cấp. Dùng access token thay vì mã một lần vì bước chọn vai trò phải gửi lại cùng token.

## Hệ quả
- Chưa cấu hình SMTP thì chỉ liên kết được bằng mật khẩu. Người quên mật khẩu nhờ admin đặt lại.
- Người đổi ảnh trên Google không thấy ảnh mới ở QuizAce, vì ảnh chỉ chép một lần.
- Người dùng Facebook không có email, hoặc không cho phép chia sẻ email, thì không đăng nhập được bằng Facebook.
- Kiểm chứng: `auth-google.e2e-spec.ts`, `auth.e2e-spec.ts`, `frontend/src/lib/crop.test.ts`.
