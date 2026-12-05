# ADR-007: Chuyển AI sang Gemini API, bỏ Claude và Ollama

## Trạng thái
Accepted. Thay thế một phần ADR-006 (cách chọn model, nhà cung cấp); thay thế một phần ADR-005 (nhà cung cấp; nguyên tắc luôn có phương án dự phòng giữ nguyên).

## Ngày
2026-12-05

## Bối cảnh
- Dự án không có key Claude trả phí, nên Claude API chưa từng được gọi thật (ADR-005).
- Phương án thay thế là Ollama `qwen2.5:3b` chạy trên máy (ADR-005, cập nhật 27/11) có chất lượng thấp ở các việc cần phân loại. Đo thật trên 45 câu Lịch sử: gửi theo lô 15 câu thì model trả cùng một mục cho mọi câu (`chapter 0, MEDIUM, sure true`); ép chọn tên chương theo lô 5 câu thì gắn đúng khoảng 20/45 câu theo chấm tay. Số đo sinh câu và rà soát cũng thấp (xem `docs/hieu-nang.md`, mục lịch sử).
- Cần một nhà cung cấp có gói miễn phí để phát triển và demo. Key Gemini đã kiểm ngày 05/12/2026: danh sách model trả HTTP 200; đầu ra JSON theo schema và streaming SSE chạy được trên `gemini-3.5-flash-lite` và `gemini-3.8-flash`.

## Quyết định
- Chỉ còn **Gemini API**, gọi bằng REST với `fetch` sẵn có của Node, không thêm SDK. Cài đặt `GeminiAiClient` giữ nguyên interface `AiClient` (ADR-005), nên service và test dùng `AI_CLIENT` giả không đổi.
- Gỡ `@anthropic-ai/sdk`, `ollama-client.ts` và các biến `AI_PROVIDER`, `ANTHROPIC_*`, `OLLAMA_*`.
- Biến mới: `GEMINI_API_KEY` (bắt buộc để bật AI), `GEMINI_MODEL` (mặc định `gemini-3.8-flash`, tác vụ nặng và chat), `GEMINI_MODEL_FAST` (mặc định `gemini-3.5-flash-lite`, tác vụ ngắn). Cách chia tác vụ theo model giữ như ADR-006.
- Đầu ra có cấu trúc dùng JSON schema (`responseJsonSchema`); chat stream bằng `streamGenerateContent?alt=sse`; hỗ trợ đọc PDF qua `inlineData`.
- `webSearch = false`: Google Search grounding không có ở gói miễn phí, nên chat không tra web và giao diện ghi rõ.
- Lỗi mạng, hết hạn mức (HTTP 429 `RESOURCE_EXHAUSTED`), bị chặn an toàn hoặc đầu ra hỏng vẫn đi đường dự phòng của ADR-005. Hạn mức gói miễn phí xem tại https://aistudio.google.com/rate-limit, không ghi số ở đây vì Google có thể đổi.

## Hệ quả
- **Mất AI chạy offline**: demo cần mạng và key.
- **Điều khoản gói miễn phí**: "Do not submit sensitive, confidential, or personal information to the Unpaid Services"; Google dùng nội dung để cải thiện sản phẩm và "human reviewers may read, annotate, and process your API input and output". Vì vậy gói miễn phí chỉ dùng với dữ liệu mẫu. Khi có học viên thật cần key của gói trả phí (không dùng prompt/response để cải thiện sản phẩm).
- Không có tra web ở gói miễn phí.
- Hỗ trợ đọc PDF trở lại (Ollama không có).
- Chất lượng đầu ra Gemini **chưa đo** bằng bộ đo trong `backend/scripts/fixtures/`; bước giảng viên duyệt câu AI vẫn bắt buộc. Cache giải thích gắn với model nên đổi model thì giải thích lại.
- Test và CI không gọi Gemini thật (dùng `fetch` giả và `test/fake-ai.ts`).

## Cập nhật 2026-12-05: chat giữ Ollama
**Quyết định (người dùng):** khung chat học viên chạy bằng Ollama trên máy khi `CHAT_PROVIDER=ollama` (`ChatService` dùng `OllamaAiClient`, token `CHAT_AI_CLIENT`); mọi tính năng AI khác vẫn dùng Gemini (`AI_CLIENT`). Để trống `CHAT_PROVIDER` thì chat dùng Gemini như phần còn lại. Biến: `CHAT_PROVIDER`, `OLLAMA_URL` (mặc định `http://localhost:11434`), `OLLAMA_MODEL` (mặc định `qwen2.5:3b`).

**Lý do:** gói miễn phí của Gemini cấm gửi thông tin cá nhân và cho người đọc xem nội dung, còn chat chứa dữ liệu học viên; chạy trên máy thì dữ liệu chat không rời hệ thống. Các phần khác của ADR này giữ nguyên: câu "Gỡ ... `ollama-client.ts`, `OLLAMA_*`" ở trên là quyết định lúc đầu và nay chỉ còn đúng với các tính năng ngoài chat.
