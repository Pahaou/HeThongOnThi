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
npx prisma db seed            # tài khoản, khóa mẫu, giao diện và bộ dữ liệu 10 khóa (~40 giây, chạy lại không nhân đôi)
npm run start:dev             # http://localhost:3000/api/health

cd frontend && npm install && npm run dev         # http://localhost:5173
```
Frontend proxy `/api` sang backend.

Tài khoản do seed tạo:

| Vai trò | Email | Mật khẩu |
|---|---|---|
| Admin (tên hiển thị "Admin") | `admin123@gmail.com` | `Admin123` (đổi trong `backend/.env`) |
| Giảng viên | `gv@hton.local` | `Giangvien@123` |
| Giảng viên CNTT | `gv2@hton.local` | `Giangvien@123` |
| Giảng viên (Ngô Thị Tuyết Nhi) | `nhi1512@gmail.com` | `Giangvien@123` (máy đã có tài khoản này thì giữ mật khẩu cũ) |
| Học viên | `hv@hton.local` | `Hocvien@123` |

Seed cũng tạo hai khóa học mẫu đã công bố ("Nhập môn lập trình Web", "JavaScript cơ bản") và lộ trình "Lập trình Web từ con số 0" gồm hai khóa đó, logo/khẩu hiệu/banner mẫu, rồi nạp bộ dữ liệu ở mục dưới. Mọi bài học đều có câu hỏi ôn tập cuối bài (câu gắn với bài).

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
- Ô **Ghi nhớ đăng nhập**: có tick thì cookie giữ 30 ngày (`JWT_REFRESH_TTL_DAYS`), không tick thì là cookie phiên, đóng trình duyệt là phải đăng nhập lại (token ở DB cũng hết hạn sau 1 ngày).
- Mỗi lần refresh sẽ xoay vòng token. Dùng lại token đã thu hồi thì toàn bộ chuỗi phiên bị thu hồi.
- Mọi API mặc định cần đăng nhập; route công khai gắn `@Public()`, giới hạn vai trò bằng `@Roles(...)`.
- Tài khoản có trạng thái `PENDING`, `ACTIVE`, `DISABLED`: học viên tự đăng ký dùng được ngay, giảng viên tự đăng ký phải chờ admin duyệt ở trang Người dùng; admin cũng cấp được tài khoản giảng viên dùng ngay (`POST /api/users`); tài khoản chưa hoạt động đăng nhập bị 403. Bảng quyền ba vai trò ở [dac-ta.md](docs/dac-ta.md#quyền-theo-vai-trò), lý do ở [ADR-008](docs/decisions/ADR-008-vai-tro-va-trang-thai-tai-khoan.md).
- Rate limit: 10 lần/phút cho đăng ký và đăng nhập, 300 lần/phút cho các API khác.
- **Đăng nhập Google, Facebook** (bật khi đặt `GOOGLE_CLIENT_ID`; `FACEBOOK_APP_ID` và `FACEBOOK_APP_SECRET`): người mới chọn vai trò; email trùng tài khoản có sẵn thì phải nhập mật khẩu cũ hoặc mã gửi qua email mới liên kết. Cách lấy mã ở [trien-khai.md](docs/trien-khai.md), lý do ở [ADR-013](docs/decisions/ADR-013-avatar-va-lien-ket-google.md).

## Khóa học có phí (VNPay sandbox)
- Giảng viên đặt giá trong trang sửa khóa học: 0 là miễn phí, có phí từ 2.000 đến 10.000.000 VND.
- Học viên bấm **Mua khóa học** → `POST /api/courses/:id/checkout` tạo đơn (hết hạn sau 15 phút) và chuyển sang trang thanh toán VNPay. Chỉ IPN `GET /api/payments/vnpay/ipn` có chữ ký HMAC-SHA512 đúng mới ghi danh; trang quay về chỉ hiện thông báo và chờ tối đa 30 giây.
- Cấu hình: `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`. Đăng ký sandbox miễn phí tại https://sandbox.vnpayment.vn/devreg/ và khai IPN URL `https://<domain>/api/payments/vnpay/ipn` (VNPay yêu cầu HTTPS).
- Thẻ test (theo trang demo của VNPay sandbox): ngân hàng NCB, số thẻ `9704198526191432198`, tên `NGUYEN VAN A`, ngày phát hành `07/15`, OTP `123456`.
- Chạy trên máy thì VNPay không gọi được IPN về localhost: thanh toán xong, giả lập IPN bằng `cd backend && npx ts-node scripts/vnpay-ipn.ts` (đơn chờ mới nhất) hoặc thêm mã đơn.

