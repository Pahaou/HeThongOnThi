import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/auth-context'
import { ApiError } from '../../lib/api'
import { Eye, EyeOff, Lock, Mail } from 'lucide-react'

export function LoginForm({ onSuccess }: { onSuccess: () => void }) {
  const { login } = useAuth()
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)

  // Kiểm tra định dạng do trình duyệt làm (type=email, required); Enter tự submit form
  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setError(null)
    setSubmitting(true)
    try {
      await login(String(form.get('email')), String(form.get('password')), form.get('remember') === 'on')
      onSuccess()
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 401 ? 'Email hoặc mật khẩu không đúng' : (err as Error).message,
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="login-form" onSubmit={onSubmit}>
      <div className="login-head">
        <h1>Đăng nhập</h1>
        <p>Chào mừng trở lại! 👋</p>
      </div>

      <label className="login-field">
        <span>
          Email <span className="req">*</span>
        </span>
        <span className="login-input">
          <Mail size={18} aria-hidden="true" />
          <input name="email" type="email" autoComplete="email" placeholder="ban@vidu.com" required />
        </span>
      </label>

      <label className="login-field">
        <span>
          Mật khẩu <span className="req">*</span>
        </span>
        <span className="login-password login-input">
          <Lock size={18} aria-hidden="true" />
          <input
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            required
          />
          <button
            type="button"
            className="login-eye"
            aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            aria-pressed={showPassword}
            onClick={() => setShowPassword((v) => !v)}
          >
            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </span>
      </label>

      <label className="login-remember">
        <input type="checkbox" name="remember" defaultChecked />
        Ghi nhớ đăng nhập
      </label>

      {error && (
        <p className="login-error" role="alert">
          {error}
        </p>
      )}

      <button type="submit" className="login-submit" disabled={submitting} aria-busy={submitting}>
        {submitting && <span className="login-spinner" aria-hidden="true" />}
        {submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
      </button>

      <div className="login-links">
        <span>Quên mật khẩu? Liên hệ quản trị viên</span>
        <Link to="/register">Đăng ký tài khoản</Link>
      </div>

      <div className="login-divider">
        <span>hoặc</span>
      </div>

      {/* shortcut: backend chưa có /api/auth/google nên nút bị khóa; bật lại khi có endpoint OAuth */}
      <button type="button" className="login-google" disabled title="Sắp hỗ trợ">
        <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
        </svg>
        Đăng nhập với Google
      </button>
    </form>
  )
}
