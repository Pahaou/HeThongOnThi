# Rà chuyển động `frontend/src` (chế độ chỉ đọc, 05/12/2026)

Phạm vi: toàn bộ `frontend/src` (CSS thuần một file `index.css`, không có thư viện motion; không có `transition`/`animation` trong .tsx). Nhịp dùng: thẻ khóa học/lộ trình (thường), nút (rất thường), thanh tiến độ (thường), tooltip biểu đồ (hiếm), spinner/typing AI (hiếm).

| # | Mức | Nhóm | Vị trí | Vấn đề | Xử lý |
|---|---|---|---|---|---|
| 1 | Critical | Hiệu năng | `.progress-fill` (index.css ~585), `ProgressBar.tsx:12` | `transition: width` gây layout mỗi khung hình | `transform: scaleX(var(--p))`, origin trái. Đã sửa (Task 1) |
| 2 | Important | Cohesion/token | toàn file | Không có token easing/duration; transition dùng `0.15s` mặc định `ease` | Thêm `--ease-out`, `--ease-in-out`, `--press-scale`. Đã sửa |
| 3 | Important | Phản hồi | `button`, `.button` | Không có press state, không transition | `:active scale(0.97)` 120 ms. Đã sửa |
| 4 | Important | Hover cảm ứng | `.course-card`, `.path-card` (:hover nâng thẻ) | Hover dính trên màn cảm ứng | Gói trong `(hover: hover) and (pointer: fine)`. Đã sửa |
| 5 | Important | Easing | `.course-card`, `.path-card`, `.viz-tooltip` | Easing mặc định `ease` | Dùng `--ease-out`. Đã sửa |
| 6 | Important | Reduced-motion | `.login-spinner`, `.ai-typing i` | Tắt hẳn animation, mất báo trạng thái | Spinner chậm lại, typing giữ opacity tĩnh. Đã sửa |
| 7 | Important | Token | thiếu lớp báo trạng thái | Task 2 và 4 cần fade ngắn | Thêm `.fade-status`. Đã sửa |
| 8 | Low | Nhất quán | `.topic-item:hover`, `.outline a:hover`, `.ai-fab:hover`, `.login-submit:hover` | Hover đổi màu/brightness chưa bọc media hover, không transition (đổi tức thì, không hại) | Để lại |
| 9 | Low | Easing | `@keyframes ai-blink` (`ease` mặc định, lặp) | Chấp nhận được cho chỉ báo lặp | Để lại |
| 10 | Info | Phòng thi | `ExamTakePage` + CSS | Không có chuyển động; chuyển câu/phím tắt phải giữ không animation | Task 2 |

Không thấy: `transition: all`, `scale(0)`, `ease-in`, `will-change`, animate thuộc tính layout nào khác ngoài #1.

Cơ hội thêm (để các task sau): fade "Đã lưu" (Task 2), modal nộp bài (Task 3), điểm đếm + vòng tiến độ (Task 4).