## Tài liệu
- [Hướng dẫn sử dụng (học viên, giảng viên, giám thị, quản trị)](docs/huong-dan.md)
- [Kịch bản demo](docs/demo.md)
- [Đặc tả yêu cầu](docs/dac-ta.md)
- [ERD](docs/erd.md)
- [Kiến trúc](docs/kien-truc.md)
- [Quy ước nhánh và commit](docs/quy-uoc.md)
- [Triển khai production (Docker, HTTPS, sao lưu, rollback)](docs/trien-khai.md)
- [Quyết định kiến trúc (ADR)](docs/decisions/)
- [Hiệu năng và kịch bản sự cố](docs/hieu-nang.md)
- [Rà soát bảo mật](docs/bao-mat.md)

## Dữ liệu

Số câu trước và sau lần build dữ liệu. “Trước” lấy từ phiên bản Git ngay trước khi build; “sau” đã được xác nhận khi seed DB dev ngày 15/12/2026.

| Course | Before | After |
|---|---:|---:|
| Toán THPT | new | 1,925 |
| Nhập môn khoa học máy tính | 265 | 267 |
| Hệ thống máy tính, mạng và bảo mật | 171 | 172 |
| Lịch sử THPT | 1,896 | 1,896 |
| Địa lý THPT | 1,127 | 1,127 |
| Giáo dục công dân THPT | 1,786 | 1,786 |
| Tiếng Anh THPT | 2,438 | 2,453 |
| Sinh học THPT | 1,381 | 1,678 |
| Vật lý THPT | 1,230 | 1,800 |
| Hóa học THPT | 1,350 | 1,890 |
| Tiếng Trung | 65 | 65 |
| Tiếng Anh THCS | 32 | 32 |
| Ngữ văn THCS | 32 | 32 |
| Toán THCS | 32 | 32 |
### Bộ dữ liệu học – ôn – thi (`npm run seed:dataset`, đã nằm trong `npx prisma db seed`)
Nạp offline 10 khóa (2 CNTT, 8 THPT) gom thành lộ trình `/paths/on-thi-tong-hop`, thêm khóa Tiếng Trung HSK1–HSK3 đứng riêng (4 bài đọc, 65 câu) và 3 khóa cấp 2 soạn tay: Toán, Ngữ văn, Tiếng Anh THCS (lớp 6–9, mỗi lớp 1 bài đọc và 8 câu ôn tập, mỗi khóa 1 đề ôn nhanh 12 câu), cùng ba tài khoản mẫu: `gv@hton.local` (giảng viên sở hữu 8 khóa THPT và khóa Tiếng Trung), `gv2@hton.local` (giảng viên CNTT, sở hữu 2 khóa CNTT) và `hv@hton.local` (học viên được ghi danh cả 10 khóa trong lộ trình). Chạy lại trên DB đã seed bằng bản cũ thì hai khóa CNTT được chuyển từ `gv` sang `gv2`. Dữ liệu đã chuẩn hóa nằm trong `backend/prisma/dataset/*.json`; báo cáo build đầy đủ: [backend/prisma/dataset/BAO-CAO.md](backend/prisma/dataset/BAO-CAO.md).

