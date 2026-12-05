# HTON – Hệ thống học tập và ôn thi trực tuyến tích hợp AI

Stack: React + Vite (frontend), NestJS (backend), PostgreSQL, Redis.

## Cấu trúc
```
frontend/   React + TypeScript (Vite)
backend/    NestJS API, prefix /api
docs/       Đặc tả, ERD, kiến trúc, quy ước
docker-compose.yml   Postgres + Redis cho môi trường dev
```

## Chạy dev
```bash
cp .env.example .env
docker compose up -d          # Postgres :5432, Redis :6379

cd backend
cp .env.example .env          # đổi JWT_ACCESS_SECRET
npm install                   # tự chạy prisma generate
npx prisma migrate dev        # tạo bảng
npx prisma db seed            # tạo tài khoản admin
npm run start:dev             # http://localhost:3000/api/health

cd frontend && npm install && npm run dev         # http://localhost:5173
```
Frontend proxy `/api` sang backend.

Tài khoản do seed tạo:

| Vai trò | Email | Mật khẩu |
|---|---|---|
| Admin | `admin@hton.local` | `Admin@123` (đổi trong `backend/.env`) |
| Giảng viên | `gv@hton.local` | `Giangvien@123` |
| Học viên | `hv@hton.local` | `Hocvien@123` |

Seed cũng tạo hai khóa học mẫu đã công bố ("Nhập môn lập trình Web", "JavaScript cơ bản") và lộ trình "Lập trình Web từ con số 0" gồm hai khóa đó.

File đính kèm lưu ở `backend/uploads/` (đổi bằng `UPLOAD_DIR`), chỉ tải được qua API có kiểm tra quyền.

## Kiểm thử
```bash
cd backend
npm test            # unit test
npm run test:e2e    # e2e, cần Postgres đang chạy
```

## Xác thực
- Access token JWT 15 phút, gửi qua header `Authorization: Bearer`. Frontend chỉ giữ trong bộ nhớ.
- Refresh token ngẫu nhiên trong cookie `httpOnly`, `SameSite=Strict`, `Path=/api/auth`; DB chỉ lưu SHA-256.
- Mỗi lần refresh sẽ xoay vòng token. Dùng lại token đã thu hồi thì toàn bộ chuỗi phiên bị thu hồi.
- Mọi API mặc định cần đăng nhập; route công khai gắn `@Public()`, giới hạn vai trò bằng `@Roles(...)`.
- Rate limit: 10 lần/phút cho đăng ký và đăng nhập, 300 lần/phút cho các API khác.

## Tài liệu
- [Hướng dẫn sử dụng (học viên, giảng viên, giám thị)](docs/huong-dan.md)
- [Kịch bản demo](docs/demo.md)
- [Đặc tả yêu cầu](docs/dac-ta.md)
- [ERD](docs/erd.md)
- [Kiến trúc](docs/kien-truc.md)
- [Quy ước nhánh và commit](docs/quy-uoc.md)
- [Triển khai production (Docker, HTTPS, sao lưu, rollback)](docs/trien-khai.md)
- [Quyết định kiến trúc (ADR)](docs/decisions/)
- [Hiệu năng và kịch bản sự cố](docs/hieu-nang.md)
- [Rà soát bảo mật](docs/bao-mat.md)

