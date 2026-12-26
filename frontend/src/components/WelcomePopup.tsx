import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { isAuthPage, isWorking } from '../lib/routes'
import { Mascot } from './Mascot'

/** Chào giảng viên, học viên một lần sau mỗi lần đăng nhập; không chen vào lúc đang làm bài. */
export function WelcomePopup() {
  const { user, welcome, dismissWelcome } = useAuth()
  const { pathname } = useLocation()
  const ref = useRef<HTMLDialogElement>(null)
  const show = welcome && !!user && !isAuthPage(pathname) && !isWorking(pathname)

  useEffect(() => {
    if (show && !ref.current?.open) ref.current?.showModal()
  }, [show])

  if (!show) return null
  return (
    <dialog ref={ref} className="signup-popup welcome-popup" aria-labelledby="welcome-title" onClose={dismissWelcome}>
      <div className="signup-popup-inner">
        <button type="button" className="signup-popup-close" aria-label="Đóng" onClick={dismissWelcome}>
          <X size={22} aria-hidden="true" />
        </button>
        <Mascot size={120} pose="wave" />
        <div className="signup-popup-body">
          <p className="zone-tag">Cổng Vương quốc</p>
          <h2 id="welcome-title">Chào mừng đến Vương quốc Cá Heo</h2>
          <p>Học, ôn và thi cùng cá heo AI – lặn càng sâu, kiến thức càng vững</p>
          <button type="button" autoFocus onClick={dismissWelcome}>
            Vào hệ thống
          </button>
        </div>
      </div>
    </dialog>
  )
}
