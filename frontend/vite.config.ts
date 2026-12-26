import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
const proxy = {
  '/api': 'http://localhost:3000',
  // WebSocket cho màn giám thị
  '/socket.io': { target: 'http://localhost:3000', ws: true },
}

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'QuizAce – Ôn thi vào 10 & THPT',
        short_name: 'QuizAce',
        lang: 'vi',
        start_url: '/',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#1565c0',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Nhận và mở thông báo đẩy
        importScripts: ['push-sw.js'],
        // Chỉ cache app shell (file build). API và WebSocket luôn đi mạng: dữ liệu thi không được cũ
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        // Cảnh 3D cá heo (~1 MB): tải khi mở mới có
        globIgnores: ['**/DolphinCanvas-*.js', 'push-sw.js'],
        navigateFallbackDenylist: [/^\/api\//, /^\/socket\.io\//],
        // Font có nhiều subset: chỉ cache file trình duyệt thực sự tải
        runtimeCaching: [{ urlPattern: /\.woff2$/, handler: 'CacheFirst', options: { cacheName: 'fonts' } }],
      },
    }),
  ],
  // Nút Google trên http://localhost cần header này (Google Identity Services)
  server: { proxy, headers: { 'Referrer-Policy': 'no-referrer-when-downgrade' } },
  // `npm run preview` (bản build) gọi cùng backend như khi dev
  preview: { proxy },
})
