# Kế hoạch: sửa theo góp ý (vai trò, tài khoản, tìm kiếm, trang chủ)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mỗi vai trò chỉ thấy và làm đúng việc của mình, admin khóa/mở được tài khoản, tìm kiếm ra kết quả dù gõ dấu kiểu nào, khách vào web thấy trang giới thiệu.

**Architecture:** Quyền kiểm ở backend (`@Roles` và kiểm sở hữu), giao diện chỉ ẩn theo. `canManageCourse` đổi nghĩa thành "chủ khóa học"; quyền xem của admin tách sang `canViewCourse`. Trạng thái tài khoản là một cột enum trên `users`, kiểm khi đăng nhập và khi làm mới token.

**Tech Stack:** NestJS, Prisma 7, PostgreSQL; React 19, Vite, CSS thuần. Không thêm thư viện.

**Spec:** `d:\Duan\DACN\DACN.docx` (ngoài repo), tóm tắt ở mục "Yêu cầu" bên dưới. Ba điểm mơ hồ người dùng đã chốt ngày 08/12/2026.

## Yêu cầu

| # | Góp ý trong file | Hiện trạng đã kiểm trong code | Task |
|---|---|---|---|
| R1 | Giảng viên chỉ sửa khóa học, lộ trình mình tạo | **Backend đã đúng** (`manage.service.ts:55`, `paths.service.ts:142` lọc theo chủ). Ảnh chụp thấy đủ 11 khóa vì dữ liệu mẫu gán hết cho một giảng viên | 5 |
| R2 | Giảng viên học và thi thử được khóa của người khác | Đã được: ghi danh rồi ôn tập | 3 (test) |
| R3 | Giảng viên không được thi chính thức | Chưa chặn: thêm email giảng viên làm thí sinh vẫn được | 3 |
| R4 | Học viên chỉ học, thi thử, thi chính thức; không soạn, không sửa | Đã đúng, có e2e `security.e2e-spec.ts` | – |
| R5 | Admin chỉ có quản lý người dùng, khóa học, lộ trình | Sai: admin thấy cả "Khóa học của tôi", "Kỳ thi", "Soạn khóa học" và sửa được mọi thứ | 3 |
| R6 | Chỉ một admin; bỏ chuyển đổi vai trò | Sai: có ô chọn vai trò và `PATCH /users/:id/role` | 2 |
| R7 | Ngưng và mở lại tài khoản bằng nút gạt | Chưa có | 2 |
| R8 | Tìm "Hoá" không ra "Hóa học" | Lỗi thật: "Hoá" (dấu ở a) và "Hóa" (dấu ở o) là hai chuỗi khác nhau, database so từng ký tự. Ngân hàng câu hỏi cũng bị | 1 |
| R9 | Khách vào web phải thấy trang chủ, không phải danh sách khóa | `/` là danh sách khóa; trang giới thiệu nằm ở `/gioi-thieu` | 4 |
| R10 | Đăng ký chọn giảng viên hoặc học viên, rồi chuyển sang phía admin | Chưa có, mọi người đăng ký đều là học viên | 2 |

**Đã chốt với người dùng:**
- Giảng viên mới phải chờ admin duyệt; học viên dùng được ngay.
- Admin xem, ẩn/hiện, xóa khóa học và lộ trình. Không tạo, không sửa bài, câu hỏi, đề, kỳ thi.
- Không có nút xóa tài khoản, chỉ ngưng và mở lại.

**Trả lời câu hỏi trong file:** tài khoản bị ngưng mà đăng nhập lại (kể cả sau 3 năm) thì nhập đúng mật khẩu sẽ thấy "Tài khoản đã bị ngưng hoạt động. Hãy liên hệ quản trị viên để mở lại." Dữ liệu học và điểm còn nguyên; admin gạt nút mở là dùng tiếp. Hệ thống không tự khóa theo thời gian: admin lọc "Không hoạt động trên 1/2/3 năm" rồi tự quyết định.

## Global Constraints

