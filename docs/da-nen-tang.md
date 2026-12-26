# Chạy đa nền tảng: PWA và app Android/iOS (Capacitor)

Học viên dùng điện thoại, kể cả khi thi chính thức. Giảng viên và admin dùng web.
Một mã nguồn frontend phục vụ cả ba: web, PWA cài từ trình duyệt và app Capacitor.

## Kiến trúc: app là WebView trỏ vào web đang chạy

`frontend/capacitor.config.ts` đặt `server.url` = `CAP_SERVER_URL`. App mở thẳng trang web thật, không đóng gói bản build.
`webDir: 'cap-www'` chỉ chứa trang "Không kết nối được máy chủ" (`errorPath`).

Vì sao chọn `server.url`:

- **Cùng origin với web**: cookie refresh (`sameSite: strict`, `path: /api/auth`), `/api` và `/socket.io` chạy y như web. Không cần CORS hay đổi cookie.
- **Sửa web là app cập nhật ngay**: không phải build lại APK cho mỗi thay đổi giao diện hay đề thi.
- **Thi luôn cần mạng**: đồng bộ đáp án, đồng hồ server và giám thị đều qua mạng, nên đóng gói tĩnh không giúp được gì cho việc thi.

Đổi lại: app không chạy được khi mất mạng ngay từ lúc mở, và cửa hàng ứng dụng có thể coi đây là "web bọc vỏ" (xem phần cuối).

Mọi hành vi riêng của app nằm sau `Capacitor.isNativePlatform()`. Bản web không đổi hành vi.

## Biến môi trường

| Biến | Dùng ở | Ý nghĩa |
|---|---|---|
| `VITE_API_URL` | build frontend | Gốc backend nếu khác origin. Mặc định rỗng = cùng origin. Gom trong `API_BASE` (`src/lib/api.ts`), dùng cho fetch, socket giám thị và ảnh logo/banner. |
| `CAP_SERVER_URL` | `cap sync` | Địa chỉ web mà app mở. Bắt buộc. |
| `CAP_RELEASE=1` | `cap sync` | Tắt HTTP thường (cleartext) cho bản phát hành. Không đặt thì cho phép cleartext (debug). |

Nếu đặt `VITE_API_URL` khác origin: backend phải thêm origin đó vào `CORS_ORIGIN`, và cookie refresh `sameSite: strict` sẽ không gửi kèm khi khác site. Cách được khuyên dùng vẫn là cùng origin (reverse proxy `/api` như `Caddyfile`).

## PWA

```bash
cd frontend
npm run build
npx vite preview          # http://localhost:4173, proxy /api sang backend :3000
```

- Manifest, icon 192/512/maskable và service worker sinh bằng `vite-plugin-pwa` (`vite.config.ts`).
- Service worker chỉ cache app shell (JS/CSS/HTML/ảnh của bản build). **Không cache `/api` và `/socket.io`**: dữ liệu thi luôn lấy từ mạng. Font được cache khi trình duyệt tải lần đầu. Cảnh 3D ở trang chủ không nằm trong cache cài sẵn.
- Font tự host bằng `@fontsource/*` (không còn gọi Google Fonts).
- `viewport-fit=cover` + `env(safe-area-inset-*)` cho thanh trên, thanh thi, chân trang và nút trợ lý AI. Trên web thường các giá trị này bằng 0.
- PWA cần HTTPS (hoặc `localhost`). Trên Android: Chrome → menu → "Cài đặt ứng dụng".

## App Android

Yêu cầu: JDK 21 trở lên (đã build bằng JBR đi kèm Android Studio, JDK 25), Android SDK có platform 37.

```bash
cd frontend
CAP_SERVER_URL=https://ten-mien-cua-ban npm run cap:sync
cd android && gradlew assembleDebug        # ra app/build/outputs/apk/debug/app-debug.apk
```

`npm run cap:android` = sync rồi mở Android Studio.

Nếu `gradlew` báo thiếu SDK: tạo `android/local.properties` với `sdk.dir=...` (file này không commit).
Nếu Java mặc định quá mới: chạy với `JAVA_HOME` trỏ vào thư mục `jbr` của Android Studio.

### Thử trên máy ảo khi dev

Android 17 chặn WebView truy cập mạng nội bộ (`ERR_LOCAL_NETWORK_PERMISSION_MISSING` khi dùng `10.0.2.2` hay IP LAN). Dùng cổng chuyển tiếp để app thấy `localhost`:

```bash
npx vite preview --host 127.0.0.1 --port 4173
adb reverse tcp:4173 tcp:4173
CAP_SERVER_URL=http://localhost:4173 npm run cap:sync   # rồi build và cài APK
```

Bản phát hành trỏ vào tên miền thật (HTTPS) nên không gặp giới hạn này. Đây chỉ là chuyện của môi trường dev.

### Thanh toán VNPay

`allowNavigation` gồm tên miền web và `sandbox.vnpayment.vn`, nên trang thanh toán và trang trả về mở ngay trong app. Khi dùng VNPay thật, thêm tên miền cổng thanh toán thật vào `allowNavigation`.

