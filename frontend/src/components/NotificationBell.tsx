import { Bell, CheckCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { api } from '../lib/api'
import { formatDateTime, usePolled, type AppNotification } from '../lib/incidents'

export function NotificationBell() {
  const { data, refresh } = usePolled<{ unread: number; items: AppNotification[] }>('/notifications')
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const location = useLocation()
  const navigate = useNavigate()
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
    }
  }, [open])

  const unread = data?.unread ?? 0

  /** Không truyền id: đánh dấu tất cả. */
  const markRead = (id?: string) =>
    api<void>('/notifications/read', { method: 'POST', body: JSON.stringify({ id }) })
      .then(refresh)
      .catch(() => {})

  function choose(n: AppNotification) {
    if (!n.readAt) void markRead(n.id)
    if (n.link) void navigate(n.link)
  }

  return (
    <div className="bell" ref={ref}>
      <button
        type="button"
        className="nav-item"
        aria-expanded={open}
        aria-controls="bell-pop"
        aria-label={unread ? `Thông báo, ${unread} chưa đọc` : 'Thông báo'}
        onClick={() => {
          if (!open) void refresh().catch(() => {})
          setOpen(!open)
        }}
      >
        <span className="bell-icon">
          <Bell size={20} strokeWidth={2.5} aria-hidden="true" />
          {unread > 0 && <span className="bell-count">{unread > 99 ? '99+' : unread}</span>}
        </span>
        Thông báo
      </button>
      {open && (
        <div id="bell-pop" className="account-pop bell-pop">
          <div className="bell-head">
            <strong>Thông báo</strong>
            {unread > 0 && (
              <button type="button" className="link small" onClick={() => void markRead()}>
                <CheckCheck size={16} aria-hidden="true" /> Đánh dấu đã đọc tất cả
              </button>
            )}
          </div>
          {!data?.items.length && <p className="muted">Chưa có thông báo nào.</p>}
          {data?.items.map((n) => (
            <button key={n.id} type="button" className={n.readAt ? 'bell-item' : 'bell-item unread'} onClick={() => choose(n)}>
              <strong>{n.title}</strong>
              {!n.readAt && <span className="sr-only"> (chưa đọc)</span>}
              <p>{n.body}</p>
              <p className="muted small">{formatDateTime(n.createdAt)}</p>
              {n.link?.startsWith('/manage/courses/new') && <span className="button sm">Tiếp tục tạo khóa học</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