- Không phá: đóng băng đề, offline/IndexedDB, giám thị realtime, hàng đợi chấm.
- Không commit `.env`, dữ liệu tải về, `.xlsx`. Không đọc hay in giá trị trong `.env`.
- Mỗi task một nhánh, tách từ nhánh của task trước; commit và PR theo `docs/quy-uoc.md`. Không tự merge.
- Sau mỗi task: backend `npm run lint`, `npx tsc --noEmit -p tsconfig.json`, `npm test`, `npm run test:e2e`; frontend `npm run lint`, `npm run build`, `node --test src/lib/*.test.ts src/landing/*.test.ts`. Đẩy lên rồi **xem CI trên GitHub xanh** mới sang task sau.
- Giao diện dùng token sẵn có trong `frontend/src/index.css`, chữ đạt WCAG AA cả sáng và tối, dùng được ở bề ngang 390 px.
- Thông báo lỗi bằng tiếng Việt.

## Review Focus

1. Admin ngưng học viên đang thi chính thức: phải bị từ chối, bài thi không đứt giữa chừng (Task 2).
2. Người bị ngưng vẫn còn cookie phiên cũ: lần làm mới token kế tiếp nhận 401 (Task 2).
3. Đăng nhập tài khoản bị ngưng bằng mật khẩu sai: vẫn là 401 chung, không lộ tài khoản tồn tại (Task 2).
4. Xóa khóa học đã có bài thi chính thức: phải bị từ chối, vì database đang xóa dây chuyền cả điểm thi (Task 3).
5. Tìm không dấu, dấu tổ hợp (NFD) và chữ "đ": "hoa", "Hoá", "dia ly" đều ra đúng khóa (Task 1).

---

### Task 1: Tìm kiếm không phụ thuộc cách gõ dấu (R8)

**Nhánh:** `fix/tim-kiem-dau`

**Files:**
- Modify: `backend/src/courses/slug.ts`, `backend/src/courses/catalog.service.ts:15-23`, `backend/src/questions/questions.service.ts:120-135`
- Test: `backend/src/courses/slug.spec.ts`, `backend/test/courses.e2e-spec.ts`, `backend/test/questions.e2e-spec.ts`

**Interfaces:**
- Produces: `foldVietnamese(text: string): string` trong `slug.ts` (bỏ dấu, đ→d, chữ thường). `slugify` gọi lại hàm này.

- [ ] **Step 1: Viết unit test, chạy thấy fail**

```ts
it('foldVietnamese: hai cách đặt dấu và dấu tổ hợp cho cùng kết quả', () => {
  expect(foldVietnamese('Hoá')).toBe('hoa');
  expect(foldVietnamese('Hóa')).toBe('hoa');
  expect(foldVietnamese('Hóa'.normalize('NFD'))).toBe('hoa');
  expect(foldVietnamese('Địa lý')).toBe('dia ly');
});
```

Run: `npx jest slug` → FAIL vì chưa có hàm.

- [ ] **Step 2: Viết `foldVietnamese`** bằng cách tách ba bước đầu của `slugify`. Chạy lại → PASS.
- [ ] **Step 3: Viết e2e, chạy thấy fail.** Khóa công bố tên `Hóa học <mã ngẫu nhiên>`: `GET /api/courses?q=` với `Hoá học <mã>`, `hoa hoc <mã>`, `HÓA HỌC <mã>` đều trả `total: 1`; `q=<mã khác>` trả 0. Câu hỏi nội dung `Phản ứng hóa hợp <mã>` tìm bằng `hoá hợp <mã>` trả 1.
- [ ] **Step 4: Sửa hai service.** Khi có `q`: đọc `id` và cột chữ của các dòng khớp những điều kiện còn lại, lọc bằng `foldVietnamese(...).includes(foldVietnamese(q))`, rồi đặt `where.id = { in: ids }`. Phân trang giữ nguyên. Ghi một dòng `shortcut:` nêu giới hạn: lọc trong bộ nhớ, đủ cho vài nghìn dòng (khóa lớn nhất hiện có 2.438 câu), lớn hơn thì dùng extension `unaccent`.
- [ ] **Step 5: Chạy đủ kiểm tra, commit** `fix(course): tìm kiếm không phụ thuộc cách gõ dấu`.

