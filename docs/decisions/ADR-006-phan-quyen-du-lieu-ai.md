# ADR-006: Phân quyền dữ liệu AI cho giảng viên và học viên, cách chọn model

> Đã được thay thế một phần bởi [ADR-007](ADR-007-chuyen-sang-gemini.md): nhà cung cấp và tên model nay là Gemini; phần phân quyền dữ liệu vẫn hiệu lực.

## Trạng thái
Proposed (chờ duyệt cùng kế hoạch GĐ7)

## Ngày
2026-12-02

## Bối cảnh
GĐ7 mở rộng AI cho cả hai vai trò (FR-21..FR-32). Hai rủi ro mới so với ADR-005:
1. **Học viên được sinh nội dung chưa ai kiểm duyệt.** Nếu câu này lọt vào ngân hàng chung, đề thi chính thức hay thống kê năng lực thì làm sai lệch đánh giá. Nếu học viên khác thấy được thì lộ dữ liệu cá nhân.
2. **AI nằm gần luồng thi.** Học viên có thể nhờ AI trong giờ thi; AI có thể được đưa đáp án của kỳ thi đang diễn ra.

Ngoài ra, model đang hard-code `claude-opus-5-5` cho mọi tác vụ. Đây là model đắt nhất trong nhóm phù hợp, trong khi phần lớn tác vụ (giải thích, lời khuyên, tóm tắt) là việc ngắn.

## Quyết định

### Dữ liệu cá nhân của học viên
- **Câu cá nhân lưu trong bảng `questions`** với `owner_id` = học viên và `status = PERSONAL`, gom theo `question_sets`. DB có ràng buộc kiểm tra: `status = PERSONAL` khi và chỉ khi `owner_id IS NOT NULL`.
- Những truy vấn đã lọc `status = ACTIVE` (sinh đề thi chính thức, chọn câu ôn tập và thi thử) tự loại câu cá nhân. Những truy vấn chưa lọc theo trạng thái phải thêm `owner_id IS NULL`: danh sách ngân hàng của giảng viên, SQL thống kê năng lực, đếm câu khi xóa chủ đề. Mọi API đọc câu cá nhân kiểm tra `owner_id = người gọi`, trả 404 (không phải 403) với câu của người khác để không lộ câu đó tồn tại.
- **Đề xuất cho giảng viên** chép thành câu mới `DRAFT`, `owner_id = null`, ghi `proposed_by_id`. Giảng viên duyệt như câu AI thường.
- Kiểm chứng bằng e2e: học viên A không đọc được câu của B; câu cá nhân không xuất hiện trong ngân hàng giảng viên, đề thi chính thức, thống kê năng lực.

### Khóa AI trong giờ thi
- Một guard dùng chung cho **mọi** route AI của học viên (chat, sinh câu cá nhân, đề thi thử AI, phân tích, giải thích, gợi ý). Guard trả **423 Locked** kèm `code: "EXAM_IN_PROGRESS"` khi người gọi có:
  - lượt thi chính thức `IN_PROGRESS` chưa quá `deadline_at` (gia hạn đã cập nhật cột này), hoặc
  - lượt thi thử (MOCK) chưa nộp, chưa quá `deadline_at`.
- Chat hiện trả 403 cho trường hợp này; đổi sang 423 cho thống nhất.
- **AI chỉ nhận đáp án của câu đã chấm cho chính người hỏi**, hoặc của câu thuộc khóa mà giảng viên đang quản lý. Tóm tắt kỳ thi (FR-27) chỉ chạy khi kỳ thi đã đóng và mọi bài đã chấm.

### AI chỉ đề xuất cấu hình, server quyết định
- Đề thi thử AI (FR-29): AI trả JSON `{ rules: [{ topic, difficulty, count }], durationMin, includePersonal }`. Server ánh xạ tên chủ đề sang chủ đề của khóa, kiểm tra schema và giới hạn (tổng ≤ 50 câu, 5–180 phút), rồi chọn câu bằng thuật toán MOCK sẵn có. Sai schema hoặc chủ đề không tồn tại thì từ chối, không tạo đề.
- Ma trận đề cho giảng viên (FR-26) cũng vậy: AI đề xuất, server đếm câu ACTIVE để báo chỗ thiếu.

### Chọn model
| Biến | Mặc định | Dùng cho |
|---|---|---|
| `ANTHROPIC_MODEL` | `claude-sonnet-5-5` | Sinh câu hỏi, rà soát câu, ma trận đề, chat |
| `ANTHROPIC_MODEL_FAST` | `claude-haiku-5-5` | Giải thích, lời khuyên, tóm tắt, cấu hình đề thi thử, phân tích sau thi |
| `OLLAMA_MODEL` | `qwen2.5:3b` | Mọi tác vụ khi `AI_PROVIDER=ollama` |

- Giá tham khảo theo bảng giá Anthropic (12/2026): Sonnet 5.5 là 2/10 USD cho một triệu token vào/ra, Haiku 5.5 là 0,10/0,50 USD (prompt dưới 100K token), Opus 5.5 hiện tại là 4/20 USD. Số tiền thật sẽ đo trong GĐ7, không ước lượng ở đây.
- Sonnet 5.5 bật `fallbacks: "default"` khi bị từ chối. Haiku 5.5 không có cơ chế này, nên bị từ chối thì quy về `AiUnavailableError` và dùng dự phòng như ADR-005.
- Ollama chỉ một model, vì máy demo có 4 GB VRAM và không nạp được hai model cùng lúc. Tính năng không làm được trên Ollama (tra web, đọc PDF) được ghi rõ trên giao diện.
- `ai_usages` thêm cột `model`. Cache giải thích và nhận xét gắn với model (đã có với `ai_explanations`).

## Phương án đã cân nhắc
- **Bảng riêng `personal_questions`**: tách biệt theo cấu trúc nên an toàn hơn, nhưng phải viết lại luồng ôn tập, chấm và sổ câu sai, và `practice_answers` phải trỏ tới hai bảng. Loại vì gấp đôi code ở phần đã ổn định; rủi ro rò rỉ được kiểm soát bằng danh sách truy vấn cần sửa ở trên và e2e.
- **Lưu đề thi thử AI thành `exam_blueprints` của học viên**: bảng này thuộc giảng viên và hiện trong màn quản lý của họ. Loại; dùng `practice_attempts.spec`.
- **Khóa AI bằng kiểm tra trong từng service**: dễ quên ở route mới. Loại; dùng guard dùng chung.
- **Giữ một model cho mọi tác vụ**: đơn giản nhất nhưng đắt cho tác vụ ngắn. Loại.

## Hệ quả
- Thêm `PERSONAL` vào enum trạng thái câu hỏi: mọi chỗ `switch` theo trạng thái phải xử lý thêm một nhánh.
- Thêm route AI mới mà quên guard thì lộ. Giảm bằng e2e liệt kê mọi route AI của học viên và gọi thử khi đang thi.
- Đổi model mặc định làm cache giải thích cũ (Opus) hết hiệu lực: lần đầu mở sẽ giải thích lại.
