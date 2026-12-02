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
Hai cách bật, chọn bằng `AI_PROVIDER`. Không bật, hết lượt, AI lỗi/hết giờ/từ chối thì hệ thống tự dùng phương án dự phòng.

- **Claude API** (mặc định, trả phí): đặt `ANTHROPIC_API_KEY`. Model theo tác vụ ([ADR-006](docs/decisions/ADR-006-phan-quyen-du-lieu-ai.md)): `ANTHROPIC_MODEL` (mặc định `claude-sonnet-5-5`) cho sinh câu hỏi và chat, `ANTHROPIC_MODEL_FAST` (mặc định `claude-haiku-5-5`) cho giải thích, gợi ý, tóm tắt. Mỗi lượt gọi ghi tên model vào `ai_usages.model`.
- **AI chạy trên máy, miễn phí ([Ollama](https://ollama.com))**: cài Ollama, chạy `ollama pull qwen2.5:3b`, rồi đặt `AI_PROVIDER=ollama` (tùy chọn `OLLAMA_MODEL`, `OLLAMA_URL`; mặc định `qwen2.5:3b`, `http://localhost:11434`). Trong cụm production chạy bằng Docker, backend gọi Ollama trên máy chủ qua `http://host.docker.internal:11434` (đã cấu hình sẵn). Model nhỏ không đọc được PDF: chọn bài học hoặc dán nội dung. Chất lượng thực đo ở [hieu-nang.md](docs/hieu-nang.md#ai-chạy-trên-máy-ollama).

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

**Mọi người đã đăng nhập:** trợ lý chat (nút nổi góc phải), lưu lịch sử, hỏi kèm bài học đang xem hoặc các câu đã chấm của lượt ôn; Claude tra web có dẫn link, Ollama không tra web (giao diện ghi rõ) và chỉ nhớ các lượt gần nhất vừa ngữ cảnh 8K token. 50 lượt (`AI_LIMIT_CHAT`).

Chỉ tính lượt AI trả lời thành công, cộng giới hạn 10 lần/phút. Mọi lần gọi ghi vào bảng `ai_usages` kèm model và số token để theo dõi chi phí. Thời gian và token đo thật trên Ollama: [hieu-nang.md](docs/hieu-nang.md#ai-chạy-trên-máy-ollama).

**Trước buổi demo:** `cd backend && npx ts-node scripts/ai-warmup.ts` (cụm production: `node dist-seed/scripts/ai-warmup.js` trong container backend) nạp model và sinh sẵn cache giải thích cho đề thi thử mẫu.