---

### Task 2: Trạng thái tài khoản, đăng ký theo vai trò, trang Người dùng (R6, R7, R10)

**Nhánh:** `feat/trang-thai-tai-khoan`

**Files:**
- Modify: `backend/prisma/schema.prisma` (model `User`), `backend/src/auth/{auth.service,auth.controller}.ts`, `backend/src/auth/dto/register.dto.ts`, `backend/src/users/{users.service,users.controller}.ts`
- Create: migration `account_status`, `backend/src/users/dto/update-status.dto.ts`, `frontend/src/lib/user-activity.ts`, `frontend/src/lib/user-activity.test.ts`
- Delete: `backend/src/users/dto/update-role.dto.ts`
- Modify: `frontend/src/lib/api.ts`, `frontend/src/auth/{AuthProvider.tsx,auth-context.ts}`, `frontend/src/pages/{RegisterPage,AdminUsersPage}.tsx`, `frontend/src/index.css`
- Test: `backend/test/auth.e2e-spec.ts`, `backend/test/security.e2e-spec.ts:139`

**Interfaces:**
- Produces:
  - `enum UserStatus { PENDING ACTIVE DISABLED }`; `User.status @default(ACTIVE)`, `User.lastActiveAt DateTime?` (`last_active_at`, Timestamptz).
  - `POST /api/auth/register` nhận thêm `role?: 'STUDENT' | 'INSTRUCTOR'`, mặc định `STUDENT`. Học viên: như cũ. Giảng viên: 201 `{ pending: true }`, không cookie, không token.
  - `PATCH /api/users/:id/status` body `{ active: boolean }` → user đã cập nhật (`true` → `ACTIVE`, `false` → `DISABLED`).
  - Lỗi đăng nhập 403 kèm `code`: `ACCOUNT_PENDING` "Tài khoản giảng viên đang chờ quản trị viên duyệt." hoặc `ACCOUNT_DISABLED` "Tài khoản đã bị ngưng hoạt động. Hãy liên hệ quản trị viên để mở lại."
  - Frontend: `register(email, password, fullName, role): Promise<{ pending: boolean }>`; `inactiveYears(user: User, now: Date): number` (số năm trọn kể từ `lastActiveAt ?? createdAt`).

- [ ] **Step 1: Viết e2e, chạy thấy fail.** Thay test "đổi vai trò" bằng:
  - Đăng ký `role: 'INSTRUCTOR'` → `{ pending: true }`, không có `set-cookie`; đăng nhập → 403 `ACCOUNT_PENDING`; admin gửi `{ active: true }` → đăng nhập 200, `user.role` là `INSTRUCTOR`.
  - Đăng ký `role: 'ADMIN'` → 400 (giữ test cũ).
  - `PATCH /api/users/:id/role` → 404.
  - Admin ngưng học viên → cookie cũ `POST /auth/refresh` 401; đăng nhập đúng mật khẩu 403 `ACCOUNT_DISABLED`; sai mật khẩu 401 "Email hoặc mật khẩu không đúng"; mở lại → đăng nhập 200.
  - Học viên có `ExamAttempt` `IN_PROGRESS`, `deadlineAt` ở tương lai → ngưng trả 409 và trạng thái vẫn `ACTIVE`.
  - Đổi trạng thái tài khoản `ADMIN` (kể cả chính mình) → 400. Không phải admin → 403.
  - Sau đăng nhập, `lastActiveAt` khác null.
- [ ] **Step 2: Migration.** Thêm enum và hai cột. Trong cùng file SQL, điền `last_active_at` bằng `max(refresh_tokens.created_at)` của từng người; không có phiên nào thì để null. Tài khoản cũ đều `ACTIVE`.
- [ ] **Step 3: Backend.**
  - `login`: kiểm mật khẩu trước, trạng thái sau. `refresh`: người không `ACTIVE` → 401.
  - `issueTokens` cập nhật `lastActiveAt` (chạy khi đăng nhập và mỗi lần làm mới phiên).
  - `UsersService.setStatus(userId: string, active: boolean)`: đổi trạng thái và thu hồi mọi refresh token trong một transaction.
  - Access token đã phát còn dùng được tối đa 15 phút (`JWT_ACCESS_TTL`); ghi một dòng `shortcut:` ở `setStatus`. Tải lại trang là bị đăng xuất ngay.
