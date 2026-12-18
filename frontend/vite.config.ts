import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
const proxy = {
  '/api': 'http://localhost:3000',
  // WebSocket cho màn giám thị
  '/socket.io': { target: 'http://localhost:3000', ws: true },
}

export default defineConfig({
  plugins: [react()],
  // Nút Google trên http://localhost cần header này (Google Identity Services)
  server: { proxy, headers: { 'Referrer-Policy': 'no-referrer-when-downgrade' } },
  // `npm run preview` (bản build) gọi cùng backend như khi dev
  preview: { proxy },
})
