import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { AuthLayout } from '../components/auth/AuthLayout'
import { SocialSignIn } from '../components/auth/SocialSignIn'
import { RoleChoice } from '../components/auth/RoleChoice'

export function RegisterPage() {
  const { user, register } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  if (user) return <Navigate to="/" replace />

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    setError(null)
    setSubmitting(true)
    try {
      const ready = await register(
        String(form.get('email')),
        String(form.get('password')),
        String(form.get('fullName')),
        String(form.get('role')),
      )
      if (ready) navigate('/', { replace: true })
      else setPending(true)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  if (pending) {
    return (
      <AuthLayout variant="register">
        <div className="login-form" role="status">
          <h1>Đã gửi đăng ký</h1>
          <p>Tài khoản giảng viên đang chờ quản trị viên duyệt. Khi được duyệt, bạn đăng nhập bằng email và mật khẩu vừa tạo.</p>
          <p className="login-links login-links-center">
            <Link to="/login">Về trang đăng nhập</Link>
          </p>
        </div>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout variant="register">
      <form className="login-form" onSubmit={onSubmit}>
        <h1>Đăng ký</h1>
        <label className="login-field">
          <span>
            Họ và tên <span className="req">*</span>
          </span>
          <input name="fullName" autoComplete="name" required maxLength={100} />
        </label>
        <label className="login-field">
          <span>
            Email <span className="req">*</span>
          </span>
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label className="login-field">
          <span>
            Mật khẩu (tối thiểu 8 ký tự) <span className="req">*</span>
          </span>
          <input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} />
        </label>
        <RoleChoice />
        {error && (
          <p className="login-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="login-submit" disabled={submitting} aria-busy={submitting}>
          {submitting && <span className="login-spinner" aria-hidden="true" />}
          {submitting ? 'Đang tạo tài khoản...' : 'Đăng ký'}
        </button>
        <p className="login-links login-links-center">
          <span>
            Đã có tài khoản? <Link to="/login">Đăng nhập</Link>
          </span>
        </p>
      </form>
      <SocialSignIn remember={() => true} onSuccess={() => navigate('/', { replace: true })} />
    </AuthLayout>
  )
}
