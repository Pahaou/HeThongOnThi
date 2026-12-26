import { useEffect, useRef } from 'react'
import { Flame } from 'lucide-react'

const MILESTONES: Record<number, string> = {
  3: '3 ngày liền! Thói quen đang hình thành rồi đó.',
  7: 'Trọn một tuần! Bạn thật đều đặn.',
  14: 'Hai tuần bền bỉ, quá tuyệt!',
  30: 'Một tháng không nghỉ. Đáng nể thật!',
  50: '50 ngày! Ngọn lửa của bạn sáng rực cả rạn san hô.',
  100: '100 ngày! Một cột mốc huyền thoại.',
}

export function StreakPopup({ days, onClose }: { days: number; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} className="streak-popup" aria-labelledby="streak-popup-title" onClose={onClose}>
      <Flame size={72} className="streak-flame lit" aria-hidden="true" />
      <h2 id="streak-popup-title">Chuỗi {days} ngày!</h2>
      <p>{MILESTONES[days] ?? 'Bạn vừa thắp lửa cho hôm nay. Hẹn gặp lại ngày mai nhé!'}</p>
      <button type="button" onClick={() => ref.current?.close()}>
        Tiếp tục
      </button>
    </dialog>
  )
}
