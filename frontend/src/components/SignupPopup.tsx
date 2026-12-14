import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { BellRing, X } from 'lucide-react'
import { isAuthPage } from '../lib/routes'
import { useAuth } from '../auth/auth-context'

// Hiện sau vài giây, mỗi phiên trình duyệt một lần, để không làm phiền khi chuyển trang
const DELAY_MS = 3000
const SEEN_KEY = 'signup-popup-seen'

/** Hộp mời đăng ký cho khách chưa đăng nhập. */
export function SignupPopup() {
  const { user, loading } = useAuth()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDialogElement>(null)
  const onAuthPage = isAuthPage(pathname)

  useEffect(() => {
    if (loading || user || onAuthPage || sessionStorage.getItem(SEEN_KEY)) return
    const timer = window.setTimeout(() => setOpen(true), DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [loading, user, onAuthPage])

  // Vừa đăng nhập hoặc bấm sang trang đăng ký thì đóng
  const show = open && !user && !onAuthPage
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (show && !d.open) {
      d.showModal()
      sessionStorage.setItem(SEEN_KEY, '1')
    } else if (!show && d.open) d.close()
  }, [show])

  return (
    <dialog
      ref={ref}
      className="signup-popup"
      aria-labelledby="signup-popup-title"
      onClose={() => setOpen(false)}
      // Bấm ra nền tối bên ngoài hộp thì đóng (nội dung lấp kín hộp nên bấm trong hộp không trúng dialog)
      onClick={(e) => e.target === e.currentTarget && setOpen(false)}
    >
      <div className="signup-popup-inner">
        <button type="button" className="signup-popup-close" aria-label="Đóng" onClick={() => setOpen(false)}>
          <X size={22} aria-hidden="true" />
        </button>
        <span className="signup-popup-bell" aria-hidden="true">
          <BellRing size={60} strokeWidth={2.4} />
        </span>
        <div className="signup-popup-body">
          <h2 id="signup-popup-title">
            Đăng ký <span className="signup-popup-free">MIỄN PHÍ</span> để học bài giảng, ôn tập và thi thử mỗi ngày
          </h2>
          <Link to="/register" className="button signup-popup-cta">
            Đăng ký
          </Link>
          <p className="muted small">
            Đã có tài khoản? <Link to="/login">Đăng nhập</Link>
          </p>
        </div>
      </div>
    </dialog>
  )
}
