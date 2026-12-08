# Báo cáo layout shift (Task 5, ngày 06/12/2026)

Đo bằng `scripts/shifts.cjs` của skill `fix-layout-shift`: bản build production (`vite preview`) gọi backend trên DB thử đã seed bộ dữ liệu, mạng Slow 4G, tắt cache, CPU chậm 4× ở mobile, hai bề rộng 390×844 và 1440×900, theo dõi thêm 3 giây sau khi trang tải xong. Trang học viên đo bằng tài khoản mẫu `hv@hton.local`, mỗi lần đo một phiên đăng nhập mới (backend thu hồi phiên khi refresh token bị dùng lại).

## Phần 1 — Cái gì đã dịch

| # | Mức | Ở đâu | Cái gì dịch | Nguyên nhân | Sửa |
|---|---|---|---|---|---|
| 1 | Mis-tap | `/courses/:slug/practice`, mobile và desktop | Cả lưới ôn tập (form chọn chủ đề, các ô tích) bị đẩy xuống 239 px trên desktop; trên mobile bị đẩy ra khỏi màn hình, lúc 5,4–6,1 giây | Thẻ "Gợi ý ôn theo điểm yếu" phía trên chỉ là một dòng "Đang phân tích…" rồi cao lên theo lời khuyên AI | Đưa thẻ xuống dưới lưới (`pages/PracticeHomePage.tsx`, chỗ `<WeaknessCard>`), trạng thái chờ dựng đúng khung thẻ thật (`components/WeaknessCard.tsx`, nhánh `!rec`) |
| 2 | Jump | `/gioi-thieu`, cả hai bề rộng | Cả `main` nhảy lên 16 px lúc 3,1–3,7 giây | Dòng "Đang tải…" của Suspense có margin; ở trang tràn viền `main` không có padding nên margin lọt ra ngoài (margin collapse) rồi biến mất khi trang tải xong | `main:not(.container) { display: flow-root }` (`index.css`, cuối file) |
| 3 | Jitter | Mọi trang khi đã đăng nhập, desktop | Thanh menu: các link "Khóa học", "Lộ trình" dịch trái khoảng 260 px lúc 2,4 giây | Menu căn phải, vẽ theo trạng thái "chưa đăng nhập" rồi chèn link tài khoản khi phiên khôi phục xong | Link cố định đứng sau logo; nhóm tài khoản (`.nav-account`) ở mép phải và chỉ vẽ khi đã biết phiên (`App.tsx`, `Header`; `index.css`, `.topbar nav`) |

## Phần 2 — Đã đổi gì và vì sao

1. **Trang ôn tập.** Form chọn chủ đề là hành động chính nên được đặt lên trên. Thẻ gợi ý có chiều cao không biết trước (lời khuyên AI dài ngắn khác nhau) nên nằm dưới, mọi thay đổi chiều cao của nó chỉ đẩy phần bên dưới nó. Trạng thái chờ có cùng tiêu đề, một dòng chữ và một nút, nên bước nhảy còn lại rất nhỏ. Đánh đổi: gợi ý theo điểm yếu nằm thấp hơn trước.
2. **Trang giới thiệu.** `flow-root` giữ margin của con bên trong `main`, nên nội dung chờ và nội dung thật đều bắt đầu ở cùng một chỗ. Áp cho mọi `main` không có `.container` (trang giới thiệu, đăng nhập, đăng ký), không đổi giao diện vì các trang đó tự đặt khoảng cách bên trong.
3. **Thanh menu.** Trước đây menu đoán "chưa đăng nhập" rồi sửa lại. Giờ phần phụ thuộc phiên không vẽ cho tới khi biết phiên, và nằm ở mép phải tách khỏi link cố định, nên khi nó xuất hiện không có gì bị đẩy. Đánh đổi: trên mạng chậm, mép phải menu trống trong lúc chờ phiên (trên Slow 4G khoảng 2 giây). Trên mobile menu thu gọn sau nút ☰, giữ nguyên cách hiển thị.

## Phần 3 — Chưa xử lý ở đây

- `/courses/:slug/stats` mobile: nút AI nổi (`button.ai-fab`) biến mất ngay sau một thao tác, điểm dịch chuyển 0 (phần tử cố định, không đẩy nội dung). Không phải layout shift, ghi lại để kiểm khi soát giao diện.
- Phòng thi `/exams/:id/take` và trang làm bài `/practice/:id` không đo bằng script (cần bắt đầu bài làm, tạo dữ liệu thật). Phần đồng hồ đã dùng `tabular-nums` từ trước; các bước tương tác (chọn đáp án, lưu, hộp thoại nộp) được kiểm ở Task 2–3.
- Trang giảng viên (`/manage/*`) ngoài phạm vi kế hoạch (chỉ trang học viên và trang công khai).
- Video ghép trước/sau không tạo được: bản ffmpeg của Playwright không có bộ mã cần cho `compare`. Video từng lần đo nằm ở thư mục nháp của phiên (`scratchpad/shifts/out/layout-shift/<nhãn>/`), không commit.

## CLS trước / sau

| Trang | Mobile trước → sau | Desktop trước → sau |
|---|---|---|
| `/` | 0 → 0 | 0 → 0 |
| `/paths` | 0 → 0 | 0 → 0 |
| `/paths/on-thi-tong-hop` | 0 → 0 | 0 → 0 |
| `/courses/lich-su-thpt` | 0 → 0 | 0 → 0 |
| `/gioi-thieu` | 0.0175 → 0 | 0.0119 → 0 |
| `/login` | 0 → 0 | 0 → 0 |
| `/my-courses` | 0 → 0 | 0.0026 → 0 |
| `/exams` | 0 → 0 | 0.0025 → 0 |
| `/courses/lich-su-thpt/practice` | **0.2065** → 0 | 0.0746 → 0 |
| `/courses/lich-su-thpt/stats` | 0 → 0 | 0.0025 → 0 |
| `/courses/lich-su-thpt/wrong` | 0 → 0 | 0.0025 → 0 |

## Soát cuối (Task 7)

- Tương phản WCAG (tính từ token trong `index.css`): mọi cặp chữ/nền chính đạt AA ở cả sáng và tối (thấp nhất: `--muted` trên `--bg` sáng 5,27). `--ai` trên nền tối chỉ 2,81 nhưng không dùng làm màu chữ ở đâu (chỉ viền, nền nút AI có chữ trắng, tương phản 5,76).
- Trình duyệt thật (Chrome, bản build): phòng thi nhận phím B (chọn đáp án câu 1), → (focus sang câu 2), F (đánh dấu); không lỗi JS ở sáng/tối × 1440/390. Ảnh: `docs/img/ui-motion/` (thư viện, kết quả ôn tập, phòng thi).
- Sửa khi soát: số điểm giữa vòng bị `.score span` làm xám; viền đánh dấu ô câu chuyển ra ngoài ô (đủ tương phản cả khi ô đã tô); hover chỉ áp cho chuột ở `.outline a`, `.topic-item`, `.login-submit`, `.login-links a`, `.ai-fab`; bỏ bo của `.progress-fill` (không bẹp khi scaleX); ẩn dòng gợi ý phím tắt trên màn cảm ứng.
- Chưa kiểm: Esc khi đang toàn màn hình (headless không mô phỏng được) — hướng dẫn đã ghi đừng dùng Esc để đóng hộp thoại; độ mượt cảnh 3D trên điện thoại thật.