```bash
cd backend
npm run seed:dataset                      # chạy lại không nhân đôi (khóa theo slug, câu theo nội dung + phương án)
npx ts-node scripts/dataset/check.ts      # mỗi đề ôn/kỳ thi sinh đề 5 lần, in số dòng các bảng
```

**Nguồn và giấy phép** (10 khóa CNTT và THPT chỉ dùng ba nguồn câu hỏi đầu):

| Nguồn | Dùng cho | Giấy phép |
|---|---|---|
| [VMLU](https://github.com/ZaloAI-Jaist/VMLU) (Zalo AI, JAIST) | 2 khóa CNTT | MIT |
| [MMLU tiếng Việt, VLSP 2023](https://huggingface.co/datasets/vlsp-2023-vllm/mmlu) | 2 khóa CNTT | chưa rõ (thẻ dataset không ghi); bản gốc `cais/mmlu` là MIT |
| [VNHSGE](https://github.com/Xdao85/VNHSGE) | 8 khóa THPT | chưa rõ (repo không có LICENSE) |
| Bài đọc: [vi.wikipedia.org](https://vi.wikipedia.org) | 65 bài đọc trong 10 khóa dữ liệu | CC BY-SA 4.0, ghi nguồn cuối mỗi bài |
| Nhóm tự soạn (`tieng-trung.json`; Bài 1 soạn bằng AI, chưa có người chuyên môn duyệt) | khóa Tiếng Trung | — |

Vì giấy phép MMLU tiếng Việt và VNHSGE chưa rõ, bộ dữ liệu chỉ dùng cho học tập và nghiên cứu. Bài học chỉ lấy từ Wikipedia; chương không có bài phù hợp thì bỏ bài đọc (2 chương). Video không tự đoán: tự điền vào `backend/scripts/dataset/videos.json`. Lời giải chỉ lấy từ nguồn; câu nhắc chữ cái phương án ("Chọn B") được đổi thành nội dung đáp án hoặc để trống vì app xáo phương án.

**Số câu trước và sau sửa** (build ngày 15/12/2026; số câu giữ trong JSON build):

| Khóa | Trước sửa | Sau sửa | Kỳ thi (đề nguồn) sau sửa |
|---|---:|---:|---:|
| Toán THPT (mới) | — | 1925 | 24 (22) |
| Nhập môn khoa học máy tính | 265 | 267 | 2 (0) |
| Hệ thống máy tính, mạng và bảo mật | 171 | 172 | 2 (0) |
| Lịch sử | 1896 | 1896 | 11 (9) |
| Địa lý | 1127 | 1127 | 10 (8) |
| Giáo dục công dân | 1786 | 1786 | 7 (5) |
| Tiếng Anh | 2438 | 2453 | 13 (11) |
| Sinh học | 1381 | 1678 | 7 (5) |
| Vật lý | 1230 | 1800 | 7 (5) |
| Hóa học | 1350 | 1886 | 7 (5) |

Đã bỏ bước loại câu vì có LaTeX; số câu tăng nhiều nhất ở Vật lý (+562), Hóa học (+516), Sinh học (+270), Tiếng Anh (+15) và hai khóa CNTT (+3). Câu đề nguồn vẫn có `topic` theo chương; kỳ thi lưu đúng danh sách ID câu đã làm sạch trong `exams.question_ids`, không lấy lẫn câu cùng chương từ đề khác. Đề nguồn thiếu câu được giữ với số câu thực tế ghi trong tên.

Sau hai lần seed trên DB dev ngày 15/12/2026, số dòng thực tế: `course=17 chapter=84 lesson=87 topic=103 question=18542 questionOption=74153 examBlueprint=24 exam=93 learningPath=2`; lần seed thứ hai thêm 0 câu và cập nhật 0 câu. Tổng `question` gồm cả các bản nhập từ build cũ; vì vậy bảng trên dùng số câu canonical trong JSON build, không phải số dòng cũ còn lưu trong DB dev. Mỗi khóa dữ liệu có đề ôn "Ôn nhanh" 15 câu/20 phút và "Thi thử" 40 câu/60 phút (mỗi ô chủ đề × độ khó lấy tối đa 50% số câu của ô). Báo cáo build chi tiết: [backend/prisma/dataset/BAO-CAO.md](backend/prisma/dataset/BAO-CAO.md).

**Phân loại chương và độ khó** bằng Gemini (gói miễn phí): `gemini-3.5-flash-lite` cho các khóa đầu, rồi `gemini-3.1-flash-lite` sau khi model trước hết hạn mức ngày. Câu AI không chắc hoặc bỏ sót vào chủ đề "Tổng hợp" (nhiều nhất: Tiếng Anh 68 câu không có kết quả, Hóa 149 câu vào "Tổng hợp"). Nguồn không có nhãn độ khó nên độ khó do AI ước lượng. Kết quả AI lưu cache, chạy lại chỉ gọi phần còn thiếu.

**Làm mới dữ liệu** (cần mạng và `GEMINI_API_KEY`; dữ liệu tải về ở `backend/scripts/data/`, không commit):
```bash
cd backend
npx ts-node scripts/dataset/download.ts   # tải VMLU, MMLU tiếng Việt, VNHSGE (bỏ qua file đã có)
npx ts-node scripts/dataset/build.ts      # làm sạch, AI phân loại, bài đọc Wikipedia → prisma/dataset/*.json + BAO-CAO.md
npm run seed:dataset
```
Gặp giới hạn lượt gọi theo phút, build tự chờ 60 giây rồi thử lại (tối đa 5 lần mỗi lô); hết hạn mức ngày thì đổi model nhẹ khác bằng `GEMINI_MODEL_FAST=<model> npx ts-node scripts/dataset/build.ts`.

### Nạp VMLU qua Excel (cách cũ, thủ công)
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
- **Ngân sách token:** `AI_DAILY_TOKEN_BUDGET` (mặc định 250.000) là tổng token vào + ra của **cả hệ thống** trong 24 giờ qua, lấy từ `ai_usages`, kể cả lượt lỗi đã tốn token và chat chạy bằng Ollama. Vượt ngân sách thì giải thích, lời khuyên, tóm tắt dùng phương án dự phòng; sinh câu, rà soát, đề AI và chat trả 503.
- **Giải thích sinh sẵn:** nộp bài ôn hoặc thi thử thì hàng đợi `ai-explanations` sinh sẵn giải thích cho câu sai vào cache, tính vào `AI_LIMIT_EXPLAIN` và ngân sách token như khi học viên tự bấm. Câu AI lỗi thì bỏ qua, bấm "Giải thích" sẽ hỏi lại.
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

**Mọi người đã đăng nhập:** trợ lý chat (nút nổi góc phải), lưu lịch sử, hỏi kèm bài học đang xem hoặc các câu đã chấm của lượt ôn; không tra web (giao diện ghi rõ). 50 lượt (`AI_LIMIT_CHAT`). Học viên hỏi về việc học của mình (chủ đề yếu, câu hay sai, kế hoạch ôn tuần này, đã học được bao nhiêu) qua nút gợi ý hoặc tự gõ thì server trả số liệu ngay từ dữ liệu có sẵn, không gọi AI và không tốn lượt, kể cả khi AI tắt; lời khuyên AI nối thêm bên dưới tính 1 lượt chat.

Chỉ tính lượt AI trả lời thành công, cộng giới hạn 10 lần/phút. Mọi lần gọi ghi vào bảng `ai_usages` kèm model và số token để theo dõi chi phí. Số đo thời gian và token trên Gemini và Ollama ở [hieu-nang.md](docs/hieu-nang.md); đo lại bằng `cd backend && npx ts-node scripts/ai-bench.ts`.

**Trước buổi demo:** `cd backend && npx ts-node scripts/ai-warmup.ts` (cụm production: `node dist-seed/scripts/ai-warmup.js` trong container backend) kiểm tra key và sinh sẵn cache giải thích cho đề thi thử mẫu.