## Đăng nhập Google: ẩn trong app

Google chặn đăng nhập OAuth trong WebView (`disallowed_useragent`). Khi `isNativePlatform()`, nút Google bị ẩn (`SocialSignIn.tsx`). Học viên đăng nhập bằng email và mật khẩu. Tài khoản chỉ có Google (`googleOnly`) chưa có mật khẩu: phải nhờ quản trị viên đặt lại mật khẩu thì mới đăng nhập được trong app.

## Giám thị khi thi trên điện thoại

Các loại sự kiện có sẵn (`AttemptEventType`): `TAB_HIDDEN`, `WINDOW_BLUR`, `FULLSCREEN_EXIT`, `COPY`, `PASTE`, `CONTEXT_MENU`, `SESSION_TAKEOVER` tính vi phạm; `FULLSCREEN_ENTER`, `RECONNECT` chỉ để tham khảo. App không cần thêm loại mới.

Trong app (`src/lib/exam-guard.ts`):

- Không gọi `requestFullscreen` và không hiện lời nhắc toàn màn hình.
- Theo dõi `appStateChange` của `@capacitor/app` thay cho `visibilitychange`/`blur`:
  - Ở nền **trên 5 giây** → `TAB_HIDDEN` (vi phạm), kèm chi tiết "Ứng dụng ở nền N giây".
  - Ngắn hơn (ví dụ từ chối cuộc gọi đến) → `RECONNECT`: không tính vi phạm, giám thị vẫn thấy trong nhật ký.
  - Thời điểm xuống nền được lưu vào localStorage. Nếu app bị tắt hẳn lúc đang ở nền thì lần mở lại vẫn ghi được sự kiện.
- Trong lúc làm bài: bật `privacy-screen` (chặn chụp màn hình, che ảnh xem trước ở màn hình đa nhiệm) và `keep-awake`. Tắt khi nộp bài hoặc rời trang thi. Plugin privacy-screen bị tắt lúc mở app (`plugins.PrivacyScreen.enable: false`) để chỉ bật khi thi.
- Hàng đợi sự kiện offline, chặn copy/paste và đồng bộ đáp án giữ nguyên như web.

## iOS: cần máy Mac

Thư mục `frontend/ios/` mới chỉ được sinh ra trên Windows, chưa build. Bước `cap add ios` tạo đủ project nhưng không tạo được symlink Swift Package (`EPERM`: Windows cần Developer Mode). Trên Mac:

```bash
cd frontend
CAP_SERVER_URL=https://ten-mien-cua-ban npx cap sync ios
npx cap open ios          # build và ký bằng Xcode
```

## Việc phải làm trước khi lên cửa hàng ứng dụng

1. **Đăng nhập Google native**: dùng plugin đăng nhập Google native (Credential Manager trên Android, Google Sign-In SDK trên iOS), gửi ID token về `POST /api/auth/google` có sẵn. Backend phải chấp nhận thêm client ID của Android/iOS.
   Lưu ý: App Store yêu cầu có thêm "Sign in with Apple" nếu app cho đăng nhập bằng mạng xã hội.
2. **Khóa học trả phí**: Google Play và App Store bắt buộc dùng thanh toán trong ứng dụng (IAP) cho nội dung số. VNPay trong app sẽ bị từ chối. Có hai hướng: tích hợp IAP (Play Billing / StoreKit) và đối soát phía server, hoặc ẩn chức năng mua trong app (`isNativePlatform()`) và chỉ bán trên web (cần đọc kỹ chính sách hiện hành của từng cửa hàng).
3. **Đóng gói tĩnh nếu cần chạy offline hoàn toàn**: bỏ `server.url`, đặt `webDir: 'dist'`, build với `VITE_API_URL=https://api...`. Kèm theo: CORS ở backend, đổi cookie refresh (`sameSite`, `path`) hoặc chuyển sang lưu token an toàn trên máy, và thêm origin `https://localhost` / `capacitor://localhost` vào `CORS_ORIGIN`.
4. **Chống bị từ chối vì "web bọc vỏ"** (App Store 4.2): app hiện có chức năng native là giám thị (privacy-screen, theo dõi nền, keep-awake). Nên bổ sung thêm thông báo đẩy hoặc ôn tập offline nếu bị yêu cầu.
5. Bản phát hành: `CAP_RELEASE=1 npx cap sync`, ký APK/AAB bằng keystore riêng, đặt icon và splash native, khai báo chính sách quyền riêng tư.

## Chưa kiểm tra được

- iOS (cần máy Mac và Xcode).
- Thiết bị Android thật. Mới thử trên máy ảo Android 17: tải trang qua `server.url`, ẩn nút Google, chặn chụp màn hình, xuống nền 1 giây và 8 giây.
- Cài PWA trên điện thoại Android thật (đã kiểm tra trên Chromium desktop: không có lỗi installability).
- Thanh toán trong app (IAP) và luồng VNPay trong WebView.
- Cuộc gọi đến thật trong lúc thi (mới giả lập bằng nút Home).
