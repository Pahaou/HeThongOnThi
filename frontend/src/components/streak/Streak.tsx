import { Flame } from 'lucide-react'
import { Link, useLocation } from 'react-router'
import { isWorking } from '../../lib/routes'
import { useStreak, WEEKDAYS } from '../../lib/streak'
import { Coral } from './Coral'
import { CoralGrowth } from './CoralGrowth'

/** Ngọn lửa trên thanh menu */
export function StreakFlame() {
  const { streak } = useStreak()
  if (!streak) return null
  const label = `Chuỗi ${streak.current} ngày, hôm nay ${streak.studiedToday ? 'đã học' : 'chưa học'}`
  return (
    <Link to="/streak" className={streak.studiedToday ? 'streak-chip lit' : 'streak-chip'} aria-label={label} title={label}>
      <Flame size={20} strokeWidth={2.5} aria-hidden="true" />
      {streak.current}
      <Coral days={streak.current} size={36} />
    </Link>
  )
}

/** Nhắc trong web khi hôm nay chưa học; không chen vào lúc đang làm bài */
export function StreakBanner() {
  const { streak } = useStreak()
  const { pathname } = useLocation()
  if (!streak || streak.studiedToday || isWorking(pathname)) return null
  return (
    <p className="streak-banner" role="status">
      <Flame size={18} aria-hidden="true" />
      {streak.current > 0
        ? `Bạn chưa học hôm nay, học 1 bài để giữ chuỗi ${streak.current} ngày nhé!`
        : 'Bắt đầu chuỗi mới hôm nay nào!'}
    </p>
  )
}

/** Thẻ trên trang chủ học viên */
export function StreakCard() {
  const { streak } = useStreak()
  if (!streak) return null
  return (
    <section className="card streak-card" aria-label="Chuỗi ngày học">
      <div className="streak-numbers">
        <Flame size={44} className={streak.studiedToday ? 'streak-flame lit' : 'streak-flame'} aria-hidden="true" />
        <div>
          <strong>{streak.current} ngày</strong>
          <span className="muted small">Kỷ lục: {streak.longest} ngày</span>
        </div>
      </div>
      <CoralGrowth current={streak.current} longest={streak.longest} />
      <ol className="streak-week">
        {streak.week.map((d, i) => (
          <li key={d.date} className={d.date === streak.today ? 'today' : undefined}>
            <span className="small">{WEEKDAYS[i]}</span>
            <Flame size={22} className={d.studied ? 'streak-flame lit' : 'streak-flame off'} aria-hidden="true" />
            <span className="sr-only">{d.studied ? 'đã học' : 'chưa học'}</span>
          </li>
        ))}
      </ol>
      <div className="streak-actions">
        <Link to="/my-courses" className="button">
          Học ngay
        </Link>
        <Link to="/streak" className="small">
          Xem lịch
        </Link>
      </div>
    </section>
  )
}
