import { Capacitor } from '@capacitor/core'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useAuth, type SocialLogin } from '../../auth/auth-context'
import { api, ApiError } from '../../lib/api'
import { scrollToError } from '../../lib/scroll-to-error'
import { FacebookButton, takeFacebookResult } from './FacebookButton'
import { GoogleButton } from './GoogleButton'
import { RoleChoice } from './RoleChoice'

/** Nút Google, Facebook và hộp thoại hỏi thêm: người mới chọn vai trò, email đã có tài khoản thì xác minh để liên kết. */
export function SocialSignIn({ remember, onSuccess }: { remember: () => boolean; onSuccess: () => void }) {
  const { loginWithSocial } = useAuth()
  const dialog = useRef<HTMLDialogElement>(null)
  const [login, setLogin] = useState<SocialLogin | null>(null)
  const [step, setStep] = useState<'role' | 'link' | null>(null)
  const [byCode, setByCode] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (step && !dialog.current?.open) dialog.current?.showModal()
    if (!step) dialog.current?.close()
  }, [step])

  // Từ trang Facebook quay về: đăng nhập tiếp bằng token vừa nhận
  useEffect(() => {
    const result = takeFacebookResult()
    if (result && 'error' in result) setError(result.error)
    else if (result) void submit({ provider: 'facebook', ...result })
    // Chỉ xét một lần khi mở trang
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function submit(request: SocialLogin) {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      await loginWithSocial(request)
      onSuccess()
    } catch (err) {
      const code = err instanceof ApiError ? err.code : undefined
      if (code === 'ROLE_REQUIRED' || code === 'LINK_REQUIRED') {
        setLogin(request)
        setByCode(false)
        setStep(code === 'ROLE_REQUIRED' ? 'role' : 'link')
      } else if (code === 'ACCOUNT_PENDING') {
        setStep(null)
        setNotice((err as Error).message)
      } else setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    // Chỉ có đúng một trường tùy bước: role, password hoặc code
    void submit({ ...login!, ...Object.fromEntries(new FormData(e.currentTarget)) })
  }

  async function sendCode() {
    setBusy(true)
    setError(null)
    try {
      await api<void>(`/auth/${login!.provider}/code`, { method: 'POST', body: JSON.stringify({ credential: login!.credential }) })
      setByCode(true)
      setNotice('Đã gửi mã 6 số tới email của bạn. Mã dùng được trong 10 phút.')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  // Google chặn đăng nhập trong WebView: app native ẩn nút (xem docs/da-nen-tang.md)
  if (Capacitor.isNativePlatform()) return null
  const message = (
    <>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice" role="status" ref={scrollToError}>
          {notice}
        </p>
      )}
    </>
  )
  return (
    <div className="social-sign-in">
      <div className="login-divider">
        <span>hoặc</span>
      </div>
      <GoogleButton onCredential={(credential) => void submit({ provider: 'google', credential, remember: remember() })} />
      <FacebookButton remember={remember} onError={setError} />
      {!step && message}
      <dialog ref={dialog} className="confirm-dialog" aria-labelledby="social-title" onClose={() => setStep(null)}>
        {step && (
          <form className="stack" onSubmit={onSubmit}>
            <h2 id="social-title">{step === 'role' ? 'Chọn vai trò' : `Liên kết tài khoản ${login?.provider === 'facebook' ? 'Facebook' : 'Google'}`}</h2>
            {step === 'role' ? (
              <RoleChoice />
            ) : (
              <>
                <p className="muted">
                  Email này đã có tài khoản QuizAce. Hãy xác minh bạn là chủ tài khoản, dữ liệu học tập được giữ nguyên.
                </p>
                {byCode ? (
                  <label key="code">
                    Mã 6 số trong email
                    <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus />
                  </label>
                ) : (
                  <label key="password">
                    Mật khẩu QuizAce hiện tại
                    <input name="password" type="password" autoComplete="current-password" maxLength={72} required autoFocus />
                  </label>
                )}
                <button type="button" className="link" disabled={busy} onClick={() => void sendCode()}>
                  {byCode ? 'Gửi lại mã' : 'Quên mật khẩu? Gửi mã qua email'}
                </button>
              </>
            )}
            {message}
            <div className="confirm-dialog-actions">
              <button type="button" className="secondary" onClick={() => setStep(null)}>
                Hủy
              </button>
              <button type="submit" disabled={busy}>
                {busy ? 'Đang xử lý...' : 'Tiếp tục'}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  )
}
