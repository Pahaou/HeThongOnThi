# Nâng cấp giao diện và chuyển động cho HTON — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Áp phần đúng của prompt "UI website ôn thi & thi trực tuyến" (đã review ngày 05/12) lên giao diện HTON đang chạy — phòng thi tập trung, dùng được hoàn toàn bằng bàn phím; trang kết quả có điểm nhấn; chuyển động đúng chuẩn và rẻ — mà không đổi stack, không đổi màu thương hiệu, không đụng logic thi.

**Architecture:** Sửa tại chỗ trên React 19 + Vite + CSS thuần (token trong `frontend/src/index.css`). Logic thuần (phím tắt, điều hướng câu, đếm điểm) tách ra `frontend/src/lib/*.ts` và test bằng `node --test` (Node 24 chạy thẳng `.ts`, không thêm dependency). Mỗi task do một skill thiết kế/kiểm tra dẫn dắt (bảng dưới).

**Tech Stack:** React 19, TypeScript 5.8, Vite 6, CSS thuần, `lucide-react` (đã có), Node 24 `node:test`.

**Spec:** prompt người dùng dán ngày 05/12 + bản review trong hội thoại (các mục "phải sửa trước khi dùng", "nên giữ", "phạm vi nhỏ nhất").

## Skill nào cho việc nào

| Việc | Skill dẫn dắt | Skill kiểm tra | Vì sao |
|---|---|---|---|
| Rà toàn bộ chuyển động hiện có, lập danh sách sửa (Task 1) | `improve-animations` (chỉ đọc, ra kế hoạch) | `animation-performance` | Biết hiện trạng trước khi sửa; bắt các thuộc tính animate gây layout (vd. `transition: width`) |
| Token chuyển động, nút nhấn, focus, reduced-motion (Task 1) | `emil-design-eng` | `animation-performance` | Press state, đường cong, nguyên tắc "không scale(0), không ease-in" |
| Phòng thi: phím tắt, đồng hồ cảnh báo, chỉ báo đã lưu (Task 2) | `remove-animations` (bỏ chuyển động thừa ở bề mặt dùng liên tục) | `break-ui` (8 phương án, câu dài, 100 câu), `mobile-native` (điện thoại) | Phòng thi cần gần như không có animation và phải chịu dữ liệu xấu nhất |
| Đánh dấu câu + hộp thoại xác nhận nộp bài (Task 3) | `animate` (modal 250 ms) | `emil-design-eng`, `review-animations` | Một animation có mục đích, ngắt được, origin đúng |
| Trang kết quả: đếm điểm, vòng tiến độ, danh sách đúng/sai (Task 4) | `find-animation-opportunities` → `animate` + `choreograph` (stagger không đều) | `review-animations`, `animation-performance` | Nơi duy nhất được thêm điểm nhấn; nhiều phần tử chuyển động cùng lúc |
| Nội dung nhảy khi tải dữ liệu (Task 5) | `fix-layout-shift` | `playwright-cli` | Đo thật trên mạng chậm, 390 px và 1440 px |
| Landing 3D (Task 6, **chỉ làm khi người dùng đồng ý**) | `design-taste-frontend` | `choreograph`, `animation-performance`, `mobile-native` | Skill dành cho trang giới thiệu có hero; 3D là phần đắt nhất |
| Soát cuối: tương phản, bàn phím, ảnh chụp 4 cỡ màn | `ui-ux-pro-max` | `playwright-cli`, `review-animations` | WCAG AA, focus, ảnh chụp 1440/1024/768/390 |
| Thực thi, test, xác minh | `superpowers:subagent-driven-development`, `superpowers:test-driven-development`, `superpowers:verification-before-completion` | — | Quy trình chung |

Không dùng: `gestures`, `apple-design`, `animate-expo`, `write-swift`, `ask-sonner`, `pick-ui-library` (chưa cần toast/thư viện UI), `prototype`, `learn-taste`, `animation-vocabulary`.

## Global Constraints

