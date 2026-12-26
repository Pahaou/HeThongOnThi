import type { CapacitorConfig } from '@capacitor/cli'

// App là WebView trỏ vào web đang chạy (server.url), không đóng gói bản build: sửa web là app cập nhật ngay.
// Ví dụ: CAP_SERVER_URL=http://192.168.1.10:5173 npm run cap:sync
const url = process.env.CAP_SERVER_URL
if (!url) throw new Error('Thiếu CAP_SERVER_URL (vd. https://quizace.example.com)')
// Bản phát hành: CAP_RELEASE=1 khi sync để tắt HTTP thường (cleartext)
const debug = process.env.CAP_RELEASE !== '1'

const config: CapacitorConfig = {
  appId: 'vn.hton.quizace',
  appName: 'QuizAce',
  // Chỉ là trang báo lỗi kết nối; nội dung thật luôn lấy từ server.url
  webDir: 'cap-www',
  server: {
    url,
    cleartext: debug,
    allowNavigation: [new URL(url).hostname, 'sandbox.vnpayment.vn'],
    errorPath: 'index.html',
  },
  plugins: {
    // Mặc định plugin bật ngay khi mở app: chỉ bật trong lúc thi (exam-guard.ts)
    PrivacyScreen: { enable: false },
  },
}

export default config
