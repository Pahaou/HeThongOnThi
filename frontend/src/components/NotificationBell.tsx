import { Bell } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { api } from '../lib/api'
import { formatDateTime, usePolled, type AppNotification } from '../lib/incidents'

export function NotificationBell() {
  const { data, refresh } = usePolled<AppNotification[]>('/notifications')
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const location = useLocation()
  useEffect(() => setOpen(false), [location.key])
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      // Đóng khung mới tải lại, để lúc đang xem còn phân biệt được thông báo mới
      void refresh().catch(() => {})
    }
  }, [open, refresh])

  const unread = data?.filter((n) => !n.readAt).length ?? 0

  function toggle() {
    if (!open && unread) void api<void>('/notifications/read', { method: 'POST' }).catch(() => {})
    setOpen(!open)
  }

  return (
    <div className="bell" ref={ref}>
      <button
        type="button"
        className="nav-item"
        aria-expanded={open}
        aria-controls="bell-pop"
        aria-label={unread ? `Thông báo, ${unread} chưa đọc` : 'Thông báo'}
        onClick={toggle}
      >
        <span className="bell-icon">
          <Bell size={20} strokeWidth={2.5} aria-hidden="true" />
          {unread > 0 && <span className="bell-count">{unread}</span>}
        </span>
        Thông báo
      </button>
      {open && (
        <div id="bell-pop" className="account-pop bell-pop">
          {!data?.length && <p className="muted">Chưa có thông báo nào.</p>}
          {data?.map((n) => (
            <article key={n.id} className={n.readAt ? undefined : 'unread'}>
              <strong>{n.title}</strong>
              <p>{n.body}</p>
              <p className="muted small">{formatDateTime(n.createdAt)}</p>
              {n.link && (
                <Link className="button sm" to={n.link}>
                  {n.link.startsWith('/manage/courses/new') ? 'Tiếp tục tạo khóa học' : 'Tiếp tục soạn khóa học'}
                </Link>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