- [ ] **Step 4: Chạy e2e → PASS.** Đổi dòng `/role` trong `security.e2e-spec.ts` thành `/status`.
- [ ] **Step 5: Test `inactiveYears`, chạy fail, viết hàm, chạy pass.** Ca kiểm: 364 ngày → 0; đúng 1 năm → 1; 3 năm 2 tháng → 3; `lastActiveAt` null thì tính từ `createdAt`.
- [ ] **Step 6: Trang đăng ký.** Nhóm radio (`fieldset`/`legend` "Bạn là") với "Học viên" (chọn sẵn) và "Giảng viên". Chọn giảng viên thì hiện dòng "Tài khoản giảng viên cần quản trị viên duyệt trước khi dùng." Nhận `pending` thì thay form bằng "Đã gửi đăng ký. Quản trị viên duyệt xong, bạn đăng nhập bằng email này." kèm link đăng nhập.
- [ ] **Step 7: Trang Người dùng.** Vai trò là chữ. Cột: Họ tên, Email, Vai trò, Hoạt động cuối, Trạng thái. Nút gạt là `<button role="switch" aria-checked aria-label="Tài khoản <email> hoạt động">`, dòng admin không có nút. Người chờ duyệt có nhãn "Chờ duyệt" và xếp lên đầu. Ô lọc: Tất cả, Chờ duyệt, Đang hoạt động, Đã ngưng, Không hoạt động trên 1 năm / 2 năm / 3 năm. Ngưng thì hỏi `confirm`; mở thì không. Lỗi 409 hiện ở dòng lỗi của trang.
- [ ] **Step 8: Chụp ảnh** đăng ký và `/admin/users` ở 1440 và 390, sáng và tối. Chạy đủ kiểm tra, commit `feat(auth): duyệt giảng viên, ngưng và mở lại tài khoản`.

---

### Task 3: Quyền theo vai trò (R2, R3, R5)

**Nhánh:** `feat/quyen-theo-vai-tro`

**Files:**
- Modify (quyền): `backend/src/courses/{course-access,catalog.service,enrollment.service,enrollment.controller,manage.controller,manage.service}.ts`, `backend/src/paths/{paths.controller,paths.service}.ts`
- Modify (bỏ admin): `backend/src/ai/{ai.controller,exam-summary.service}.ts`, `backend/src/questions/questions.controller.ts`, `backend/src/practice/practice.controller.ts:111`, `backend/src/exams/{exams.controller,exam-manage.service,proctor.gateway}.ts`
- Modify (giao diện): `frontend/src/App.tsx`, `frontend/src/lib/{courses,exams}.ts`, `frontend/src/pages/CourseDetailPage.tsx`, `frontend/src/pages/manage/{ManageCoursesPage,ManagePathsPage,ExamDetailPage}.tsx`
- Create: `backend/test/roles.e2e-spec.ts`
- Test: `backend/test/paths.e2e-spec.ts:161`, `backend/test/exams.e2e-spec.ts:250-268`

**Interfaces:**
- Produces:
  - `canManageCourse(course, user)`: chỉ chủ khóa học. `canViewCourse(course, user)`: chủ khóa học hoặc admin.
  - `GET /courses/:slug` trả thêm `canView: boolean`; `canManage` là chủ khóa học.
  - `POST /manage/exams/:id/candidates` trả thêm `notStudent: string[]`.

