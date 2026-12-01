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

## Tính năng AI
Hai cách bật, chọn bằng `AI_PROVIDER`. Không bật, hết lượt, AI lỗi/hết giờ/từ chối thì hệ thống tự dùng phương án dự phòng.

- **Claude API** (mặc định, trả phí): đặt `ANTHROPIC_API_KEY` (model `claude-opus-5-5`).
- **AI chạy trên máy, miễn phí ([Ollama](https://ollama.com))**: cài Ollama, chạy `ollama pull qwen2.5:3b`, rồi đặt `AI_PROVIDER=ollama` (tùy chọn `OLLAMA_MODEL`, `OLLAMA_URL`; mặc định `qwen2.5:3b`, `http://localhost:11434`). Trong cụm production chạy bằng Docker, backend gọi Ollama trên máy chủ qua `http://host.docker.internal:11434` (đã cấu hình sẵn). Model nhỏ không đọc được PDF: chọn bài học hoặc dán nội dung. Chất lượng thực đo ở [hieu-nang.md](docs/hieu-nang.md#ai-chạy-trên-máy-ollama).

| Tính năng | Ai dùng | Dự phòng khi AI không phản hồi |
|---|---|---|
| Sinh câu hỏi từ tài liệu (PDF/txt/md/bài học) → câu **chờ duyệt** | Giảng viên | Báo lỗi rõ ràng, soạn tay hoặc import Excel |
| Giải thích đáp án dựa trên bài học liên quan (cache theo câu) | Học viên (câu đã làm) | Giải thích của giảng viên + trích đoạn bài học |
| Gợi ý ôn theo điểm yếu (chọn câu bằng thuật toán, lời khuyên bằng AI) | Học viên | Lời khuyên soạn sẵn; việc chọn câu không phụ thuộc AI |
| Trợ lý AI (nút nổi góc phải mọi trang): hỏi đáp nhiều lượt, tra tài liệu trên web có dẫn link, chữ hiện dần | Mọi người đã đăng nhập; **khóa khi đang trong giờ thi** | Báo lỗi trong khung chat. Chỉ chạy với Claude API |

Giới hạn mỗi người trong 24 giờ: `AI_LIMIT_GENERATE`, `AI_LIMIT_EXPLAIN`, `AI_LIMIT_ADVICE`, `AI_LIMIT_CHAT` (mặc định 20/30/10/50), chỉ tính lượt AI trả lời thành công, cộng giới hạn 10 lần/phút. Mọi lần gọi ghi vào bảng `ai_usages` (kèm số token) để theo dõi chi phí.
