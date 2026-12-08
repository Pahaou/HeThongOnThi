# Việc cần làm (theo [plan.md](plan.md))

Lệnh kiểm chứng dùng chung (trong `backend/`): `npm test`, `npm run test:e2e` (cần Postgres và Redis), `npm run lint`, `npx tsc --noEmit -p tsconfig.build.json`. Frontend: `npm run build`.

## Giai đoạn A: Ổn định code

### T1: Gộp 5 PR và gắn tag
**Mô tả:** Gộp #11 → #12 → #13 → #14 → #15 vào `main` bằng "Create a merge commit", đúng thứ tự, rồi gắn tag cho từng giai đoạn.
**Tiêu chí đạt:**
- [x] 5 PR ở trạng thái merged, `main` chứa commit `c29762e`
- [x] Tag `v0.4` (merge #12), `v0.5` (merge #13), `v0.6` (merge #15) đã đẩy lên remote
**Kiểm chứng:**
- [x] CI trên `main` xanh
- [x] `git log --oneline --graph main` thấy đủ 5 merge commit
**Phụ thuộc:** người dùng duyệt (Claude bị chặn tự gộp)
**File:** không có
**Cỡ:** XS

### T2: Sửa lỗi kiểu trong test, thêm typecheck test vào CI
**Mô tả:** `tsc -p tsconfig.json` báo lỗi ở `test/exams.e2e-spec.ts:519` (`clientSavedAt` thiếu trong kiểu). CI hiện không typecheck thư mục test nên lỗi này lọt qua.
**Tiêu chí đạt:**
- [x] `npx tsc --noEmit -p tsconfig.json` không còn lỗi
- [x] CI có bước typecheck cả `src` lẫn `test`
**Kiểm chứng:**
- [x] CI xanh trên PR #16
**Phụ thuộc:** T1
**File:** `backend/test/exams.e2e-spec.ts`, `.github/workflows/*.yml`
**Cỡ:** XS

### T3: Dọn mục 6–7 của review
**Mô tả:** `recommendation()` gọi `stats.overview` và `unresolvedWrongIds` hai lần (lần thứ hai qua `weaknessQuestionIds`). `ProctorService.lastEmit` chỉ thêm, không bao giờ xóa.
**Tiêu chí đạt:**
- [x] Mỗi lần mở gợi ý chỉ chạy mỗi truy vấn thống kê một lần
- [x] Mục trong `lastEmit` của thí sinh bị xóa khi bài được chấm (`scheduled` vốn đã tự xóa khi hẹn giờ chạy)
**Kiểm chứng:**
- [x] `ai.e2e-spec` và `proctor.e2e-spec` vẫn qua
**Phụ thuộc:** T1
**File:** `backend/src/ai/ai.service.ts`, `backend/src/exams/proctor.service.ts`
**Cỡ:** S

### Checkpoint A
- [ ] CI xanh trên `main`, 40 unit + 80 e2e qua, typecheck test qua
- [ ] Người dùng xem lại trước khi sang triển khai

### Sửa sau khi chạy thử (18/11)
- [x] F5 trong lúc thi không còn bị tính vi phạm (`pagehide`), server bỏ sự kiện gửi trùng (`client_event_id`, migration `20261118030000_event_dedupe`)
- [x] Tiêu đề trang "HTON – Học và ôn thi trực tuyến"
- [x] Học viên thấy "Tính năng AI chưa được bật" thay vì tên biến cấu hình
- [x] Tinh chỉnh UI: màu trạng thái thành token có bản tối, màn giám thị nổi bật thí sinh mất kết nối, nút Sửa/Xóa tách xa, thẻ khóa học màu phẳng, vòng focus bàn phím
- [x] Khóa "JavaScript cơ bản" trong DB dev đã bật lại 26/11. Không có test nào đổi trạng thái khóa học, nhiều khả năng do bấm "Chuyển về nháp" khi chạy thử giao diện
- [x] E2E và backend dev dùng chung hàng đợi Redis: chạy e2e khi đang bật backend dev thì test giám thị chập chờn (job chấm bị tiến trình khác lấy). Đã cho e2e dùng prefix riêng `hton-e2e` (`QUEUE_PREFIX`, `test/e2e-env.ts`); kiểm chứng ở T15

## Giai đoạn B: Triển khai (máy cá nhân trước)

### T4: Chạy cụm production trên máy cá nhân
**Mô tả:** Làm theo mục 2–3 của `docs/trien-khai.md` trên máy Windows với Docker Desktop, `DOMAIN=localhost` (Caddy dùng chứng chỉ nội bộ). Dùng đúng cấu hình sẽ chạy trên VPS sau này.
**Tiêu chí đạt:**
- [x] `https://localhost/api/health` trả `{"status":"ok"}`, mọi service `running`, backend `healthy` (26/11)
- [x] Đủ 5 mục checklist ở mục 3 của runbook, kể cả có file sao lưu đầu tiên. Phát hiện và sửa lỗi sao lưu lỗi vẫn tạo file rỗng (pipefail)
- [x] Ghi vào runbook một mục "Chạy trên máy cá nhân" (cài chứng chỉ Caddy hoặc chấp nhận cảnh báo, mở Docker Desktop trước, lệnh dựng lại từ đầu)
**Kiểm chứng:**
- [x] Đăng nhập học viên và giảng viên trên 2 trình duyệt. Màn giám thị kết nối qua `wss://localhost` (puppeteer, không lỗi 5xx/JS)
**Phụ thuộc:** Checkpoint A
**File:** `.env.prod` (chỉ trên máy, không commit), `docs/trien-khai.md`
**Cỡ:** S
**Lưu ý:** Cụm dev (`docker compose` Postgres/Redis) cũng dùng cổng 5432/6379 nội bộ nhưng cụm prod không mở cổng DB ra ngoài nên chạy song song được; chỉ cổng 80/443 phải trống.

### T5: Đo đăng nhập dồn qua Caddy *(hoãn tới khi có VPS)*
**Mô tả:** Bài đo cũ ký JWT trực tiếp, không đi qua đăng nhập và Caddy. Cần kiểm chứng trên tên miền thật rằng sửa lỗi `trust proxy` có tác dụng: mỗi máy bị giới hạn riêng, không còn chung một giới hạn cho cả hệ thống.
**Tiêu chí đạt:**
- [ ] Máy A đăng nhập sai 11 lần thì nhận 429. Ngay sau đó máy B (mạng khác, vd. 4G) vẫn đăng nhập được
- [ ] Log backend ghi IP thật của từng máy, không phải IP container Caddy
**Kiểm chứng:**
- [ ] Tạm bỏ `TRUST_PROXY` rồi lặp lại: máy B cũng bị 429. Bằng chứng là phép thử thực sự bắt được lỗi
**Phụ thuộc:** VPS có IP công khai (Docker Desktop trên Windows NAT mọi kết nối vào nên backend chỉ thấy IP gateway, không đo được trên máy cá nhân)
**File:** `docs/hieu-nang.md` (ghi kết quả)
**Cỡ:** XS
**Lưu ý:** Caddy mặc định không tin `X-Forwarded-For` do client tự gửi, nên một máy không giả được 300 IP. Phải thử bằng máy hoặc mạng thật khác nhau. Giới hạn 10 lần/phút của cả phòng thi chung NAT vẫn là rủi ro đã biết (ADR-004).

### T6: Bật AI thật và gắn v1.0
**Mô tả:** Người dùng tự đặt `ANTHROPIC_API_KEY` vào `.env.prod` (không dán key vào chat, không commit). Chạy thật mỗi tính năng ít nhất 3 lần, đánh giá chất lượng và chi phí. Trước buổi demo: sinh sẵn một bộ câu hỏi và cache giải thích để demo không phụ thuộc hoàn toàn vào mạng.
**Tiêu chí đạt:**
- [x] Sinh 10 câu từ một bài học. Giảng viên duyệt và ghi tỉ lệ câu dùng được (27/11, Ollama `qwen2.5:3b` thay Claude vì không trả phí: 3–6/10, xem `docs/hieu-nang.md`)
- [x] Giải thích đáp án và gợi ý ôn trả `source: "AI"`. Số token trong bảng `ai_usages` được tổng hợp vào docs
- [x] Tag `v1.0` gắn trên commit đang chạy trong cụm production (95d7870; bản có Ollama sẽ là v1.1)
**Kiểm chứng:**
- [x] Đặt key sai thì 3 tính năng tự xuống phương án dự phòng, không lỗi 500 (thử bằng model Ollama không tồn tại)
**Phụ thuộc:** T4, người dùng có API key
**File:** `docs/hieu-nang.md` (hoặc mục AI trong README)
**Cỡ:** S

### T7: Diễn tập rollback và khôi phục sao lưu
**Mô tả:** Thử thật mục 5–6 của runbook. Bây giờ đã có tag `v1.0` chứa Dockerfile.
**Tiêu chí đạt:**
- [x] Cập nhật lên một commit thử, rollback về `v1.0` trong dưới 5 phút, health trả ok (24 giây, 27/11)
- [x] Khôi phục từ file sao lưu vào máy và DB mới, số dòng các bảng chính khớp với bản gốc (10 bảng khớp)
**Kiểm chứng:**
- [x] Ghi thời gian thực tế và các bước bị sai vào `docs/trien-khai.md`
**Phụ thuộc:** T6
**File:** `docs/trien-khai.md`
**Cỡ:** XS

### Checkpoint B
- [ ] Cụm production chạy trên máy cá nhân, AI thật đã kiểm, rollback và khôi phục đã thử
- [ ] Người dùng xem lại

## Giai đoạn C: Bàn giao và bảo vệ

### T8: Hướng dẫn sử dụng
**Mô tả:** Mỗi vai trò một mục ngắn có ảnh chụp màn hình: học viên (học, ôn, thi, khi mất mạng), giảng viên (khóa học, câu hỏi, import Excel, AI, kỳ thi), giám thị (bảng realtime, gia hạn, phân xử).
**Tiêu chí đạt:**
- [x] Có mục giám thị ghi rõ: **gia hạn trước khi hết giờ** khi thấy thí sinh offline, vì sau giờ hết hệ thống tự nộp trong ≤30 giây và không còn gia hạn được (mục 5 của review)
- [x] Mỗi luồng chính có ít nhất 1 ảnh (15 ảnh trong `docs/img/`)
**Kiểm chứng:**
- [ ] Một người chưa dùng hệ thống làm theo được luồng thi chính thức mà không cần hỏi
**Phụ thuộc:** T1 (làm song song với giai đoạn B được)
**File:** `docs/huong-dan.md`, `docs/img/*`
**Cỡ:** M

### T9: Kịch bản demo và dữ liệu demo
**Mô tả:** Kịch bản demo 10–15 phút, kèm dữ liệu không hết hạn. Kỳ thi mẫu từng hết hạn ngày 15/11.
**Tiêu chí đạt:**
- [x] Seed đặt giờ mở/đóng kỳ thi theo thời điểm chạy seed, và có lệnh làm mới dữ liệu demo (chạy lại seed tạo lại kỳ thi mẫu)
- [x] `docs/demo.md` liệt kê từng bước, tài khoản dùng, điều cần chỉ ra (mất mạng, F5, đổi tab, giám thị, AI dự phòng)
**Kiểm chứng:**
- [ ] Chạy trọn kịch bản 2 lần trên máy cá nhân (một lần dựng lại từ đầu bằng lệnh trong `docs/demo.md`), có bấm giờ. Đã chạy tự động 1 lần (puppeteer) qua mọi bước, còn người dùng chạy tay có bấm giờ
**Phụ thuộc:** T4
**File:** `backend/prisma/seed.ts`, `docs/demo.md`
**Cỡ:** S

### T10a: Báo cáo: dàn ý, Mở đầu, Ch.1 Tổng quan, Ch.2 Công nghệ
**Mô tả:** Chưa có mẫu của trường, nên viết Markdown trong `docs/bao-cao/` theo cấu trúc đồ án CNPM thông dụng; khi có mẫu thì chuyển sang .docx (skill `docx`). Ch.1: bài toán, mục tiêu, phạm vi (lấy từ `docs/dac-ta.md`). Ch.2: React, NestJS, PostgreSQL/Prisma, Redis/BullMQ, Socket.IO, Claude API, Docker/Caddy và lý do chọn (lấy từ ADR).
**Tiêu chí đạt:**
- [ ] `docs/bao-cao/00-dan-y.md` có dàn ý 5 chương được người dùng duyệt (đã viết 02/12, chờ duyệt)
- [ ] Mở đầu, Ch.1, Ch.2 viết xong, mọi lựa chọn công nghệ có lý do
**Kiểm chứng:**
- [ ] Người dùng đọc duyệt
**Phụ thuộc:** T1
**Cỡ:** M

### T10b: Báo cáo: Ch.3 Phân tích và thiết kế
**Mô tả:** Tác nhân, use case, đặc tả FR/NFR, kiến trúc, ERD, thiết kế luồng thi (đóng băng đề, đồng bộ offline, hàng đợi chấm, giám thị realtime), thiết kế AI có dự phòng. Sơ đồ Mermaid lấy từ `docs/erd.md`, `docs/kien-truc.md`.
**Tiêu chí đạt:**
- [ ] Mỗi FR có use case hoặc luồng tương ứng; có sơ đồ tuần tự cho thi chính thức và phục hồi sự cố
**Kiểm chứng:**
- [ ] Sơ đồ khớp code hiện tại (đối chiếu schema Prisma)
**Phụ thuộc:** T10a
**Cỡ:** M

### T10c: Báo cáo: Ch.4 Cài đặt và kiểm thử, Ch.5 Triển khai, Kết luận
**Mô tả:** Giao diện chính (ảnh từ T8), chiến lược test (08/12/2026: 111 unit + 126 e2e), kết quả đo tải 300 thí sinh, kịch bản tắt server, rà soát bảo mật, kết quả AI thật (T6), triển khai và rollback (T4, T7). Kết luận: đạt được, giới hạn đã biết (rate limit 1 instance, `uuid` moderate, camera bị cắt, T5 chưa đo), hướng phát triển.
**Tiêu chí đạt:**
- [ ] Mỗi FR và NFR có cách kiểm chứng và kết quả thật
**Kiểm chứng:**
- [ ] Người dùng đọc duyệt; số liệu khớp `docs/hieu-nang.md`
**Phụ thuộc:** T10b, T6, T7, T8
**Cỡ:** M

### T11: Slide bảo vệ
**Mô tả:** 12–15 slide: bài toán, kiến trúc, 3 điểm khó (phục hồi sự cố, giám thị realtime, AI có dự phòng), số liệu đo tải, demo, giới hạn và hướng phát triển.
**Tiêu chí đạt:**
- [ ] Trình bày vừa thời gian quy định
**Kiểm chứng:**
- [ ] Người dùng tập nói thử một lần
**Phụ thuộc:** T10c
**Cỡ:** M

### T12: Video demo
**Mô tả:** Người dùng quay theo kịch bản T9. Dùng làm phương án dự phòng khi mạng ở phòng bảo vệ lỗi.
**Tiêu chí đạt:**
- [ ] Video dưới 10 phút, có đủ các điểm trong kịch bản
**Phụ thuộc:** T9
**Cỡ:** S (việc của người dùng)

### Checkpoint C
- [ ] Đủ báo cáo, slide, video; cụm demo dựng lại được từ đầu trên máy cá nhân
- [ ] Chạy thử demo trọn vẹn đúng giờ

## Giai đoạn E: Dataset đầy đủ cho học – ôn – thi (chờ chọn hướng (a) CNTT / (b) THPT)

Kiểm kê và đề xuất khóa ở [docs/dataset/kiem-ke.md](../docs/dataset/kiem-ke.md). Ưu tiên cao nhất trong phần còn lại.

#### T34: Bộ chuyển đổi và làm sạch từng nguồn
**Mô tả:** `scripts/dataset/build.ts` đọc `scripts/data/raw/`, bỏ câu thiếu đáp án / trùng / cần ảnh / có LaTeX (không có bản thay thế), bỏ tiền tố "A. ", ghi `prisma/dataset/<slug>.json`.
**Tiêu chí đạt:** báo cáo số câu lấy/bỏ theo lý do và nguồn; mọi câu đầu ra qua `validateOptions`.
**Kiểm chứng:** unit test chuyển một câu cho từng nguồn.
**Cỡ:** M
- [x] Đạt (05/12): BAO-CAO.md ghi số câu giữ/bỏ theo lý do cho 9 khóa; seed kiểm `validateOptions` (0 câu không qua luật); unit test làm sạch từng nguồn trong `scripts/dataset/clean.spec.ts`.

#### T35: AI phân loại chương/bài và độ khó
**Mô tả:** Ollama hoặc Claude, đầu ra JSON có schema; câu AI không chắc vào topic "Tổng hợp", không gắn bài; độ khó lấy nhãn nguồn nếu có, không thì AI ước lượng.
**Tiêu chí đạt:** báo cáo tỉ lệ phân loại, phân bố topic × độ khó.
**Kiểm chứng:** người dùng kiểm ngẫu nhiên 30 câu.
**Cỡ:** M
- [x] Báo cáo tỉ lệ phân loại và bảng chủ đề × độ khó trong BAO-CAO.md (Gemini; Tiếng Anh 2370/2438 câu có kết quả, 8 khóa còn lại 100%).
- [ ] Người dùng kiểm ngẫu nhiên 30 câu: danh sách ở `docs/dataset/kiem-tra-30-cau.md`.

#### T36: Bài đọc từ Wikipedia và video do người dùng điền
**Mô tả:** bài READING lấy qua `vi.wikipedia.org/w/api.php` (extracts, explaintext), viết lại markdown, ghi nguồn + CC BY-SA 4.0; không có nguồn phù hợp thì bỏ bài. `scripts/dataset/videos.json` mẫu rỗng kèm hướng dẫn.
**Tiêu chí đạt:** mỗi khóa 4–8 chương, mỗi chương một topic cùng tên; không bài nào do AI tự viết nội dung.
**Cỡ:** M
- [x] Đạt: 9 khóa, 60 chương (6–8 chương/khóa), mỗi chương một chủ đề cùng tên; 58 bài đọc Wikipedia (2 chương không có bài phù hợp, bỏ); `videos.json` mẫu rỗng.

#### T37: Đề ôn, kỳ thi, lộ trình
**Mô tả:** mỗi khóa blueprint "Ôn nhanh" (~15 câu/20 phút) và "Thi thử" (~40 câu/60 phút), mỗi ô ≤ 50% số câu của ô; một kỳ thi đang mở (thí sinh hv) và một kỳ thi đã kết thúc có bài mẫu đã chấm; gom các khóa thành một lộ trình.
**Tiêu chí đạt:** mỗi blueprint và kỳ thi sinh đề thành công 5 lần liên tiếp.
**Cỡ:** S
- [x] Đạt (06/12): 18 đề ôn + 38 kỳ thi đều sinh đề 5 lần liên tiếp (`check.ts`); lộ trình `on-thi-tong-hop` gồm 9 khóa.

#### T38: `seed-dataset.ts` và `npm run seed:dataset`
**Mô tả:** đọc `prisma/dataset/*.json`, ghi DB, chạy offline; khóa theo slug khóa học và mã câu gốc; dùng `question-rules.ts`; `seed.ts` cũ chạy như cũ.
**Kiểm chứng:** chạy 2 lần trên DB trống → số dòng không đổi ở lần 2.
**Cỡ:** M
- [x] Đạt (06/12): seed 2 lần vào DB trống — lần 2 tạo 0 câu mới, số dòng không đổi (question=11644, exam=38).

#### T39: Chạy trọn luồng và README mục "Dữ liệu"
**Kiểm chứng:** hv học 1 bài → ôn → thi thử → thi chính thức → xem kết quả; README ghi nguồn, giấy phép, số khóa/bài/câu/đề thực tế, lệnh làm mới.
**Cỡ:** S
- [x] Đạt (06/12): `scripts/dataset/flow.ts` đạt 6/6 bước trên dữ liệu đã seed; README mục "Dữ liệu" có nguồn, giấy phép, số liệu thật, lệnh làm mới.

## Giai đoạn D: Mở rộng AI theo vai trò (GĐ7, FR-21..FR-32)

Nguyên tắc ở [dac-ta.md mục 7](../docs/dac-ta.md), phân quyền dữ liệu ở [ADR-006](../docs/decisions/ADR-006-phan-quyen-du-lieu-ai.md). Mỗi việc một nhánh, một PR, không tự merge. Sau mỗi việc chạy đủ: `npm test`, `npm run test:e2e`, `npm run lint`, `npx tsc --noEmit -p tsconfig.json` (backend), `npm run build` (frontend).

Cỡ: XS < 2 giờ, S ≈ nửa ngày, M ≈ 1 ngày, L ≈ 2 ngày.

### Ưu tiên 1: Nền tảng

#### T13: Đưa việc đang dở lên nhánh riêng
**Mô tả:** Giao diện đăng nhập/đăng ký mới (AuthLayout, AuthHero, LoginForm) và trợ lý chat AI (`POST /api/ai/chat`, widget nổi) đang nằm chưa commit trên `main`. Tách sang `feat/login-ui` và `feat/ai-chat`, chạy e2e mà lần trước chưa chạy được vì Docker chưa bật.
**Tiêu chí đạt:**
- [x] `main` sạch; hai nhánh, hai PR (#20, #21; kế hoạch ở #22)
- [x] `ai.e2e-spec` (chat: chữ gửi dần, khóa khi thi, 503, 429) qua; e2e 82/82
**Kiểm chứng:**
- [x] Đủ bộ lệnh kiểm chứng; mở `/login`, `/register` ở 1440px và 375px
**Cỡ:** S

#### T14: Nạp dataset VMLU vào ngân hàng câu hỏi (Phần 1)
**Mô tả:** Tải 3 file jsonl vào `backend/scripts/data/vmlu/` (gitignore). Script `backend/scripts/vmlu-to-xlsx.ts --subjects 11,12,13,14,18,20 --out <dir>` sinh file theo `IMPORT_COLUMNS`, ≤ `MAX_IMPORT_ROWS` dòng/file. Bỏ tiền tố "A. ", bỏ câu không có đáp án, câu trùng, câu có LaTeX hoặc ảnh; in báo cáo theo từng lý do.
**Tiêu chí đạt:**
- [x] Báo số câu mỗi file và số câu có đáp án (test 9.833/0, valid 744/744, train 303/303; 6 môn CNTT lấy 98 câu, bỏ 15 câu LaTeX)
- [x] `parseRow()` chạy trên mọi dòng đầu ra: 0 lỗi
- [x] README có mục "Dữ liệu câu hỏi": nguồn, tác giả, giấy phép MIT (đọc `LICENSE.txt` của repo gốc)
**Kiểm chứng:**
- [x] Unit test hàm chuyển một dòng (4 test); import thử qua ImportPanel trên DB dev: 98 câu, 6 chủ đề
**Cỡ:** M

#### T15: Kiểm chứng prefix hàng đợi riêng cho e2e (Phần 2)
**Mô tả:** Code đã có (`QUEUE_PREFIX` trong `exams.module.ts`, `test/e2e-env.ts` đặt `hton-e2e`) nhưng chưa kiểm chứng. Việc còn lại là chạy thử và tick mục tương ứng trong "Sửa sau khi chạy thử".
**Tiêu chí đạt:**
- [x] Bật backend dev, chạy `test:e2e` 3 lần liên tiếp: `proctor.e2e-spec` qua cả 3 (02/12: 82/82 cả 3 lần)
**Cỡ:** XS

#### T16: Cấu hình model theo tác vụ
**Mô tả:** Bỏ `AI_MODEL` hard-code. `ANTHROPIC_MODEL` (mặc định `claude-sonnet-5-5`) cho sinh câu, rà soát, ma trận và chat; `ANTHROPIC_MODEL_FAST` (mặc định `claude-haiku-5-5`) cho giải thích, gợi ý, tóm tắt. Thêm cột `ai_usages.model`.
**Tiêu chí đạt:**
- [x] `.env.example`, `.env.prod.example`, `docker-compose.prod.yml`, README cập nhật
- [x] Lời gọi Haiku không gửi `fallbacks` (không hỗ trợ); bị từ chối thì quy về dự phòng
- [x] Mỗi dòng `ai_usages` mới có `model`
**Kiểm chứng:**
- [x] e2e kiểm tra cột `model`; unit test client đọc đúng biến môi trường
**Cỡ:** S

#### T17: Hàm dùng chung gọi AI có cấu trúc
**Mô tả:** Một hàm: gọi AI → parse JSON → kiểm tra bằng schema Zod → trả kết quả hoặc lỗi có kiểu (`AiUnavailableError`, `AiInvalidOutputError`). Claude dùng structured output, Ollama dùng `format` JSON schema. Chuyển sinh câu, giải thích, gợi ý (5.5) sang hàm này.
**Tiêu chí đạt:**
- [x] Không còn đoạn parse JSON riêng lẻ trong từng tính năng
- [x] Số bản ghi bị loại được đếm và trả về cho người dùng
**Kiểm chứng:**
- [x] Unit test với đầu ra hỏng (JSON lỗi, thiếu trường, sai enum) cho cả hai client; e2e AI cũ vẫn qua
**Cỡ:** M

#### T18: Trợ lý chat chạy trên Ollama
**Mô tả:** Bỏ chỗ `shortcut:` trong `ollama-client.ts`. Chat nhiều lượt, chữ hiện dần (`stream: true`), cắt lịch sử cho vừa `num_ctx`. Giao diện hiện "AI chạy trên máy, không tra cứu web".
**Tiêu chí đạt:**
- [x] Chat 10 lượt liên tiếp trên `qwen2.5:3b` không lỗi tràn ngữ cảnh (02/12: 10/10 HTTP 200, lịch sử client gửi tới 19.857 ký tự, server cắt còn ≤ 13.312; lượt cũ bị cắt thì model không còn nhớ, vd. hỏi lại câu đầu tiên trả lời sai)
**Kiểm chứng:**
- [x] Unit test cắt lịch sử và đọc NDJSON; chạy thật với Ollama
**Cỡ:** S

#### T19: Schema GĐ7 và khóa AI trong giờ thi
**Mô tả:** Một migration cho mọi thay đổi trong `docs/erd.md` mục GĐ7 (câu cá nhân, `question_sets`, `ai_question_reviews`, `practice_attempts.spec`, chat, `ai_reports`, enum mới). Guard dùng chung trả 423 `EXAM_IN_PROGRESS` cho mọi route AI của học viên khi đang thi chính thức hoặc thi thử tính giờ. Thêm `owner_id IS NULL` vào ngân hàng, thống kê, đếm câu khi xóa chủ đề (ADR-006).
**Tiêu chí đạt:**
- [x] Migration chạy được trên DB dev có dữ liệu; ràng buộc `PERSONAL ⇔ owner_id` có trong DB (thử chèn câu PERSONAL không chủ: bị từ chối)
- [x] Chat đổi từ 403 sang 423
**Kiểm chứng:**
- [x] e2e: mọi route AI học viên trả 423 khi đang thi (danh sách route lấy tự động từ router Express; đã thử gỡ khóa thì test đỏ)
**Cỡ:** M

### Ưu tiên 2: AI cho giảng viên

#### T20: Nâng cấp sinh câu hỏi (FR-22)
**Mô tả:** Chọn loại câu; 2–3 câu ACTIVE cùng chủ đề làm mẫu; loại câu trùng với ngân hàng và trùng trong lượt (so nội dung đã chuẩn hóa); mỗi câu lưu `source_excerpt`.
**Tiêu chí đạt:**
- [x] Màn duyệt hiện đoạn căn cứ cạnh câu; báo số câu bị loại vì trùng và vì sai định dạng
**Kiểm chứng:**
- [x] e2e loại trùng; đo lại 3 lần × 10 câu với đoạn HTTP như `docs/hieu-nang.md`, so với kết quả cũ 3/6/5 trên 10 (02/12, Ollama: 1/7/5, không cải thiện rõ; tài liệu HTTP gốc không còn nên so tương đối)
**Cỡ:** M

#### T21: AI rà soát câu hỏi (FR-23)
**Mô tả:** Với câu DRAFT và câu import: AI gắn cờ `WRONG_KEY`, `MULTIPLE_CORRECT`, `AMBIGUOUS`, `DOUBLE_NEGATIVE`, `DUPLICATE` kèm ghi chú. Chỉ là cảnh báo.
**Tiêu chí đạt:**
- [x] Rà soát theo lô, giới hạn `AI_LIMIT_REVIEW`; AI lỗi thì câu vẫn duyệt được bình thường
**Kiểm chứng:**
- [x] e2e với AI giả; thử thật trên 10 câu cố tình sai, ghi số câu bắt được (Ollama: gắn cờ 10/10 nhưng đúng loại lỗi 3–4/10, báo nhầm 2–5/5 câu đúng ở nhóm đối chứng; xem `docs/hieu-nang.md`)
**Cỡ:** M

#### T22: Màn duyệt hàng loạt (FR-24)
**Mô tả:** Lọc theo cờ cảnh báo, sửa nhanh trong dòng, chọn nhiều câu để duyệt hoặc loại.
**Tiêu chí đạt:**
- [x] Duyệt 20 câu trong một thao tác; sửa trong dòng vẫn qua `validateOptions` (câu chưa hợp lệ bị giữ lại và báo tên)
**Kiểm chứng:**
- [x] e2e API duyệt/loại hàng loạt (chỉ giảng viên của khóa); ảnh chụp sáng/tối (`docs/img/gv-duyet-hang-loat*.png`, `gv-canh-bao-ai.png`)
**Cỡ:** M

#### T23: AI bổ sung giải thích còn thiếu (FR-25)
**Tiêu chí đạt:**
- [x] Giải thích mới ở trạng thái chờ duyệt, không ghi đè ngay vào câu ACTIVE
**Kiểm chứng:**
- [x] e2e (đề xuất không ghi đè, dùng/bỏ, bỏ qua câu cá nhân và câu đã có giải thích)
**Cỡ:** S

#### T24: AI đề xuất ma trận đề và sinh bù (FR-26)
**Tiêu chí đạt:**
- [x] Ma trận đề xuất qua kiểm tra schema; bảng đủ/thiếu tính từ số câu ACTIVE thật; nút "sinh bù bằng AI" vào DRAFT (tài liệu = nội dung bài học của khóa)
**Kiểm chứng:**
- [x] e2e với AI giả trả ma trận sai (chủ đề lạ, số âm, trùng cặp) bị từ chối
**Cỡ:** M

#### T25: Tóm tắt kết quả kỳ thi (FR-27)
**Tiêu chí đạt:**
- [x] Chỉ chạy khi kỳ thi đã đóng và mọi bài đã chấm; số liệu do server tính, AI chỉ diễn giải; lưu `ai_reports`
**Kiểm chứng:**
- [x] e2e: kỳ thi đang mở trả 409; AI lỗi vẫn hiện bảng số liệu (AI chỉ nhận số liệu tổng hợp, không có tên/email thí sinh)
**Cỡ:** S

### Ưu tiên 3: AI cho học viên

#### T26: Bộ câu cá nhân (FR-28)
**Mô tả:** Học viên sinh câu từ bài học đã ghi danh hoặc tài liệu riêng → `question_sets` + câu `PERSONAL`, nhãn "AI tạo – chưa kiểm duyệt". Ôn bộ câu bằng máy ôn tập sẵn có. Nút "Báo câu sai", "Đề xuất cho giảng viên".
**Tiêu chí đạt:**
- [x] Giới hạn lượt `AI_LIMIT_PERSONAL_QUESTIONS`
**Kiểm chứng (NFR-07):**
- [x] e2e (a) học viên A không đọc/ôn được câu của B (404)
- [x] e2e (b) câu cá nhân không có trong ngân hàng giảng viên, đề thi chính thức, thống kê năng lực (thêm: ôn tập chung theo chủ đề)
- [x] e2e đề xuất cho giảng viên tạo câu DRAFT mới, câu gốc không đổi
**Cỡ:** L

#### T27: Đề thi thử bằng AI (FR-29)
**Mô tả:** Yêu cầu bằng lời → AI trả cấu hình ma trận → server kiểm tra → chọn câu bằng thuật toán MOCK, tùy chọn thêm câu cá nhân. Nút "Tạo đề theo điểm yếu của tôi" dùng thống kê sẵn có.
**Tiêu chí đạt:**
- [x] Thiếu câu thì báo thiếu chủ đề/độ khó nào; chấm vẫn do server
**Kiểm chứng:**
- [x] e2e (d) cấu hình sai schema bị từ chối, không tạo `practice_attempts` (sai kiểu, chủ đề lạ, số câu 0, 999 phút)
**Cỡ:** M

#### T28: Nâng cấp chat: ngữ cảnh trang và lưu lịch sử (FR-21)
**Mô tả:** Ở trang bài học gửi kèm nội dung bài; ở trang kết quả ôn tập gửi kèm các câu đã làm (chỉ câu đã chấm). Lưu `chat_conversations`/`chat_messages`, có danh sách hội thoại cũ.
**Tiêu chí đạt:**
- [x] Client chỉ gửi id; server tự lấy nội dung và kiểm tra quyền xem bài/lượt ôn (lượt ôn chỉ gửi câu đã chấm)
**Kiểm chứng:**
- [x] e2e: không đọc được hội thoại người khác; ngữ cảnh lượt ôn của người khác bị từ chối
**Cỡ:** M

#### T29: Phân tích sau thi thử và kế hoạch 7 ngày (FR-30)
**Tiêu chí đạt:**
- [x] Mỗi ngày trong kế hoạch trỏ tới bài học hoặc đề có thật (server kiểm tra id, bỏ mục trỏ sai; AI dùng mã ngắn L1/D1, server ánh xạ lại)
**Kiểm chứng:**
- [x] e2e với AI giả trả id không tồn tại
**Cỡ:** S

### Demo và tài liệu

#### T30: Warmup, seed, hướng dẫn và demo (Phần 6)
**Mô tả:** `backend/scripts/ai-warmup.ts` nạp model Ollama và sinh sẵn cache giải thích cho đề mẫu. Seed thêm bộ câu cá nhân và đề thi thử AI mẫu. Cập nhật README (bảng AI theo vai trò, giới hạn lượt), `docs/huong-dan.md` (mỗi tính năng một mục, có ảnh), `docs/demo.md` (bước demo AI giảng viên và học viên).
**Kiểm chứng:**
- [x] Chạy warmup rồi chạy kịch bản demo AI một lượt không phải chờ nạp model (02/12: warmup 8 câu trong 12 giây; sau đó chạy tự động A2, A3, A4, A6, A7 khi chụp ảnh hướng dẫn, các bước AI trả lời trong vài giây; A1, A5 đã đo ở T31. Người dùng còn cần chạy tay có bấm giờ)
**Cỡ:** M

#### T31: Đo AI trên Ollama
**Mô tả:** Đo thời gian và token từng tính năng AI trên `qwen2.5:3b`, ghi vào `docs/hieu-nang.md`. Chỉ ghi số đo thật.
**Cỡ:** S
- [x] Đo 10 tính năng (mỗi tính năng 1 lần, 02/12), bảng trong `docs/hieu-nang.md`; sinh câu và rà soát có thêm số đo 3 lần ở T20/T21

#### T10a (đã có ở giai đoạn C): thêm phần AI theo vai trò vào dàn ý báo cáo (Phần 7)

### Mở rộng (chỉ làm nếu được duyệt)

#### T32: Tóm tắt bài học và flashcard (FR-31)
**Cỡ:** M

#### T33: Hỏi đáp trong bài học có trích dẫn (FR-32)
**Mô tả:** Tìm đoạn liên quan bằng full-text search của PostgreSQL (không thêm vector DB), chỉ trả lời từ các đoạn đó, kèm trích dẫn.
**Cỡ:** M

### Checkpoint D
- [x] NFR-07..10 có e2e qua; mọi tính năng chạy được với cả Claude và Ollama, hoặc ghi rõ không hỗ trợ (Ollama chạy thật đủ 11 tính năng; Claude chỉ kiểm bằng SDK giả lập, chưa gọi thật vì chưa có key)
- [ ] Người dùng duyệt dàn ý báo cáo (T10a)


### Chuyển AI sang Gemini (ADR-007)

#### T40: Chuyển AI sang Gemini API
**Mô tả:** Chỉ còn Gemini API qua REST bằng `fetch`: bỏ Claude (`@anthropic-ai/sdk`) và Ollama, thêm `GEMINI_API_KEY`, `GEMINI_MODEL` (mặc định `gemini-3.8-flash`), `GEMINI_MODEL_FAST` (mặc định `gemini-3.5-flash-lite`). Giữ interface `AiClient` và phương án dự phòng. Lý do ở [ADR-007](../docs/decisions/ADR-007-chuyen-sang-gemini.md).
**Tiêu chí đạt:**
- [x] `GeminiAiClient` cài đặt `AiClient`: JSON schema, chat SSE, đọc PDF; `webSearch = false`
- [x] Gỡ `@anthropic-ai/sdk`, `ollama-client.ts`, `AI_PROVIDER`, `ANTHROPIC_*`, `OLLAMA_*` khỏi code và cấu hình; `scripts/ai-warmup.ts` và `scripts/dataset/build.ts` dùng Gemini
- [x] README, ADR-007, ghi chú thay thế ở ADR-005/006, các tài liệu liên quan cập nhật; cảnh báo điều khoản gói miễn phí
- [x] Key đã kiểm ngày 05/12/2026: danh sách model HTTP 200, JSON schema và SSE chạy được trên `gemini-3.5-flash-lite` và `gemini-3.8-flash`
- [x] Khung chat chạy bằng Ollama khi `CHAT_PROVIDER=ollama` (`CHAT_AI_CLIENT`, `OLLAMA_URL`, `OLLAMA_MODEL`), vì gói miễn phí Gemini cấm thông tin cá nhân (ADR-007, cập nhật 05/12); mọi tính năng khác dùng Gemini
- [x] Đo chất lượng và thời gian các tính năng AI trên Gemini bằng bộ đo `backend/scripts/fixtures/` (06/12/2026, `docs/hieu-nang.md` mục "AI trên Gemini API")
**Kiểm chứng:**
- [x] Test dùng `fetch` giả, CI không gọi Gemini thật
**Cỡ:** M

## Giai đoạn F: Sửa theo góp ý về vai trò, tài khoản và trang chủ (R1..R10)

Kế hoạch ở `docs/superpowers/plans/2026-12-08-gop-y-vai-tro-trang-chu.md`, quyết định ở [ADR-008](../docs/decisions/ADR-008-vai-tro-va-trang-thai-tai-khoan.md). Mỗi việc một nhánh, một PR.

- [x] Tìm kiếm khóa học và câu hỏi không phụ thuộc cách đặt dấu ("Hoá" và "Hóa")
- [x] Trạng thái tài khoản (`PENDING`, `ACTIVE`, `DISABLED`), đăng ký chọn học viên hoặc giảng viên, giảng viên chờ duyệt, trang Người dùng có nút gạt và bộ lọc; bỏ đổi vai trò
- [x] Quyền theo vai trò: admin chỉ xem, ẩn/hiện, xóa khóa học và lộ trình; giảng viên không thi chính thức
- [x] Trang chủ `/` cho khách, danh mục ở `/courses`, `/gioi-thieu` chuyển về `/`
- [x] Dữ liệu mẫu có hai giảng viên (`gv` 7 khóa THPT, `gv2` 2 khóa CNTT), tài liệu và ảnh chụp cập nhật
- [ ] Người dùng duyệt các PR của giai đoạn này

**Để lại cho người dùng quyết định** (cần dịch vụ ngoài hoặc chưa chốt cách làm):
- [ ] Link "Quên mật khẩu?" ở trang đăng nhập trỏ tới `/forgot-password`, trang này chưa tồn tại; nút Google đang khóa. Cả hai cần dịch vụ ngoài (gửi email, OAuth)
- [ ] Admin ẩn khóa học thì giảng viên vẫn công bố lại được; cần chặn hẳn thì ngưng tài khoản giảng viên đó
- [ ] Khóa học của giảng viên bị ngưng vẫn hiển thị cho học viên đang học
- [ ] Không gửi email báo đã duyệt; giảng viên tự đăng nhập lại để biết
- [ ] Ngưng tài khoản chưa chặn tức thì: access token đã phát dùng được tối đa 15 phút
