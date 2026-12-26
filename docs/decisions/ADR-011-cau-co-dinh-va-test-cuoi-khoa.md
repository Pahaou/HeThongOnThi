# ADR-011: Câu cố định của chương và bài test cuối khóa

## Trạng thái
Accepted

## Ngày
2026-12-26

## Bối cảnh
Bài kiểm tra chương bốc ngẫu nhiên 10 câu từ ngân hàng nên mỗi lần làm là một đề khác, giảng viên không biết học viên bị hỏi gì. Khóa học chưa có mốc hoàn thành. Lời giải tự hiện sau mỗi câu làm học viên đọc lướt.

## Quyết định
- Bảng `chapter_questions` giữ đúng 10 câu giảng viên chọn cho mỗi chương. Một câu chỉ thuộc một chương trong khóa. Lưu dần được, nhưng thiếu một chương là không gửi duyệt được.
- Câu cố định là nội dung phải duyệt: khóa đã đăng thì đổi qua bản sửa, và câu đang dùng không sửa nội dung hay xóa thẳng trong ngân hàng (409). Lời giải thì sửa được.
- Mỗi lần làm chỉ đảo thứ tự câu và phương án. Câu có phương án nhắc tới phương án khác ("Cả A và B đúng", "Tất cả các phương án trên") giữ nguyên thứ tự; nhận ra bằng mẫu chữ trong `refersToOtherOptions`.
- Vì làm lại vẫn 10 câu đó, bài chưa đạt chỉ báo câu nào sai. Đáp án và nút AI mở khi đúng cả 10.
- **Test cuối khóa** (`FINAL_TEST`) gom câu cố định của mọi chương lúc bấm làm bài, không lưu đề riêng. Mở khi mọi chương có `chapter_progress`. Nộp bài ghi `enrollments.completed_at` một lần; điểm cao nhất tính từ các lượt làm.
- Câu nằm trong bài thi chưa nộp không lộ đáp án ở nơi khác: ôn tập, sổ câu sai, AI và trợ giảng đều kiểm tra `openTestQuestionIds`.
- API không trả lời giải cho học viên nữa. Lời giải vẫn nằm trong database và được đưa cho AI làm căn cứ, cũng là phương án dự phòng khi AI không trả lời.

## Hệ quả
- Migration `20261226140000_fixed_chapter_questions` chọn sẵn 10 câu hợp lệ đầu tiên gắn với chương, thiếu thì lấy thêm ở chủ đề cùng tên. Chương vẫn thiếu thì trang soạn báo giảng viên; học viên chưa làm được bài kiểm tra chương đó.
- `chapter_progress` cũ giữ nguyên.
- Kiểm chứng: `chapter-check.e2e-spec.ts`, `course-review.e2e-spec.ts`, `question-pool.spec.ts`.
