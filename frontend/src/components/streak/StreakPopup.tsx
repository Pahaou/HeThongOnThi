import { useEffect, useRef, type CSSProperties } from 'react'
import { Flame } from 'lucide-react'
import { CORAL_STAGES } from '../../lib/coral'
import { Coral } from './Coral'

const MILESTONES: Record<number, string> = {
  3: '3 ngày liền! Thói quen đang hình thành rồi đó.',
  7: 'Trọn một tuần! Bạn thật đều đặn.',
  14: 'Hai tuần bền bỉ, quá tuyệt!',
  30: 'Một tháng không nghỉ. Đáng nể thật!',
}

const CONFETTI = Array.from({ length: 18 }, (_, i) => ['#ff7f6b', '#38bdf8', '#fde047', '#f472b6'][i % 4])

export function StreakPopup({ days, onClose }: { days: number; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  // Popup mỗi ngày chỉ hiện một lần nên chúc mừng mốc cũng đúng một lần
  const coral = CORAL_STAGES.slice(1).find((s) => s.days === days)
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} className="streak-popup" aria-labelledby="streak-popup-title" onClose={onClose}>
      {coral ? (
        <>
          <span className="coral-confetti" aria-hidden="true">
            {CONFETTI.map((k, i) => (
              <i key={i} style={{ '--x': (i * 37) % 100, '--k': k, '--d': `${(i % 6) * 0.15}s` } as CSSProperties} />
            ))}
          </span>
          <Coral days={days} size={140} />
        </>
      ) : (
        <Flame size={72} className="streak-flame lit" aria-hidden="true" />
      )}
      <h2 id="streak-popup-title">Chuỗi {days} ngày!</h2>
      <p>{coral ? `San hô của bạn lên mốc mới: ${coral.name}!` : MILESTONES[days] ?? 'Bạn vừa thắp lửa cho hôm nay. Hẹn gặp lại ngày mai nhé!'}</p>
      <button type="button" onClick={() => ref.current?.close()}>
        Tiếp tục
      </button>
    </dialog>
  )
}
