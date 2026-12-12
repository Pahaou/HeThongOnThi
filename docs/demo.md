# Kịch bản demo (10–15 phút)

Chạy trên cụm production ở máy cá nhân ([trien-khai.md, mục 3b](trien-khai.md#3b-chạy-trên-máy-cá-nhân-windows--docker-desktop)), mở `https://localhost`. Các bước dưới đã chạy thử tự động ngày 26/11/2026.

## Tài khoản

| Vai trò | Email | Mật khẩu |
|---|---|---|
| Học viên | `hv@hton.local` | `Hocvien@123` |
| Giảng viên | `gv@hton.local` | `Giangvien@123` |
| Giảng viên CNTT | `gv2@hton.local` | `Giangvien@123` |
| Quản trị | theo `ADMIN_EMAIL` trong `.env.prod` | theo `ADMIN_PASSWORD` |

`gv2` chỉ có sau khi nạp bộ dữ liệu 9 khóa (trên cụm production: `docker compose -f docker-compose.prod.yml --env-file .env.prod exec backend node dist-seed/prisma/seed-dataset.js`; trên máy dev: `npm run seed:dataset`, xem [README](../README.md#dữ-liệu)): `gv` sở hữu 7 khóa THPT, `gv2` sở hữu 2 khóa CNTT, nên mỗi giảng viên chỉ thấy khóa của mình ở **Soạn khóa học**. Tài khoản quản trị không soạn khóa học, chỉ duyệt người dùng và ẩn/xóa khóa.

## Chuẩn bị (trước buổi demo 10 phút)

1. Mở Docker Desktop, chạy cụm: `docker compose -f docker-compose.prod.yml --env-file .env.prod up -d`
2. Làm mới kỳ thi mẫu, mở từ 1 giờ trước tới 7 ngày sau. Bài làm cũ của kỳ thi này bị xóa, dữ liệu khác giữ nguyên:
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.prod exec backend node dist-seed/prisma/seed.js
   ```
3. Kiểm tra `curl -k https://localhost/api/health` trả `{"status":"ok"}`.
4. Kiểm tra `GEMINI_API_KEY` đã đặt trong `.env.prod` (không có key thì AI dùng phương án dự phòng) và máy có mạng. Gói miễn phí chỉ dùng với dữ liệu mẫu; hạn mức xem https://aistudio.google.com/rate-limit.
5. Sinh sẵn cache giải thích cho đề thi thử mẫu (chạy lại thì bỏ qua câu đã có):
   ```bash
   docker compose -f docker-compose.prod.yml --env-file .env.prod exec backend node dist-seed/scripts/ai-warmup.js
   ```
   Seed ở bước 2 cũng tạo sẵn dữ liệu cho phần AI: học viên mẫu đã ghi danh, một **bộ câu cá nhân**, một **đề thi thử AI đã nộp** ("Đề AI: 3 câu HTML và HTTP (mẫu)") và một **kỳ thi đã đóng** ("Kiểm tra 15 phút (đã đóng, mẫu)").
6. Mở 2 cửa sổ trình duyệt khác nhau (ví dụ Chrome thường và Chrome ẩn danh): một cho học viên, một cho giảng viên.
7. Muốn demo lại từ đầu hoàn toàn (học viên chưa ghi danh, chưa có lịch sử ôn): xem lệnh `down -v` ở mục 3b của runbook.

## Các bước

| # | Thời lượng | Vai trò | Làm gì | Điều cần chỉ ra |
|---|---|---|---|---|
| 1 | 1′ | Học viên | Đăng nhập, mở khóa "Nhập môn lập trình Web", bấm **Ghi danh miễn phí** | Danh mục khóa học, lộ trình |
| 2 | 1′ | Học viên | Học bài đầu (đọc hết bài tự tích hoàn thành), **Bài tiếp →** | Tiến độ học lưu theo bài |
| 3 | 2′ | Học viên | Vào **Ôn tập và thi thử**, **Bắt đầu ôn tập**, chọn đáp án, bấm **Kiểm tra** từng câu, **Kết thúc ôn tập** | Chấm ngay từng câu; nút **✦ AI giải thích** |
| 4 | 1′ | Học viên | Mở **Năng lực của tôi** và **Sổ tay câu sai**. Quay lại trang ôn tập, thấy **Ôn N câu theo điểm yếu** | Thống kê theo chủ đề, gợi ý ôn theo điểm yếu |
| 5 | 1′ | Giảng viên | **Soạn khóa học** → khóa → **Kỳ thi** → "Thi giữa kỳ (mẫu)" → **Màn giám thị** | Chấm xanh "Đang cập nhật trực tiếp" (WebSocket) |
| 6 | 1′ | Học viên | Menu **Kỳ thi** → **Vào thi**, xác nhận | Đề đóng băng lúc vào, đồng hồ do server giữ |
| 7 | 1′ | Học viên | Làm vài câu, nhấn **F5** | Các câu đã chọn vẫn còn; F5 **không** tính vi phạm (nhật ký ghi "Rời / tải lại trang") |
| 8 | 2′ | Học viên | DevTools (F12) → Network → **Offline**, chọn thêm vài câu, rồi bật lại **No throttling** | Bài vẫn làm được khi mất mạng; có mạng lại thì tự gửi bù |
| 9 | 1′ | Học viên | Chuyển sang tab/ứng dụng khác rồi quay lại | Cảnh báo trên màn hình thí sinh, màn giám thị tăng số vi phạm ngay |
| 10 | 1′ | Giảng viên | Trên màn giám thị đổi **Phân xử** sang "Nghi vấn"; ở trang chi tiết kỳ thi mở **Nhật ký** và **Gia hạn** | Nhật ký từng sự kiện; gia hạn khi thí sinh mất kết nối |
| 11 | 1′ | Học viên | **Nộp bài** | Chấm qua hàng đợi; điểm chỉ công bố khi kỳ thi đóng |
| 12 | 1′ | Giảng viên | **Ngân hàng câu hỏi** → **Nhập từ Excel** (có **file mẫu**) và **✦ Tạo bằng AI** | Câu do AI tạo vào trạng thái "Chờ duyệt (AI)" kèm đoạn căn cứ, giảng viên duyệt mới dùng |

### Phần AI theo vai trò (thêm 6–8 phút, tùy thời gian)

| # | Thời lượng | Vai trò | Làm gì | Điều cần chỉ ra |
|---|---|---|---|---|
| A1 | 1′ | Giảng viên | Ngân hàng câu hỏi → **✦ AI rà soát**, lọc **Có cảnh báo**, chọn nhiều câu → **Duyệt** | AI chỉ cảnh báo; giảng viên quyết định; câu chưa hợp lệ bị giữ lại |
| A2 | 1′ | Giảng viên | Đề thi thử → **✦ AI đề xuất ma trận** → bảng **Kho có**, **Sinh bù bằng AI** | AI đề xuất, server kiểm tra và đếm kho thật |
| A3 | 1′ | Giảng viên | Kỳ thi "Kiểm tra 15 phút (đã đóng, mẫu)" → **Tóm tắt bằng AI** | Số liệu server tính, AI chỉ diễn giải, không nhận tên thí sinh |
| A4 | 1′ | Học viên | Ôn tập → **✦ Bộ câu của tôi (AI)** → **Xem câu**, **Đề xuất cho giảng viên** | Câu cá nhân chỉ mình thấy, nhãn "chưa kiểm duyệt"; giảng viên thấy bản đề xuất trong hàng chờ duyệt |
| A5 | 1′ | Học viên | Ôn tập → **Đề thi thử theo yêu cầu (AI)**: "10 câu, 15 phút, HTML" → làm vài câu → mở trợ lý AI | Đề chọn câu bằng thuật toán; **đang làm đề tính giờ thì AI khóa** |
| A6 | 1′ | Học viên | Mở "Đề AI: 3 câu HTML và HTTP (mẫu)" ở **Lịch sử làm bài** → **Phân tích bằng AI** | Kế hoạch 7 ngày chỉ trỏ tới bài học/đề có thật |
| A7 | 1′ | Học viên | Mở một bài học → **Hỏi trợ lý AI**, tích "Hỏi kèm bài học đang xem" | Lịch sử chat lưu lại; ngữ cảnh do server lấy sau khi kiểm tra quyền |

## Khi có sự cố trong lúc demo

- **Không có mạng hoặc API key:** các tính năng AI tự chuyển sang phương án dự phòng (giải thích của giảng viên kèm trích đoạn bài học, lời khuyên ôn soạn sẵn). Tạo câu hỏi bằng AI báo "Tính năng AI chưa được bật". Đây cũng là một điểm demo (ADR-005).
- **Kỳ thi báo đã đóng hoặc đã làm:** chạy lại lệnh seed ở bước Chuẩn bị 2.
- **Trình duyệt chặn vì chứng chỉ:** bấm "Nâng cao → Tiếp tục", hoặc cài chứng chỉ gốc Caddy (runbook mục 3b).

## Ghi chú cho người trình bày

- Đổi tab không phạt ngay. Số vi phạm chỉ là căn cứ, giảng viên phân xử ở cột **Phân xử**.
