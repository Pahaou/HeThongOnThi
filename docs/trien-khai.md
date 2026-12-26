# Triển khai production (giai đoạn 6)

Một VPS chạy Docker: Caddy (HTTPS tự động, phục vụ frontend, chuyển `/api` và `/socket.io`), backend NestJS, Postgres, Redis, và container sao lưu hằng ngày. Cấu hình nằm trong [docker-compose.prod.yml](../docker-compose.prod.yml).

## 1. Chuẩn bị
- VPS Linux, tối thiểu 2 vCPU / 2 GB RAM, đã cài Docker và Docker Compose.
- Tên miền trỏ bản ghi `A` về IP VPS; mở cổng 80 và 443 (Caddy cần cổng 80 để lấy chứng chỉ Let's Encrypt).

## 2. Triển khai lần đầu
```bash
git clone https://github.com/Pahaou/HeThongOnThi.git && cd HeThongOnThi
cp .env.prod.example .env.prod      # điền DOMAIN, mật khẩu, JWT_ACCESS_SECRET (openssl rand -hex 32)
docker build -t hton-backend backend && docker build -t hton-web frontend
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d
# Tài khoản demo (admin theo ADMIN_EMAIL/ADMIN_PASSWORD, gv@hton.local, hv@hton.local; `gv2@hton.local` chỉ có sau khi nạp bộ dữ liệu 9 khóa, xem mục 4) và dữ liệu mẫu
docker compose -f docker-compose.prod.yml --env-file .env.prod exec backend node dist-seed/prisma/seed.js
```
Backend tự chạy `prisma migrate deploy` mỗi lần khởi động. Bản có trạng thái tài khoản thêm migration `20261208150000_account_status` (cột `users.status`, `users.last_active_at`); nơi đã có dữ liệu mà không chạy backend bằng image này (máy dev, bản chạy trực tiếp) phải chạy `cd backend && npx prisma migrate deploy` trước khi bật bản mới. Tài khoản cũ đều thành `ACTIVE`. Image được build bằng `docker build` vì `compose --build` của Compose v5 đòi cấp thêm quyền đọc file.

## 3. Kiểm tra sau khi triển khai (giờ đầu)
- [ ] `curl https://DOMAIN/api/health` trả `{"status":"ok"}`
- [ ] `docker compose -f docker-compose.prod.yml ps`: mọi service `running`, backend `healthy`
- [ ] Đăng nhập học viên, mở một bài học; đăng nhập giảng viên, mở màn giám thị (WebSocket kết nối)
- [ ] `docker compose -f docker-compose.prod.yml logs backend --since 10m` không có lỗi mới
- [ ] Có file sao lưu đầu tiên trong `./backups/`

## 3b. Chạy trên máy cá nhân (Windows + Docker Desktop)
Dùng đúng cấu hình production, chỉ khác `DOMAIN=localhost` (Caddy tự cấp chứng chỉ nội bộ). Đã chạy thử ngày 26/11/2026.

1. Mở Docker Desktop trước (cài ở `%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe`), chờ `docker info` chạy được. Cổng 80 và 443 phải trống.
2. Tạo `.env.prod` từ `.env.prod.example`: `DOMAIN=localhost`, sinh mật khẩu và `JWT_ACCESS_SECRET` bằng `openssl rand -hex 32` (Git Bash có sẵn `openssl`).
3. Build và chạy như mục 2. Cụm có tên Compose riêng `hton-prod` nên chạy song song được với cụm dev (`docker-compose.yml`, Postgres/Redis mở cổng 5432/6379).
4. Trình duyệt sẽ cảnh báo chứng chỉ. Bấm "Nâng cao → Tiếp tục", hoặc cài chứng chỉ gốc của Caddy để hết cảnh báo:
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.prod cp web:/data/caddy/pki/authorities/local/root.crt caddy-root.crt
   ```
   (trong Git Bash thêm `MSYS_NO_PATHCONV=1 ` vào đầu lệnh, kẻo đường dẫn `/data/...` bị đổi thành đường dẫn Windows) rồi mở `caddy-root.crt` → Install Certificate → Local Machine → "Trusted Root Certification Authorities".
5. Dựng lại dữ liệu demo từ đầu (xóa hết dữ liệu của cụm này):
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.prod down -v
   docker compose -f docker-compose.prod.yml --env-file .env.prod up -d
   docker compose -f docker-compose.prod.yml --env-file .env.prod exec backend node dist-seed/prisma/seed.js
   ```
   Chỉ làm mới kỳ thi mẫu (giữ dữ liệu khác): chạy lại riêng lệnh seed.

**Gặp lỗi khi chạy thử:**
- Backend khởi động lại liên tục với `P1000: Authentication failed`: volume `hton-prod_pgdata` đã có từ lần chạy trước với mật khẩu khác (Postgres chỉ đọc `POSTGRES_PASSWORD` lúc tạo volume). Sửa mà không mất dữ liệu: `... exec -T postgres psql -U hton -d hton -c "ALTER USER hton PASSWORD '<mật khẩu trong .env.prod>'"`, rồi chạy lại `up -d`.
- Không đo được giới hạn đăng nhập theo IP trên máy cá nhân: Docker Desktop NAT mọi kết nối nên backend chỉ thấy IP gateway (việc T5, làm trên VPS).

## 4. Cập nhật phiên bản
```bash
git pull
docker build -t hton-backend backend && docker build -t hton-web frontend
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d backend web
```
Backend chạy `prisma migrate deploy` khi khởi động nên migration mới được áp dụng ở bước này; trước khi cập nhật hãy sao lưu (mục 5). Bản từ ngày 08/12/2026 (vai trò và trạng thái tài khoản) có một migration thêm cột, tài khoản cũ đều `ACTIVE`. Bộ dữ liệu mẫu 9 khóa nạp bằng lệnh dưới đây (bản đã biên dịch; image production không có ts-node nên không dùng `npm run seed:dataset`). Cài mới thì chạy một lần; nơi đã nạp bằng bản cũ thì chạy lại để chuyển hai khóa CNTT sang `gv2@hton.local`:
```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod exec backend node dist-seed/prisma/seed-dataset.js
```
Lệnh chạy lại không nhân đôi dữ liệu; kỳ thi mẫu đã kết thúc được tạo lại mỗi lần chạy.
Tránh cập nhật **trong giờ thi**: backend khởi động lại vài giây, client tự gửi bù (IndexedDB) nhưng thí sinh sẽ thấy thông báo mất kết nối.

## 5. Sao lưu và khôi phục
- Container `backup` chạy `pg_dump` mỗi 24 giờ vào `./backups/hton-<thời điểm>.sql.gz`, giữ 7 bản. Nên chép thư mục này ra ngoài VPS định kỳ.
- Nếu `pg_dump` lỗi (sai mật khẩu, Postgres chưa sẵn sàng), log ghi `backup FAILED` và không tạo file. Trước 26/11/2026 lỗi này tạo ra một file rỗng 20 byte trông như bản sao lưu tốt. Kiểm tra định kỳ: `docker compose -f docker-compose.prod.yml logs backup | grep FAILED`.
- Sao lưu ngay: `docker compose -f docker-compose.prod.yml restart backup`.
- Khôi phục (ghi đè dữ liệu hiện tại):
```bash
docker compose -f docker-compose.prod.yml stop backend
gunzip -c backups/hton-YYYYMMDD-HHMMSS.sql.gz | docker compose -f docker-compose.prod.yml exec -T postgres sh -c 'psql -U "$POSTGRES_USER" -d postgres -c "DROP DATABASE $POSTGRES_DB WITH (FORCE)" -c "CREATE DATABASE $POSTGRES_DB" && psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
docker compose -f docker-compose.prod.yml start backend
```
File đính kèm bài học nằm ở volume `uploads`, không nằm trong bản sao lưu CSDL. Sao lưu riêng (đã chạy thử 27/11/2026; trong Git Bash thêm `MSYS_NO_PATHCONV=1 ` ở đầu lệnh):
```bash
docker run --rm -v hton-prod_uploads:/u:ro -v "$PWD/backups:/b" postgres:16-alpine tar czf /b/uploads-$(date +%Y%m%d).tgz -C /u .
```

## 6. Kế hoạch rollback
**Khi nào:** health check lỗi, tỉ lệ lỗi 5xx tăng gấp đôi, hoặc chức năng thi (vào thi/lưu/nộp) hỏng sau khi cập nhật.

**Cách làm (dưới 5 phút):**
1. `git checkout <tag hoặc commit trước>` (bản ổn định gần nhất: `v1.0`; các mốc cũ: `v0.4`, `v0.5`, `v0.6`)
2. `docker build -t hton-backend backend && docker build -t hton-web frontend
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d backend web`
3. Kiểm tra lại mục 3.
4. Lần cập nhật sau: `git checkout main` trước khi `git pull` (bước 1 để repo ở trạng thái detached HEAD, `git pull` sẽ báo lỗi).

**Migration:** Prisma không có migration ngược. Nếu bản lỗi đã chạy migration làm hỏng dữ liệu, khôi phục từ bản sao lưu trước lần cập nhật (mục 5). Vì vậy **sao lưu ngay trước mỗi lần cập nhật**.

### Diễn tập ngày 27/11/2026 (máy cá nhân, cụm production `hton-prod`)
| Bước | Làm gì | Thời gian | Kết quả |
|---|---|---|---|
| 1 | Triển khai `v1.0`, ghi số dòng 10 bảng chính, sao lưu (`restart backup`) | 30 giây | Bản sao lưu 25,7 KB |
| 2 | Cập nhật lên bản thử lỗi: thêm migration (cột mới trong `courses`) và đổi tiêu đề trang | 123 giây (build không có cache) | Migration chạy, DB có 14 migration |
| 3 | Rollback theo các bước 1–3 ở trên | **24 giây** (layer của `v1.0` còn trong cache Docker) | Health ok, tiêu đề cũ. Backend `v1.0` chạy bình thường dù DB thừa một migration ("No pending migrations to apply") |
| 4 | Khôi phục bản sao lưu trước cập nhật, đúng lệnh ở mục 5 | 10 giây | Số dòng 10 bảng khớp 100%, cột của bản lỗi đã mất. Đăng nhập học viên/giảng viên và WebSocket giám thị đều ổn |
| 5 | Khôi phục cùng file vào DB trống ở cụm riêng (`docker compose -p hton-restore ... up -d postgres`) | 4 giây | Số dòng khớp bản gốc |

**Ghi nhận:**
- Rollback nhanh nhờ cache build. Nếu cache đã bị dọn (`docker system prune`), thời gian build như bước 2, khoảng 2 phút, vẫn dưới 5 phút.
- Không cần sửa lệnh khôi phục ở mục 5: chạy nguyên văn đều được, kể cả trên DB mới.
- Thiếu lệnh sao lưu file đính kèm, nay đã thêm vào mục 5.

## 7. Giám sát
- Log: `docker compose -f docker-compose.prod.yml logs -f backend` (Nest ghi ra stdout; lượt quét chấm bài in số bài tự nộp/xếp hàng lại).
- Sức khỏe: `/api/health`; Docker tự khởi động lại container lỗi (`restart: unless-stopped`).
- Chi phí AI: bảng `ai_usages` (trạng thái, số token theo người dùng).

## Rủi ro đã biết
- Backend đặt `TRUST_PROXY=1` để lấy IP thật từ Caddy. Nếu thêm một proxy/CDN nữa phía trước thì tăng số này; nếu cho backend nhận request trực tiếp (không qua Caddy) thì bỏ biến này, kẻo client tự khai IP để lách giới hạn đăng nhập.
- Bộ đếm rate limit lưu trong bộ nhớ từng tiến trình: chỉ đúng khi chạy **một** instance backend.
- `npm audit`: còn 2 lỗi mức trung bình ở `uuid` (phụ thuộc của `exceljs`), chỉ xảy ra khi truyền tham số `buf`; bản sửa cần đổi phiên bản phá tương thích nên chưa áp dụng.
- Đăng nhập giới hạn 10 lần/phút cho mỗi cặp IP + email: cả phòng thi chung một IP vẫn đăng nhập được, nhưng thử một mật khẩu trên nhiều email từ một IP không bị chặn ở route này ([ADR-004](decisions/ADR-004-rate-limit-theo-nguoi-dung.md)).

## Đăng nhập Google
Web chỉ cần **Client ID**, không dùng Client Secret.
1. Mở https://console.cloud.google.com, tạo hoặc chọn một project.
2. Vào **Google Auth Platform** (tên cũ: OAuth consent screen), nhập tên ứng dụng và email hỗ trợ, chọn **External**. Khi còn ở chế độ thử nghiệm, chỉ email trong mục **Test users** đăng nhập được; bấm **Publish app** để mở cho mọi người.
3. Vào **Clients**, bấm **Create client**, chọn **Web application**.
4. Ở **Authorized JavaScript origins**, thêm `http://localhost`, `http://localhost:5173` và địa chỉ web thật (`https://...`). Không cần Redirect URI.
5. Chép Client ID vào `GOOGLE_CLIENT_ID` trong `backend/.env` (chạy thử) hoặc `.env.prod` (triển khai), rồi khởi động lại backend. Bỏ trống thì nút Google ẩn.

## Đăng nhập Facebook
Cần **App ID** và **App Secret**. App Secret chỉ đặt ở server, không đưa vào code hay gửi cho ai.
1. Mở https://developers.facebook.com, đăng nhập, bấm **My Apps → Create App**, chọn trường hợp sử dụng đăng nhập bằng Facebook (Facebook Login).
2. Trong phần Facebook Login, bật quyền `email` và `public_profile`.
3. Ở phần cài đặt Facebook Login, bật **Client OAuth login** và **Web OAuth login**, thêm `https://<tên miền>/login` vào **Valid OAuth Redirect URIs**. Khi app ở chế độ Development, địa chỉ `http://localhost` được phép sẵn.
4. Ở **App settings → Basic**, chép App ID và App Secret vào `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` trong `backend/.env` hoặc `.env.prod`, rồi khởi động lại backend.
5. Ở chế độ Development, chỉ người có vai trò trong app (chủ app, người thử) đăng nhập được. Muốn mở cho mọi người thì điền link chính sách quyền riêng tư và chuyển app sang **Live**; Meta có thể yêu cầu xét duyệt.

## Email và thông báo đẩy
- **Email** (nhắc chuỗi, mã liên kết Google): đặt `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`. Với Gmail, `SMTP_HOST=smtp.gmail.com`, mật khẩu là **mật khẩu ứng dụng**, không phải mật khẩu Gmail.
- **Thông báo đẩy**: chạy `npx web-push generate-vapid-keys` trong `backend`, đặt `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` và `VAPID_SUBJECT` (`mailto:` hoặc địa chỉ https). Giữ nguyên cặp khóa này; đổi khóa thì mọi thiết bị phải bật lại. Web phải chạy HTTPS.
