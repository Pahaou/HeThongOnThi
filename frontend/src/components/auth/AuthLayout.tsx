import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { AuthHero } from './AuthHero'
import { SiteLogo } from '../Logo'
import { Moon, Sun } from 'lucide-react'

const THEME_KEY = 'hton-auth-theme'

function initialDark(): boolean {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved) return saved === 'dark'
  } catch {
    // trình duyệt chặn localStorage: theo hệ thống
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function AuthLayout({
  children,
  variant = 'login',
}: {
  children: ReactNode
  variant?: 'login' | 'register'
}) {
  const [dark, setDark] = useState(initialDark)
  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light')
    } catch {
      // bỏ qua: chỉ là tiện ích ghi nhớ
    }
  }, [dark])

  return (
    <div className="auth-layout">
      <AuthHero variant={variant} />
      <section className="auth-panel" data-theme={dark ? 'dark' : 'light'}>
        <button
          type="button"
          className="auth-theme-toggle"
          aria-label={dark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
          aria-pressed={dark}
          onClick={() => setDark((v) => !v)}
        >
          {dark ? <Sun size={20} /> : <Moon size={20} />}
        </button>
        <div className="auth-panel-body">
          <Link to="/" className="auth-brand" aria-label="QuizAce, trang chủ">
            <SiteLogo size={40} />
          </Link>
          {children}
        </div>
      </section>
    </div>
  )
}