## Dữ liệu câu hỏi
Ngoài câu giảng viên tự soạn, có thể nạp câu trắc nghiệm CNTT từ **VMLU** (Vietnamese Multitask Language Understanding) của Zalo AI và JAIST: [github.com/ZaloAI-Jaist/VMLU](https://github.com/ZaloAI-Jaist/VMLU), giấy phép MIT (Copyright (c) 2023 Zalo AI and JAIST). Dữ liệu tải về không commit vào repo.

```bash
cd backend && mkdir -p scripts/data/vmlu && cd scripts/data/vmlu
for f in test valid train; do curl -sSLO https://huggingface.co/datasets/tridm/VMLU/resolve/main/$f.jsonl; done
cd ../../.. && npx ts-node scripts/vmlu-to-xlsx.ts            # mặc định 6 môn CNTT, ghi vào scripts/data/vmlu/out/
npx ts-node scripts/vmlu-to-xlsx.ts --subjects 13,20 --out ./out
```
Sau đó vào ngân hàng câu hỏi của khóa học → **Nhập từ Excel** → chọn file sinh ra. Chủ đề là tên môn.

Kết quả chạy ngày 02/12/2026 (bản sao trên Hugging Face `tridm/VMLU`):
- `test.jsonl` 9.833 câu nhưng **0 câu có đáp án**: VMLU giấu đáp án tập test để chấm bảng xếp hạng. Chỉ `valid.jsonl` (744/744) và `train.jsonl` (303/303) dùng được.
- 6 môn CNTT lấy được **98 câu**: Tin học ứng dụng 20, Kiến trúc máy tính 20, Mạng máy tính 18, Toán rời rạc 2, Nhập môn lập trình 18, Hệ điều hành 20. Bỏ 15 câu có công thức LaTeX (gần hết môn Toán rời rạc, viết tập hợp bằng `\left \{ … \right \}`), không câu nào trùng hoặc có ảnh.
- Mọi dòng đầu ra qua `parseRow()` của tính năng import (0 lỗi); đã nhập thử 98 câu qua màn Nhập từ Excel trên DB dev.
- VMLU không có độ khó: mọi câu là "Trung bình", loại "Một đáp án", phần giải thích ghi mã câu gốc để tra lại.

## Tính năng AI
Các tính năng AI dùng **Gemini API** của Google ([ADR-007](docs/decisions/ADR-007-chuyen-sang-gemini.md)); riêng **khung chat** có thể chạy bằng **Ollama** trên máy (xem bên dưới). Không có key, hết lượt, AI lỗi/hết giờ/từ chối thì hệ thống tự dùng phương án dự phòng.

- **Lấy key:** tạo tại [Google AI Studio](https://aistudio.google.com/apikey), đặt `GEMINI_API_KEY` (bắt buộc để bật AI; không có thì AI tắt và mọi tính năng dùng dự phòng). Hạn mức lượt gọi của gói miễn phí xem tại https://aistudio.google.com/rate-limit.
- **Model theo tác vụ** ([ADR-006](docs/decisions/ADR-006-phan-quyen-du-lieu-ai.md)): `GEMINI_MODEL` (mặc định `gemini-3.8-flash`) cho sinh câu hỏi, rà soát, ma trận đề và chat; `GEMINI_MODEL_FAST` (mặc định `gemini-3.5-flash-lite`) cho giải thích, gợi ý, tóm tắt. Mỗi lượt gọi ghi tên model vào `ai_usages.model`.
- **Đọc PDF** được hỗ trợ (gửi thẳng tệp cho Gemini). Chat trả lời chữ hiện dần (SSE) nhưng **không tra web** (tra web bằng Google Search không có ở gói miễn phí); chat chạy bằng Ollama cũng không tra web.
- **Chat bằng Ollama (khuyến nghị khi có học viên thật):** gói miễn phí của Gemini cấm gửi thông tin cá nhân, mà khung chat chứa dữ liệu học viên, nên chat nên chạy trên máy. Cài [Ollama](https://ollama.com), chạy `ollama pull qwen2.5:3b`, đặt `CHAT_PROVIDER=ollama` (tùy chọn `OLLAMA_URL`, mặc định `http://localhost:11434`, trong Docker compose là `http://host.docker.internal:11434`; `OLLAMA_MODEL`, mặc định `qwen2.5:3b`). Để trống `CHAT_PROVIDER` thì chat cũng dùng Gemini. Mọi tính năng AI khác luôn dùng Gemini ([ADR-007](docs/decisions/ADR-007-chuyen-sang-gemini.md), mục cập nhật 05/12).
- **Cảnh báo gói miễn phí:** theo điều khoản của Google, "Do not submit sensitive, confidential, or personal information to the Unpaid Services"; Google dùng nội dung để cải thiện sản phẩm và "human reviewers may read, annotate, and process your API input and output". Gói miễn phí chỉ để phát triển và demo với dữ liệu mẫu; khi có học viên thật cần key của gói trả phí (gói trả phí không dùng prompt/response để cải thiện sản phẩm).

Nguyên tắc chung ([dac-ta.md mục 7](docs/dac-ta.md), [ADR-006](docs/decisions/ADR-006-phan-quyen-du-lieu-ai.md)): AI chỉ **đề xuất**, chấm điểm và chọn câu cho đề luôn do server làm; mọi tính năng AI của học viên **bị khóa (423)** khi đang thi chính thức hoặc thi thử tính giờ; đầu ra có cấu trúc được kiểm tra bằng schema, phần sai bị loại và báo số lượng.

**Giảng viên**

| Tính năng | Lượt/24 giờ (biến) | Dự phòng khi AI không phản hồi |
|---|---|---|
| Sinh câu hỏi từ tài liệu (PDF/txt/md/bài học/đoạn dán): chọn loại câu, dùng câu đã duyệt làm mẫu, loại câu trùng, kèm đoạn căn cứ → câu **chờ duyệt** | 20 (`AI_LIMIT_GENERATE`) | Báo lỗi rõ ràng, soạn tay hoặc import Excel |
| Rà soát câu chờ duyệt / câu import: gắn cờ nghi sai đáp án, nhiều đáp án đúng, mơ hồ, phủ định kép, trùng ý (chỉ cảnh báo) + duyệt/loại hàng loạt | 20 (`AI_LIMIT_REVIEW`) | Báo lỗi; câu vẫn duyệt được |
| Viết giải thích cho câu còn thiếu (đề xuất, bấm Dùng/Bỏ) | 10 (`AI_LIMIT_FILL_EXPLANATIONS`) | Báo lỗi; tự viết |
| Đề xuất ma trận đề thi thử, báo ô thiếu câu, sinh bù từ nội dung bài học | 10 (`AI_LIMIT_BLUEPRINT`) | Báo lỗi; tự lập ma trận |
| Tóm tắt kết quả lớp sau kỳ thi (số liệu server tính, AI diễn giải) | 10 (`AI_LIMIT_EXAM_SUMMARY`) | Số liệu + nhận xét soạn sẵn |

**Học viên**

| Tính năng | Lượt/24 giờ (biến) | Dự phòng khi AI không phản hồi |
|---|---|---|
| Giải thích đáp án dựa trên bài học liên quan (cache theo câu) | 30 (`AI_LIMIT_EXPLAIN`) | Giải thích của giảng viên + trích đoạn bài học |
| Gợi ý ôn theo điểm yếu (chọn câu bằng thuật toán, lời khuyên bằng AI) | 10 (`AI_LIMIT_ADVICE`) | Lời khuyên soạn sẵn |
| Bộ câu cá nhân soạn bằng AI (chỉ mình thấy, "AI tạo – chưa kiểm duyệt", không tính năng lực), báo câu sai, đề xuất cho giảng viên | 10 (`AI_LIMIT_PERSONAL_QUESTIONS`) | Báo lỗi |
| Đề thi thử từ yêu cầu bằng lời (AI chỉ cấu hình ma trận) và đề theo điểm yếu (không gọi AI) | 10 (`AI_LIMIT_MOCK`) | Báo lỗi; chọn đề có sẵn |
| Nhận xét sau thi thử + kế hoạch 7 ngày gắn bài học/đề có thật | 10 (`AI_LIMIT_MOCK_ANALYSIS`) | Nhận xét soạn sẵn |

**Mọi người đã đăng nhập:** trợ lý chat (nút nổi góc phải), lưu lịch sử, hỏi kèm bài học đang xem hoặc các câu đã chấm của lượt ôn; không tra web (giao diện ghi rõ). 50 lượt (`AI_LIMIT_CHAT`).

Chỉ tính lượt AI trả lời thành công, cộng giới hạn 10 lần/phút. Mọi lần gọi ghi vào bảng `ai_usages` kèm model và số token để theo dõi chi phí. Số đo thời gian và token trước đây (trên Ollama, khi mọi tính năng còn chạy bằng Ollama) giữ làm lịch sử ở [hieu-nang.md](docs/hieu-nang.md); chưa đo lại trên Gemini.

**Trước buổi demo:** `cd backend && npx ts-node scripts/ai-warmup.ts` (cụm production: `node dist-seed/scripts/ai-warmup.js` trong container backend) kiểm tra key và sinh sẵn cache giải thích cho đề thi thử mẫu.
