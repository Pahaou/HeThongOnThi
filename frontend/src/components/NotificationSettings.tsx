import { BellRing } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { api, type Role } from '../lib/api'
import type { NotificationType } from '../lib/incidents'
import { disablePush, enablePush, pushEnabled, pushProblem } from '../lib/push'

const TYPES: Partial<Record<Role, [NotificationType, string][]>> = {
  INSTRUCTOR: [
    ['COURSE', 'Duyệt, từ chối, ẩn, khóa hoặc xóa khóa học'],
    ['INCIDENT', 'Sự cố đã khắc phục'],
    ['MESSAGE', 'Tin nhắn mới từ quản trị viên'],
  ],
  STUDENT: [
    ['EXAM_RESULT', 'Điểm bài thi'],
    ['PROGRESS', 'Hoàn thành chương, khóa học'],
    ['CORAL', 'San hô lên mốc mới'],
    ['COURSE_UPDATE', 'Khóa đang học có nội dung mới'],
    ['MESSAGE', 'Tin nhắn mới từ quản trị viên'],
    ['INCIDENT', 'Sự cố đã khắc phục'],
  ],
}

/** Chọn loại thông báo muốn nhận và bật thông báo đẩy trên thiết bị này. */
export function NotificationSettings({ role }: { role: Role }) {
  const [settings, setSettings] = useState<{ muted: NotificationType[]; pushKey: string | null } | null>(null)
  const [onDevice, setOnDevice] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api<typeof settings>('/notifications/settings')
      .then(setSettings)
      .catch((e: Error) => setError(e.message))
    void pushEnabled().then(setOnDevice)
  }, [])

  async function run(action: () => Promise<string>) {
    setBusy(true)
    setError(null)
    setMessage(null)
    try {
      setMessage(await action())
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (!settings) return error ? <p className="error">{error}</p> : null
  const { muted, pushKey } = settings

  const toggleType = (type: NotificationType) =>
    run(async () => {
      const next = muted.includes(type) ? muted.filter((t) => t !== type) : [...muted, type]
      await api('/notifications/settings', { method: 'PUT', body: JSON.stringify({ muted: next }) })
      setSettings({ pushKey, muted: next })
      return 'Đã lưu'
    })

  // Trình duyệt chỉ hỏi quyền khi người dùng bấm nút này
  const togglePush = () =>
    run(async () => {
      if (onDevice) await disablePush()
      else await enablePush(pushKey!)
      setOnDevice(!onDevice)
      return onDevice ? 'Đã tắt trên thiết bị này' : 'Đã bật trên thiết bị này'
    })

  const problem = pushKey ? pushProblem() : 'Máy chủ chưa cấu hình thông báo đẩy.'
  return (
    <div className="card stack">
      <h2>
        <BellRing size={20} aria-hidden="true" /> Thông báo
      </h2>
      {TYPES[role]?.map(([type, label]) => (
        <label key={type} className="streak-setting">
          <input type="checkbox" checked={!muted.includes(type)} disabled={busy} onChange={() => void toggleType(type)} />
          {label}
        </label>
      ))}
      {role === 'STUDENT' && (
        <p className="small">
          Nhắc giữ chuỗi và giờ nhắc: chỉnh ở trang <Link to="/streak">Chuỗi ngày học</Link>.
        </p>
      )}
      <div>
        <button type="button" className={onDevice ? 'secondary' : 'ok'} disabled={busy || (!!problem && !onDevice)} onClick={() => void togglePush()}>
          {onDevice ? 'Tắt thông báo trên thiết bị này' : 'Bật thông báo trên thiết bị này'}
        </button>
      </div>
      {problem && !onDevice && <p className="muted small">{problem}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p className="muted small" role="status">
        {message}
      </p>
    </div>
  )
}
