import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Font tự host (thay Google Fonts) để PWA/app không phụ thuộc CDN bên ngoài
import '@fontsource/baloo-2/800.css'
import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/500.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource/be-vietnam-pro/700.css'
import '@fontsource/nunito/700.css'
import '@fontsource/nunito/800.css'
import '@fontsource/nunito/900.css'
import './index.css'
import 'katex/dist/katex.min.css'
// Giao diện Vương quốc Cá Heo: nạp sau cùng để phủ lên các lớp cũ trong index.css
import './theme.css'
import './streak.css'
import './app.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
