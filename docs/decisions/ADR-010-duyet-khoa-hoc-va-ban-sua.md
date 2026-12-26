# ADR-010: Duyệt khóa học, bản sửa và xóa mềm

## Trạng thái
Accepted

## Ngày
2026-12-26

## Bối cảnh
Giảng viên tự công bố khóa và sửa thẳng khóa đang có người học, nên nội dung chưa kiểm tra tới được học viên. Xóa khóa hay xóa mục là xóa cứng, kéo theo tiến độ và lượt ôn.

## Quyết định
- **Trạng thái duyệt** `courses.review_status`: Nháp, Chờ duyệt, Đã đăng, Bị từ chối (kèm lý do). `published` vẫn là cờ "đang hiện với học viên" mà mọi truy vấn cũ đang dùng; đã duyệt mà không `published` là khóa bị admin ẩn. Chỉ bước duyệt mới đăng được khóa mới.
- **Đang chờ duyệt thì nội dung đứng yên.** Duyệt phải gửi kèm `updatedAt` của bản đã xem, giảng viên rút lại sửa rồi gửi lại thì nhận 409.
- **Bản sửa là một bản sao ẩn của khóa** (`revision_of_id`), mỗi khóa tối đa một bản đang mở. Trang soạn, tài liệu, nháp và trang xem trước chạy trên bản sao mà không cần code riêng. `source_id` nối chương, mục của bản sao với bản gốc.
- **Duyệt bản sửa là gộp vào khóa gốc** trong một transaction. Chương, mục cũ giữ nguyên id nên tiến độ, câu hỏi và link không đổi. Phần bị gỡ chuyển sang bản sao, và bản sao được đánh dấu xóa mềm để làm nơi lưu. Mọi truy vấn theo khóa vì thế tự bỏ qua phần đã gỡ.
- **Xóa khóa là xóa mềm** (`deleted_at`), vẫn cần giảng viên xin và admin đồng ý. Khóa có bài thi chính thức hoặc đơn mua vẫn không xóa được.
- File đính kèm dùng chung giữa bản sao và bản gốc, chỉ xóa khỏi đĩa khi không còn dòng nào dùng.
- Kết quả duyệt, từ chối, ẩn, khóa và xóa gửi vào `notifications` của giảng viên.

## Phương án đã cân nhắc
- **Lưu bản chờ duyệt dạng JSON trong `course_drafts`:** không thêm cột, nhưng phải viết lại mọi API soạn bài, tài liệu và trang xem trước cho dữ liệu JSON.
- **Cờ xóa trên từng chương, mục:** hơn 20 truy vấn phải nhớ lọc, quên một chỗ là lộ mục đã gỡ.

## Hệ quả
- Câu hỏi gắn với mục đã gỡ vẫn nằm trong ngân hàng của khóa. Mục mới chỉ gắn được câu hỏi sau khi bản sửa được duyệt.
- Đổi tên hay giá của khóa đã đăng cũng phải duyệt. Ngân hàng câu hỏi, đề thi thử và kỳ thi thì không.
- Migration `20261226130000_course_review` chỉ thêm cột và bỏ ràng buộc duy nhất của `storage_key`. Khóa đang hiện, đang bị khóa, hoặc từng có học viên hay đơn mua thành Đã đăng.
- Kiểm chứng: `backend/test/course-review.e2e-spec.ts`.
