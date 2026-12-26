import { Capacitor } from '@capacitor/core'
import { useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/auth-context'
import { ApiError } from '../../lib/api'
import { Eye, EyeOff, Lock, Mail } from 'lucide-react'
import { GoogleButton } from './GoogleButton'

export function LoginForm({ onSuccess }: { onSuccess: () => void }) {
  const { login, loginWithGoogle } = useAuth()
  const formRef = useRef<HTMLFormElement>(null)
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

  async function onGoogle(credential: string) {
    const remember = formRef.current?.querySelector<HTMLInputElement>('[name=remember]')?.checked ?? true
    setError(null)
    setSubmitting(true)
    try {
      await loginWithGoogle(credential, remember)
      onSuccess()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="login-form" onSubmit={onSubmit} ref={formRef}>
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

      {/* Google chặn đăng nhập trong WebView: app native ẩn nút (xem docs/da-nen-tang.md) */}
      {!Capacitor.isNativePlatform() && <GoogleButton onCredential={(c) => void onGoogle(c)} />}
    </form>
  )
}
