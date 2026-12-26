# ADR-012: Hộp thư chung và chuông thông báo

## Trạng thái
Accepted

## Ngày
2026-12-26

## Bối cảnh
Duyệt khóa, duyệt xóa và báo lỗi nằm ở ba nơi, admin không trả lời được người gửi. Chỉ giảng viên có chuông, học viên không có. Thêm cây san hô lớn theo chuỗi ngày học.

## Quyết định
- **Hộp thư** (`conversations`, `messages`) là một mục cho cả bốn loại: duyệt đăng, duyệt xóa, báo lỗi, khác. Mỗi khóa có một cuộc trò chuyện cho mỗi loại duyệt, mỗi người có một cuộc cho mỗi sự cố, bảo đảm bằng khóa duy nhất. Học viên gửi loại duyệt bị từ chối ở server.
- Mọi admin dùng chung một phía của cuộc trò chuyện, nên số chưa đọc của admin là số chung. Người dùng mở cuộc không phải của mình nhận 404. Ảnh trong chat đi qua API có kiểm quyền, không có đường dẫn công khai.
- **Chuông** (`notifications`) chỉ cho giảng viên và học viên. `NotificationsService.send` bỏ qua admin và loại người dùng đã tắt, nên nơi gọi không phải tự kiểm. Thông báo ghi trong cùng transaction với việc gây ra nó.
- **Thông báo đẩy** dùng Web Push, gửi qua hàng đợi BullMQ sau khi ghi xong. Điểm đăng ký báo 404 hoặc 410 thì xóa. Trình duyệt chỉ hỏi quyền khi người dùng bấm bật. App Capacitor chưa có thông báo đẩy riêng.
- **Nhắc chuỗi** dùng lại job cũ: tối đa một lần mỗi ngày, đúng giờ đã chọn. Thiếu SMTP thì vẫn có chuông.
- **San hô** tính từ chuỗi hiện tại, không lưu trạng thái cây. Mốc cao nhất tính từ kỷ lục chuỗi.

## Phương án đã cân nhắc
- **WebSocket cho chat:** chat với admin không cần tức thời, hỏi lại định kỳ là đủ.
- **Firebase Cloud Messaging cho app:** cần tài khoản Firebase và Apple Developer. Để sau.

## Hệ quả
- Tin nhắn và ảnh báo lỗi cũ được migration `20261226150000_inbox` chuyển sang hộp thư, rồi bỏ cột cũ trong `incident_reports`.
- iPhone chỉ nhận thông báo đẩy khi web đã được thêm vào Màn hình chính. Bản dev không có service worker nên phải thử trên bản build, qua HTTPS hoặc localhost.
- Kiểm chứng: `incidents.e2e-spec.ts`, `streak.e2e-spec.ts`, `chapter-check.e2e-spec.ts`, `frontend/src/lib/coral.test.ts`.