- Không đổi stack: không Tailwind, không React 18, không Radix/Sonner/GSAP. Hộp thoại dùng `<dialog>` của trình duyệt.
- Dependency được người dùng duyệt (05/12): `motion` (dùng khi cần spring, exit, layout hoặc scroll-driven; hover/press/đổi màu vẫn dùng CSS), và cho Task 6: `three`, `@react-three/fiber`, `@react-three/drei`. Chọn bản tương thích React 19 (kiểm peerDependencies trước khi cài), ghi phiên bản chính xác. Dependency khác phải hỏi người dùng.
- Đối tượng sản phẩm: cả học sinh THPT ôn thi tốt nghiệp và sinh viên CNTT (đúng 9 khóa trong bộ dữ liệu).
- Giữ màu thương hiệu hiện có (`--primary`, `--ai`, nền sáng/tối trong `index.css`); không dùng palette xanh đêm/cyan của prompt ngoài Task 6.
- Không đụng logic thi: đóng băng đề, autosave/IndexedDB (`lib/answer-store.ts`), giám sát (`lib/exam-guard.ts`), gia hạn giờ, nộp bài và hàng đợi chấm. Chỉ đổi lớp hiển thị và thêm phím tắt.
- Câu hỏi có 3 loại `SINGLE`, `MULTIPLE`, `TRUE_FALSE`, tối đa 8 phương án (`MAX_OPTIONS = 8`): phím chọn phương án là A–H (và 1–8).
- Kỳ thi chính thức chỉ có điểm khi kỳ thi đóng: không hiện đáp án/lời giải cho kỳ thi đang mở.
- Token: `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)`. Chỉ animate `transform`, `opacity` (`clip-path`, `stroke-dashoffset` được phép). Không `transition: all`. Nút: `:active { transform: scale(0.97) }` 120 ms. Không `scale(0)`, không ease-in.
- Phòng thi: chuyển câu và mọi thao tác bàn phím không có animation; đồng hồ đổi sang màu cảnh báo khi còn ≤ 5 phút, không nhấp nháy; "Đã lưu" fade 150 ms; modal nộp bài 250 ms `--ease-out`.
- Trang kết quả: điểm đếm từ 0 trong 800 ms, vòng tiến độ vẽ bằng `stroke-dashoffset`, danh sách stagger 30–60 ms không đều; mọi chuỗi ngắt được, không chặn bấm.
- `prefers-reduced-motion`: giảm, không tắt hết — giữ fade ngắn báo trạng thái, bỏ đếm số (hiện ngay số cuối) và stagger.
- Kiểm tra mỗi task: `cd frontend && npm run build && npm run lint`; test thuần: `node --test src/lib/*.test.ts`.
- Commit theo `docs/quy-uoc.md`, scope `fe`, kết thúc bằng `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nhánh riêng `feat/ui-motion`.

## Review Focus

1. Gõ phím khi focus đang ở ô nhập khác (vd. khung chat AI mở trong lúc thi) — phím tắt phòng thi không được chọn đáp án. → test `isTypingTarget` trong Task 2.
2. Câu `MULTIPLE`: phím chọn phải bật/tắt phương án, không thay thế lựa chọn cũ. → test trong Task 2.
3. Phím chọn phương án vượt số phương án của câu (vd. nhấn G khi câu có 4 phương án) — bỏ qua. → test trong Task 2.
4. Bấm "Nộp bài" khi đang mất mạng hoặc phiên bị mở nơi khác — hộp thoại không được nộp vượt các khóa sẵn có (`submitting`, `sessionLost`). → bước kiểm tra tay trong Task 3.
5. Người dùng bấm "xem câu sai" trong lúc điểm đang đếm — giao diện không đợi, số hiện ngay giá trị cuối. → test `countUpFrames` trong Task 4.

---

### Task 1: Rà chuyển động và token dùng chung

**Skill:** `improve-animations` (rà, ghi kết quả vào `docs/superpowers/plans/animation-audit.md`), rồi `emil-design-eng` để sửa; kiểm bằng `animation-performance`.

**Files:**
- Create: `docs/superpowers/plans/animation-audit.md` (đầu ra của improve-animations: danh sách vấn đề + mức độ)
- Modify: `frontend/src/index.css` (khối `:root` token; `.progress-fill` dòng ~585; các `transition` liệt kê trong bản rà; khối `@media (prefers-reduced-motion: reduce)` ~1729 và ~1940)

**Interfaces:**
- Produces: biến CSS `--ease-out`, `--ease-in-out`, `--press-scale: 0.97`; lớp `.fade-status` (opacity 150 ms `--ease-out`) dùng ở Task 2 và 4.

- [ ] **Step 1:** Chạy skill `improve-animations` ở chế độ chỉ đọc trên `frontend/src`, lưu bản rà vào `docs/superpowers/plans/animation-audit.md`.
- [ ] **Step 2:** Thêm token vào `:root`; đổi `.progress-fill` từ `transition: width` sang `transform: scaleX(var(--p))` với `transform-origin: left` (`components/ProgressBar.tsx:12` đang truyền `style={{ width: \`${value}%\` }}` → đổi thành `style={{ '--p': value / 100 } as CSSProperties}`).
- [ ] **Step 3:** Nút (`button`, `.button`): `transition: transform 120ms var(--ease-out), background-color 150ms, color 150ms`; `:active { transform: scale(var(--press-scale)) }`. Hover chỉ trong `@media (hover: hover) and (pointer: fine)`.
- [ ] **Step 4:** Sửa các mục Critical/Important trong bản rà (không động vào phòng thi — để Task 2).
- [ ] **Step 5:** Kiểm: `grep -n "transition: all\|transition: width\|ease-in[;) ]" frontend/src/index.css` không còn kết quả; `npm run build && npm run lint` sạch.
- [ ] **Step 6:** Commit `feat(fe): token chuyển động dùng chung, nút nhấn và thanh tiến độ không animate width`.

### Task 2: Phòng thi dùng được hoàn toàn bằng bàn phím

**Skill:** `remove-animations` (bỏ mọi chuyển động ở phòng thi trừ phản hồi nhấn và "Đã lưu"); kiểm bằng `break-ui` (8 phương án, câu 2.000 ký tự, 100 câu) và `mobile-native` (390 px).

**Files:**
- Create: `frontend/src/lib/exam-keys.ts`, `frontend/src/lib/exam-keys.test.ts`
- Modify: `frontend/src/pages/ExamTakePage.tsx` (khối render ~331–438, thêm 1 `useEffect` keydown), `frontend/src/index.css` (`.clock.urgent`, chỉ báo lưu)

**Interfaces:**
- Produces:
  - `optionIndexForKey(key: string, optionCount: number): number | null` — `'a'..'h'`, `'A'..'H'`, `'1'..'8'` → 0..7; ngoài phạm vi số phương án → `null`.
  - `nextQuestionIndex(current: number, key: 'ArrowLeft' | 'ArrowRight', total: number): number` — kẹp trong `[0, total-1]`.
  - `isTypingTarget(el: Element | null): boolean` — `true` với `input[type=text|search|email|password]`, `textarea`, `[contenteditable]`, `select`; `false` với radio/checkbox.
  - `isWarningTime(remainingSec: number): boolean` — `remainingSec <= 300`.

- [ ] **Step 1: Viết test hỏng** trong `exam-keys.test.ts` (`import test from 'node:test'; import assert from 'node:assert/strict'`):
  - `optionIndexForKey('b', 4) === 1`; `optionIndexForKey('H', 8) === 7`; `optionIndexForKey('3', 4) === 2`; `optionIndexForKey('g', 4) === null`; `optionIndexForKey('x', 8) === null`.
  - `nextQuestionIndex(0, 'ArrowLeft', 10) === 0`; `nextQuestionIndex(9, 'ArrowRight', 10) === 9`; `nextQuestionIndex(4, 'ArrowRight', 10) === 5`.
  - `isTypingTarget` với `textarea` → true, `input[type=radio]` → false, `null` → false (dùng object giả có `tagName`, `type`, `isContentEditable`).
  - `isWarningTime(300) === true`, `isWarningTime(301) === false`.
- [ ] **Step 2:** Chạy `cd frontend && node --test src/lib/exam-keys.test.ts` → FAIL (module chưa có).
- [ ] **Step 3:** Viết `exam-keys.ts` (chỉ cú pháp TS xóa được: không `enum`, không `namespace`, để Node chạy thẳng).
- [ ] **Step 4:** Chạy lại → PASS.
- [ ] **Step 5:** Trong `ExamTakePage`: câu "hiện tại" = thẻ `article.question-card` đang chứa focus (mặc định câu 1). Một `useEffect` lắng nghe `keydown` trên `window`: bỏ qua nếu `isTypingTarget(document.activeElement)`, `sessionLost`, hoặc có phím bổ trợ (Ctrl/Alt/Meta). ←/→: focus thẻ câu kế (`tabIndex={-1}`) và `scrollIntoView({ block: 'start' })` không smooth. Phím phương án: gọi đúng hàm `choose(q, optionId)` sẵn có (giữ nguyên hành vi MULTIPLE bật/tắt). Không thêm animation.
- [ ] **Step 6:** Đồng hồ: lớp cảnh báo theo `isWarningTime(remaining)` (thay ngưỡng `< 60` hiện tại); màu chữ dùng token sẵn có `--warn-text` (không dùng `--warn` #e0a800 cho chữ — không đạt AA trên nền trắng), kiểm lại giá trị ở chế độ tối; không nhấp nháy. Chỉ báo lưu: khi `saveText` đổi, lớp `.fade-status` chạy opacity 0→1 trong 150 ms.
- [ ] **Step 7:** Dòng gợi ý phím tắt nhỏ dưới thanh thi: "Phím A–H chọn đáp án · ←/→ chuyển câu".
- [ ] **Step 8:** Kiểm tay bằng `playwright-cli`: mở một kỳ thi mẫu, dùng chỉ bàn phím chọn đáp án 3 câu, chuyển câu, nộp; mở khung chat AI và gõ chữ "a" → không đổi đáp án. Chạy `break-ui` cho phòng thi. `npm run build && npm run lint` sạch.
- [ ] **Step 9:** Commit `feat(fe): phòng thi dùng bàn phím, cảnh báo 5 phút, chỉ báo đã lưu`.

### Task 3: Đánh dấu câu và hộp thoại nộp bài

**Skill:** `animate` (modal); kiểm bằng `emil-design-eng`, `review-animations`.

**Files:**
- Create: `frontend/src/lib/flags.ts`, `frontend/src/lib/flags.test.ts`, `frontend/src/components/ConfirmDialog.tsx`
- Modify: `frontend/src/pages/ExamTakePage.tsx` (`confirmSubmit` ~321, `q-nav` ~396, thẻ câu), `frontend/src/index.css`

**Interfaces:**
- Produces:
  - `loadFlags(examId: string): Set<string>` / `saveFlags(examId: string, ids: Set<string>): void` — `sessionStorage` khóa `hton-flags:<examId>`, bọc try/catch (không có storage thì trả Set rỗng). Đánh dấu chỉ ở máy học viên, không gửi server.
  - `ConfirmDialog({ open, title, message, confirmLabel, onConfirm, onCancel }): JSX.Element` — dùng `<dialog>` + `showModal()`; Esc = hủy; focus vào nút Hủy khi mở.

- [ ] **Step 1: Test hỏng** `flags.test.ts`: lưu `{'q1','q3'}` rồi tải lại ra đúng tập (giả `sessionStorage` bằng Map gắn vào `globalThis`); storage ném lỗi → `loadFlags` trả Set rỗng, `saveFlags` không ném.
- [ ] **Step 2:** `node --test src/lib/flags.test.ts` → FAIL.
- [ ] **Step 3:** Viết `flags.ts`. **Step 4:** chạy lại → PASS.
- [ ] **Step 5:** Nút "Đánh dấu" trên mỗi thẻ câu (icon `Flag` của lucide, `aria-pressed`), ô trong `q-nav` có dấu khi được đánh dấu; phím `F` bật/tắt đánh dấu câu hiện tại (thêm vào xử lý phím Task 2).
- [ ] **Step 6:** `ConfirmDialog` thay `confirm()` trong `confirmSubmit`: nội dung nêu số câu chưa làm và số câu đã đánh dấu. Mở: opacity 0→1 + `scale(0.96→1)` 250 ms `--ease-out`, `transform-origin: center`; đóng không animate. Giữ nguyên điều kiện `submitting || sessionLost` và lời gọi `guard.quietly(...)` bao quanh việc mở hộp thoại (để rời focus không bị tính vi phạm).
- [ ] **Step 7:** Kiểm tay: Esc hủy; Tab chỉ chạy trong hộp thoại; đang `sessionLost` thì nút Nộp vẫn bị khóa; mất mạng → bấm nộp vẫn vào luồng "chờ mạng để nộp" như cũ. `review-animations` trên diff. Build + lint sạch.
- [ ] **Step 8:** Commit `feat(fe): đánh dấu câu và hộp thoại xác nhận nộp bài`.

### Task 4: Trang kết quả có điểm nhấn

**Skill:** `find-animation-opportunities` (chốt chỗ được animate trên `PracticePage` kết quả, `MockAnalysisPanel`, kết quả kỳ thi đã đóng ở `MyExamsPage`), `animate` + `choreograph`; kiểm `review-animations`, `animation-performance`.

**Files:**
- Create: `frontend/src/lib/count-up.ts`, `frontend/src/lib/count-up.test.ts`, `frontend/src/components/ScoreRing.tsx`
- Modify: `frontend/src/pages/PracticePage.tsx` (khối `.score` ~222), `frontend/src/index.css`

**Interfaces:**
- Produces:
  - `countUpValue(target: number, elapsedMs: number, durationMs = 800): number` — easing ra (cùng hình `--ease-out`), làm tròn 2 chữ số, `elapsedMs >= durationMs` → đúng `target`.
  - `ScoreRing({ score, max = 10 }): JSX.Element` — SVG, vẽ bằng `stroke-dashoffset` (CSS transition 800 ms `--ease-out`), số ở giữa đếm bằng `requestAnimationFrame` ghi thẳng vào `ref.current.textContent` (không `setState` mỗi khung); reduced-motion → hiện ngay giá trị cuối.

- [ ] **Step 1: Test hỏng** `count-up.test.ts`: `countUpValue(8.5, 0) === 0`; `countUpValue(8.5, 800) === 8.5`; `countUpValue(8.5, 2000) === 8.5`; giá trị tăng đơn điệu với elapsed 100, 200, …, 700; `countUpValue(8.5, 400) > 4.25` (ease-out đi nhanh trước).
- [ ] **Step 2:** FAIL. **Step 3:** viết `count-up.ts`. **Step 4:** PASS.
- [ ] **Step 5:** `ScoreRing` thay khối `.score` ở kết quả ôn tập/thi thử. Bấm vào vòng hoặc cuộn đi trong lúc đếm → dừng rAF, hiện số cuối.
- [ ] **Step 6:** Danh sách câu đúng/sai: stagger bằng `animation-delay` theo chỉ số với bước không đều (vd. `min(i, 8) * 40ms + (i % 3) * 10ms`), tối đa 10 phần tử đầu, phần còn lại hiện ngay; chỉ opacity + `translateY(8px→0)` 200 ms. Không áp cho kỳ thi chính thức đang mở (không có danh sách đúng/sai).
- [ ] **Step 7:** Kiểm: `animation-performance` (chỉ transform/opacity/stroke-dashoffset), reduced-motion bật trong DevTools → số hiện ngay, không stagger. Build + lint sạch.
- [ ] **Step 8:** Commit `feat(fe): trang kết quả đếm điểm và vòng tiến độ`.

### Task 5: Chặn nội dung nhảy khi tải

**Skill:** `fix-layout-shift` (đo bằng trình duyệt thật, mạng chậm, 390 px và 1440 px); kiểm bằng `playwright-cli`.

**Files:**
- Modify: các trang skill tìm ra (dự kiến `CatalogPage.tsx`, `StatsPage.tsx`, `MyCoursesPage.tsx`, `CourseDetailPage.tsx`) và `index.css`
- Create: `docs/superpowers/plans/layout-shift-report.md` (đo trước/sau, số CLS thật)

- [ ] **Step 1:** Chạy `fix-layout-shift` trên các trang công khai và trang học viên đăng nhập bằng `hv@hton.local`; ghi số đo trước vào báo cáo.
- [ ] **Step 2:** Sửa từ gốc (giữ chỗ cho khối dữ liệu, kích thước ảnh, `tabular-nums` cho số thay đổi). Không dùng skeleton nhấp nháy.
- [ ] **Step 3:** Đo lại, ghi số sau vào báo cáo; mọi trang CLS < 0.1. Build + lint sạch.
- [ ] **Step 4:** Commit `fix(fe): chặn nội dung nhảy khi tải dữ liệu`.

### Task 6: Landing có hero 3D và chuyển động (người dùng đã duyệt 05/12)

**Skill:** `design-taste-frontend` (bố cục, chữ, một màn hình mỗi section), `choreograph` (hero vào trang, scroll-driven), `animate`; kiểm bằng `animation-performance`, `mobile-native`, `review-animations`.

**Files:**
- Create: `frontend/src/pages/LandingPage.tsx`, `frontend/src/landing/HeroScene.tsx` (toàn bộ R3F, chỉ được import qua `React.lazy`), `frontend/src/landing/scene-budget.ts`, `frontend/src/landing/scene-budget.test.ts`, `frontend/src/landing/ExamPreview.tsx` (khung phòng thi thật dựng bằng HTML, dùng lại lớp CSS của phòng thi, dữ liệu là 1 câu mẫu cố định), `frontend/public/landing-poster.webp` (ảnh tĩnh chụp từ chính cảnh 3D, dùng khi đang tải/không có WebGL)
- Modify: `frontend/src/App.tsx` (route `/gioi-thieu` công khai; link "Giới thiệu" ở header khi chưa đăng nhập), `frontend/package.json`, `frontend/src/index.css`

**Interfaces:**
- Produces: `particleCount(opts: { reducedMotion: boolean; cores?: number; memoryGb?: number; mobile: boolean }): number` — `0` nếu reducedMotion hoặc cores ≤ 4 hoặc memoryGb ≤ 4; `400` nếu mobile; ngược lại `1500`. `sceneDpr(mobile: boolean): [number, number]` — mobile `[1, 1]`, desktop `[1, 1.5]`.

**Nội dung (chữ thật, ≤ 80 chữ mỗi màn):** sản phẩm là HTON — học, ôn và thi trắc nghiệm trực tuyến cho học sinh THPT ôn thi tốt nghiệp và sinh viên CNTT; nút chính duy nhất "Vào ôn thi" → `/` (thư viện khóa học, đã công khai); nút phụ "Đăng nhập". Không có "làm đề thử miễn phí không cần đăng nhập" (chưa có ở backend). Số liệu trên trang chỉ lấy từ dữ liệu thật (số khóa, số câu trong `backend/prisma/dataset/index.json` + báo cáo build); chưa có thì không ghi số.

**Cảnh 3D (chỉ ở hero):** phiếu trả lời trắc nghiệm kính mờ (`MeshTransmissionMaterial`, roughness 0.3) nghiêng ~15°, các ô đáp án sáng lần lượt; 3 thẻ câu hỏi kính lệch chiều sâu phía sau; vòng đồng hồ kim loại (metalness 0.9, roughness 0.4) quay rất chậm; hạt bụi sáng một lần vẽ `points`. Màu cảnh lấy từ token HTON (`--primary`, `--ai`) trên nền tối của hero; phần còn lại của trang dùng nền thương hiệu sáng/tối như app. Camera fov 35, nhìn xuống ~10°, chủ thể lệch phải ~60% chiều cao; chữ và nút bên trái.

**Chuyển động:** hero vào trang một lần (tiêu đề trước, rồi phụ đề và nút, stagger 30–80 ms không đều, chỉ một lớp); parallax theo chuột chỉ cho nhóm vật thể 3D, ±6°, theo spring, giá trị chuột ghi vào ref; cuộn từ hero xuống: camera lùi nhẹ, phiếu mờ dần, rồi `ExamPreview` trượt lên từ `translateY(24px)` + opacity (motion `useScroll`/`useTransform`). Hover chỉ trong `(hover: hover) and (pointer: fine)`. Không carousel, không tab tự chuyển.

**Hiệu năng:** đúng một `<Canvas>`, lazy; `dpr` theo `sceneDpr`; số hạt theo `particleCount`; `<PerformanceMonitor>`: tụt FPS thì giảm dpr → giảm hạt → thay `MeshTransmissionMaterial` bằng vật liệu kính đơn giản; `frameloop` chuyển `always`/`never` theo IntersectionObserver của hero và `visibilitychange`. Không setState trong rAF/pointermove/scroll. reduced-motion: bỏ parallax, scroll motion và hạt; giữ fade ngắn. Mỗi section `min-height: 100svh` (không cố định 900 px). Trang landing không được làm tăng bundle của các trang khác (three chỉ nằm trong chunk lazy — kiểm bằng output `vite build`).

- [ ] **Step 1: Test hỏng** `scene-budget.test.ts`: `particleCount({reducedMotion:true, mobile:false}) === 0`; `particleCount({reducedMotion:false, cores:4, mobile:false}) === 0`; `particleCount({reducedMotion:false, memoryGb:4, mobile:false}) === 0`; `particleCount({reducedMotion:false, cores:8, memoryGb:8, mobile:true}) === 400`; `particleCount({reducedMotion:false, cores:8, memoryGb:8, mobile:false}) === 1500`; `sceneDpr(true)` deepEqual `[1,1]`, `sceneDpr(false)` deepEqual `[1,1.5]`.
- [ ] **Step 2:** `node --test src/landing/scene-budget.test.ts` → FAIL. **Step 3:** viết `scene-budget.ts`. **Step 4:** PASS.
- [ ] **Step 5:** Cài dependency (bản tương thích React 19, ghi phiên bản), dựng `LandingPage` + `ExamPreview` (chưa có 3D, poster ở chỗ hero) theo `design-taste-frontend`; route `/gioi-thieu`.
- [ ] **Step 6:** `HeroScene` lazy theo đặc tả cảnh + hiệu năng; chụp `landing-poster.webp` từ cảnh.
- [ ] **Step 7:** Chuyển động hero + scroll bằng `motion` theo `choreograph`/`animate`.
- [ ] **Step 8:** Kiểm: `vite build` cho thấy three nằm trong chunk riêng; `playwright-cli` chụp 1440/1024/768/390; tắt WebGL → thấy poster; reduced-motion → không hạt/parallax; `animation-performance` trên trace cuộn. Build + lint sạch.
- [ ] **Step 9:** Commit `feat(fe): trang giới thiệu có hero 3D và chuyển động theo cuộn`.

### Task 7: Soát cuối

**Skill:** `ui-ux-pro-max` (tương phản AA, focus, bàn phím), `review-animations` (toàn nhánh), `playwright-cli` (ảnh chụp).

- [ ] **Step 1:** Ảnh chụp phòng thi, kết quả, thư viện ở 1440/1024/768/390 px, sáng và tối; lưu vào `docs/img/ui-motion/`.
- [ ] **Step 2:** Kiểm tương phản `--warn-text` (sáng và tối) và các màu trạng thái mới đạt AA (4.5:1 chữ thường).
- [ ] **Step 3:** Toàn bộ kiểm tra dự án: backend `npm test`, `npm run test:e2e`; frontend `npm run build`, `npm run lint`, `node --test src/lib/*.test.ts`.
- [ ] **Step 4:** Commit ảnh + cập nhật `docs/huong-dan.md` dòng phím tắt phòng thi: `docs(fe): ảnh giao diện mới và phím tắt phòng thi`.
