# ADR-009: Chỉ giảng viên tạo khóa, lưu nháp, sự cố và bảo trì

## Trạng thái
Accepted; phần công bố lại sau khi khóa và xóa khóa đã thay bằng [ADR-010](ADR-010-duyet-khoa-hoc-va-ban-sua.md). Thay phần "admin tạo khóa và yêu cầu tạo khóa" và "admin xóa khóa" của [ADR-008](ADR-008-vai-tro-va-trang-thai-tai-khoan.md).

## Ngày
2026-12-26

## Bối cảnh
Khi tạo khóa bị lỗi, giảng viên phải gửi yêu cầu để admin tạo hộ. Cách này che mất lỗi thật, làm admin dính vào nội dung và không cho biết bao nhiêu người đang gặp cùng một lỗi. Nội dung soạn dở mất khi tải lại trang. Khóa vi phạm bị admin ẩn thì giảng viên tự công bố lại được.

## Quyết định
- **Chỉ giảng viên tạo và soạn khóa của mình.** Admin và học viên gọi `POST /manage/courses` nhận 403. Bỏ `instructorId` và toàn bộ `/manage/course-requests`. Bảng `course_requests` giữ lại, không còn code dùng.
- **Admin khóa khóa học vi phạm** (`PUT`/`DELETE /manage/courses/:id/lock`, kèm lý do): khóa bị ẩn và giảng viên không công bố lại được, nhưng vẫn sửa nội dung để khắc phục. Mở khóa không tự công bố lại. Kỳ thi chính thức vẫn chạy theo lịch, như khi ẩn.
- **Admin chỉ xóa khóa khi giảng viên đã gửi yêu cầu xóa**, ngược lại trả 409.
- **Lưu nháp** ở `course_drafts`, id do trình duyệt sinh:
  - Khóa mới soạn trọn trên nháp. `POST /manage/courses` với `draftId` tạo khóa, chương, mục trong một transaction; khóa dùng lại id của nháp nên gửi lặp không tạo hai khóa.
  - Sửa bài của khóa đã có thì mỗi bài một nháp (`course_id`, `lesson_key`). Học viên chỉ thấy khi bấm Lưu.
  - Mỗi lần gõ ghi ngay vào `localStorage`, 1,2 giây sau gửi server; server nhận thì xóa bản tạm. Server lỗi thì báo rõ và thử lại mỗi 15 giây.
  - `version` và `editor_id` chống hai tab ghi đè nhau: bản ghi từ tab khác với version cũ nhận 409 `DRAFT_CONFLICT`, người dùng chọn giữ bản nào.
- **Báo lỗi và sự cố.** Lỗi 5xx và mất mạng hiện nút "Báo lỗi cho admin"; lỗi 4xx thì không. Báo lỗi cùng chức năng và mã lỗi gom vào một sự cố chưa khắc phục, bảo đảm bằng chỉ mục duy nhất có điều kiện `incidents_one_open`. Mỗi giảng viên một dòng (`incident_id`, `user_id` duy nhất), báo lại chỉ tăng `report_count`. Người gửi và thời gian lấy ở server.
- **Trạng thái** chỉ đi Mới, Đang xử lý, Đã khắc phục. Sự cố tạo khóa không đóng được khi còn bảo trì. Đóng sự cố thì tạo thông báo cho mọi người đã báo trong cùng transaction.
- **Bảo trì** chỉ có cho chức năng tạo khóa: có dòng trong `feature_maintenance` là đang bảo trì, `POST /manage/courses` trả 503 `FEATURE_MAINTENANCE`. Quá giờ dự kiến không tự mở, chỉ đánh dấu "Quá hạn" trong mục Hộp thư & Báo cáo.

## Phương án đã cân nhắc
- **Tạo khóa thật ngay từ đầu làm nháp:** không cần bảng nháp, nhưng khi bảo trì thì không lưu được khóa mới, và tự lưu bài của khóa đang công bố sẽ lộ nội dung dở dang.
- **Job hẹn giờ nhắc admin:** không cần, trang admin tự so giờ khi hỏi trạng thái mỗi phút.
- **Thông báo qua WebSocket:** hỏi lại mỗi phút là đủ cho việc này.

## Hệ quả
- Người gặp lỗi mà không bấm báo thì không được đếm và không nhận thông báo.
- Tài liệu đính kèm chỉ tải lên được sau khi khóa đã tạo.
- Nháp giữ tạm trên trình duyệt mất nếu người dùng xóa dữ liệu trình duyệt; giao diện có cảnh báo.
- Mất mạng hoàn toàn thì báo lỗi cũng không gửi được, giảng viên phải bấm gửi lại.
- Mỗi giảng viên giữ tối đa 50 nháp.
- Migration `20261226120000_course_incidents` chỉ thêm bảng và cột.
- Kiểm chứng: `backend/test/incidents.e2e-spec.ts`, `backend/test/roles.e2e-spec.ts`, `frontend/src/lib/draft-saver.test.ts`.