- [ ] **Step 1: Viết `roles.e2e-spec.ts`, chạy thấy fail.**
  - Admin: `GET /manage/courses` và `/manage/paths` thấy của mọi giảng viên; `PATCH { published: false }` 200; `PATCH { title }` 403; `DELETE` 204; mở được chi tiết khóa nháp và bài học.
  - Admin nhận 403 ở: tạo khóa, tạo lộ trình, thêm chương, sửa bài, `PUT /manage/paths/:id/courses`, câu hỏi, đề ôn, kỳ thi, AI sinh câu, ghi danh.
  - Giảng viên B với khóa và lộ trình của A: sửa 403; ghi danh 201; bắt đầu ôn tập được.
  - Thêm email giảng viên làm thí sinh → nằm trong `notStudent`, không được thêm. Giảng viên đã là thí sinh từ dữ liệu cũ gọi `POST /exams/:id/start` → 403.
  - Xóa khóa học có `ExamAttempt` → 409 "Khóa học đã có bài thi chính thức, không thể xóa. Hãy ẩn khóa học." với cả chủ khóa và admin; điểm thi còn nguyên.
- [ ] **Step 2: Backend.**
  - Thay `canManageCourse` bằng `canViewCourse` ở đúng các chỗ xem: `catalog.service.ts:82` (điều kiện 404), `enrollment.service.ts:60`, `paths.service.ts:85`. Các chỗ khác giữ `canManageCourse`.
  - Controller quản lý dùng `@Roles(Role.INSTRUCTOR)`; riêng danh sách, `PATCH`, `DELETE` của khóa học và lộ trình ghi đè `@Roles(Role.INSTRUCTOR, Role.ADMIN)`.
  - `updateCourse` và `update` (lộ trình): admin gửi trường khác `published` → 403 "Quản trị viên chỉ được ẩn, hiện hoặc xóa".
  - `ExamsController` gắn `@Roles(Role.STUDENT)`; `enroll` gắn `@Roles(Role.STUDENT, Role.INSTRUCTOR)`.
  - Bỏ nhánh `Role.ADMIN` ở `exam-manage.service.ts:392`, `exam-summary.service.ts:65`, `proctor.gateway.ts:45` và `:74`.
- [ ] **Step 3: Chạy e2e → PASS.** Đổi test "admin thì được" trong `paths.e2e-spec.ts` thành admin sửa tên 403, ẩn 200. Chạy riêng `exams`, `integrity`, `proctor` để chắc luồng thi không đổi.
- [ ] **Step 4: Menu và route.**

| Vai trò | Menu |
|---|---|
| Học viên | Khóa học, Lộ trình, Khóa học của tôi, Kỳ thi |
| Giảng viên | Khóa học, Lộ trình, Khóa học của tôi, Soạn khóa học |
| Admin | Người dùng, Quản lý khóa học (`/manage`), Quản lý lộ trình (`/manage/paths`) |

  `RequireAuth roles`: `/exams*` chỉ `STUDENT`; `/my-courses` `STUDENT` và `INSTRUCTOR`; `/manage` và `/manage/paths` `INSTRUCTOR` và `ADMIN`; mọi trang `/manage/...` còn lại chỉ `INSTRUCTOR`.

- [ ] **Step 5: Các trang.**
  - Hai trang danh sách quản lý, khi là admin: không có form tạo; tên trỏ tới trang xem (`/courses/:slug`, `/paths/:slug`); thêm cột thao tác "Ẩn"/"Công bố" và "Xóa" (hỏi `confirm`).
  - `CourseDetailPage`: admin thấy "Xem nội dung" thay cho ghi danh và không thấy "Ôn tập và thi thử"; nhãn nháp đổi thành "Bản nháp, học viên chưa thấy".
  - `ExamDetailPage`: hiện "Không phải học viên: ..." từ `notStudent`.
- [ ] **Step 6: Chụp ảnh** menu ba vai trò và hai trang quản lý của admin ở 1440 và 390. Chạy đủ kiểm tra, commit `feat(auth): tách quyền admin, giảng viên và học viên`.

---

### Task 4: Trang chủ cho khách (R9)

**Nhánh:** `feat/trang-chu`

**Files:**
- Modify: `frontend/src/App.tsx`, `frontend/src/pages/{LandingPage,MyCoursesPage}.tsx`, `frontend/src/index.css:2236` (chú thích)

