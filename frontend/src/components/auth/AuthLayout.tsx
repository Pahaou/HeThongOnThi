import { useEffect, useState, type ReactNode } from 'react'
import { AuthHero } from './AuthHero'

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
          {dark ? (
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <circle cx="12" cy="12" r="4.5" fill="currentColor" />
              <g stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
              </g>
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" fill="currentColor" />
            </svg>
          )}
        </button>
        <div className="auth-panel-body">{children}</div>
      </section>
    </div>
  )
}
