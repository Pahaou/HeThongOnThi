import { SeaState } from '../components/SeaState'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ChevronLeft, ChevronRight, Flame } from 'lucide-react'
import { StreakCard } from '../components/streak/Streak'
import { api } from '../lib/api'
import { useStreak, WEEKDAYS, type Streak } from '../lib/streak'

// month dạng YYYY-MM, tính theo UTC để không lệch theo múi giờ máy
function shift(month: string, delta: number) {
  const d = new Date(`${month}-01`)
  d.setUTCMonth(d.getUTCMonth() + delta)
  return d.toISOString().slice(0, 7)
}

export function StreakPage() {
  const { streak, setStreak } = useStreak()
  const [picked, setPicked] = useState<string | null>(null)
  const [days, setDays] = useState<Set<string>>(new Set())
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const month = picked ?? streak?.today.slice(0, 7)

  useEffect(() => {
    if (!month) return
    let cancelled = false
    api<{ days: string[] }>(`/streak/calendar?month=${month}`)
      .then((r) => {
        if (cancelled) return
        setDays(new Set(r.days))
        setError('')
      })
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [month, streak?.studiedToday])

  if (!streak || !month) return <SeaState />

  // Số ô trống trước mùng 1 (tuần bắt đầu thứ Hai) và số ngày trong tháng
  const offset = (new Date(`${month}-01`).getUTCDay() + 6) % 7
  const length = new Date(Date.parse(`${shift(month, 1)}-01`) - 1).getUTCDate()
  const [year, m] = month.split('-')

  async function save(patch: Partial<Pick<Streak, 'remindEnabled' | 'remindHour'>>) {
    const body = { remindEnabled: streak!.remindEnabled, remindHour: streak!.remindHour, ...patch }
    try {
      setStreak(await api<Streak>('/streak/settings', { method: 'PUT', body: JSON.stringify(body) }))
      setMessage('Đã lưu')
    } catch (e) {
      setMessage((e as Error).message)
    }
  }

  return (
    <section className="stack">
      <h1>Chuỗi ngày học</h1>
      <StreakCard />

      <div className="card stack">
        <div className="streak-month">
          <button type="button" className="secondary sm" aria-label="Tháng trước" onClick={() => setPicked(shift(month, -1))}>
            <ChevronLeft size={18} aria-hidden="true" />
          </button>
          <h2>
            Tháng {Number(m)}/{year}
          </h2>
          <button
            type="button"
            className="secondary sm"
            aria-label="Tháng sau"
            disabled={month >= streak.today.slice(0, 7)}
            onClick={() => setPicked(shift(month, 1))}
          >
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </div>
        {error && <p className="error">{error}</p>}
        <div className="streak-calendar">
          {WEEKDAYS.map((w) => (
            <span key={w} className="muted small">
              {w}
            </span>
          ))}
          {Array.from({ length: offset }, (_, i) => (
            <span key={`blank-${i}`} />
          ))}
          {Array.from({ length }, (_, i) => {
            const date = `${month}-${String(i + 1).padStart(2, '0')}`
            const studied = days.has(date)
            return (
              <span
                key={date}
                className={['day', studied && 'studied', date === streak.today && 'today'].filter(Boolean).join(' ')}
              >
                {i + 1}
                {studied && <Flame size={16} className="streak-flame lit" aria-label="đã học" />}
              </span>
            )
          })}
        </div>
      </div>

      <div className="card stack">
        <h2>Nhắc nhở</h2>
        <label className="streak-setting">
          <input type="checkbox" checked={streak.remindEnabled} onChange={(e) => void save({ remindEnabled: e.target.checked })} />
          Nhắc giữ chuỗi khi hôm đó mình chưa học (tối đa 1 lần mỗi ngày)
        </label>
        <label className="streak-setting">
          Giờ nhắc (giờ Việt Nam)
          <select
            value={streak.remindHour}
            disabled={!streak.remindEnabled}
            onChange={(e) => void save({ remindHour: Number(e.target.value) })}
          >
            {Array.from({ length: 24 }, (_, h) => (
              <option key={h} value={h}>
                {String(h).padStart(2, '0')}:00
              </option>
            ))}
          </select>
        </label>
        <p className="muted small">
          Nhắc bằng chuông trên web. Muốn nhận trên điện thoại thì bật ở <Link to="/account">Thông tin cá nhân</Link>.
        </p>
        <p className="muted small" role="status">
          {message}
        </p>
      </div>
    </section>
  )
}