**Interfaces:**
- Consumes: menu theo vai trò của Task 3.
- Produces: `/` là trang chủ; `/courses` là danh sách khóa học; `/gioi-thieu` chuyển hướng về `/`.

- [ ] **Step 1: Route `/`.** Component `HomePage` trong `App.tsx`: đang khôi phục phiên → "Đang tải..."; khách → `LandingPage`; admin → `/admin/users`; còn lại → `/courses`. Danh sách khóa vẫn công khai ở `/courses`, khách mở từ menu.
- [ ] **Step 2: Sửa link.** Menu "Khóa học" → `/courses` (có `end`); bỏ mục "Giới thiệu"; khách có thêm "Đăng ký". `LandingPage`: nút chính "Đăng ký miễn phí" → `/register`, nút phụ "Đăng nhập", nút cuối trang → `/courses`. `MyCoursesPage` → `/courses`. `Main` dùng `fullBleed` khi ở `/`.
- [ ] **Step 3: Kiểm trên trình duyệt** bằng bốn phiên (khách, học viên, giảng viên, admin): mở `/`, bấm logo, đăng nhập, đăng xuất, mở `/courses?q=Hoá`, mở `/gioi-thieu`. Không có lỗi console, không nhảy bố cục khi trang chủ hiện ra.
- [ ] **Step 4: Chạy đủ kiểm tra, commit** `feat(fe): khách vào web thấy trang giới thiệu`.

---

### Task 5: Dữ liệu mẫu hai giảng viên và tài liệu (R1)

**Nhánh:** `docs/vai-tro`

**Files:**
- Modify: `backend/prisma/seed-dataset.ts`, `README.md`, `docs/{dac-ta,huong-dan,demo,bao-mat,erd,trien-khai}.md`, `docs/bao-cao/00-dan-y.md`, `tasks/todo.md`
- Create: `docs/decisions/ADR-008-vai-tro-va-trang-thai-tai-khoan.md`

- [ ] **Step 1: Seed.** Thêm `gv2@hton.local` / `Giangvien@123`, tên "Giảng viên CNTT", làm chủ `nhap-mon-khoa-hoc-may-tinh` và `he-thong-may-tinh-mang-bao-mat`. `seedCourse` ghi cả `instructorId` khi cập nhật, để database đã seed trước đây cũng được chia lại.
- [ ] **Step 2: Kiểm seed** trên database thử `hton_seedtest`, chạy hai lần: lần hai không lỗi, không nhân đôi. Đăng nhập `gv` thấy 7 khóa THPT (và khóa demo nếu có), `gv2` thấy đúng 2 khóa.
- [ ] **Step 3: Tài liệu.** Bảng quyền ba vai trò vào `dac-ta.md`; mục Quản trị của `huong-dan.md` viết lại (duyệt giảng viên, ngưng/mở, lọc lâu không hoạt động); tài khoản `gv2` vào README và `demo.md`; enum và hai cột mới vào `erd.md`. ADR-008 ghi lý do: chờ duyệt giảng viên, admin không sửa nội dung, không xóa tài khoản, giới hạn 15 phút của access token.
- [ ] **Step 4: Chụp lại** các ảnh trong `docs/img/` bị lệch so với giao diện mới (danh mục, menu, trang Người dùng).
- [ ] **Step 5: Chạy đủ kiểm tra, commit** `docs: vai trò, trạng thái tài khoản và dữ liệu mẫu hai giảng viên`.

## Ngoài phạm vi

- Link "Quên mật khẩu?" ở trang đăng nhập trỏ tới `/forgot-password`, trang này chưa tồn tại. Nút Google đang khóa. Cả hai cần dịch vụ ngoài (gửi email, OAuth) nên chờ người dùng quyết định.
- Admin ẩn khóa học thì giảng viên vẫn công bố lại được. Cần chặn hẳn thì ngưng tài khoản giảng viên đó.
- Khóa học của giảng viên bị ngưng vẫn hiển thị cho học viên đang học.
- Không gửi email báo đã duyệt; giảng viên tự đăng nhập lại để biết.
