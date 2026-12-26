import { useRef } from 'react'
import { CORAL_STAGES, coralOf } from '../../lib/coral'
import { Coral } from './Coral'

/** Cây san hô của học viên cạnh ngọn lửa; bấm vào xem tất cả các mốc. */
export function CoralGrowth({ current, longest }: { current: number; longest: number }) {
  const ref = useRef<HTMLDialogElement>(null)
  const coral = coralOf(current)
  return (
    <>
      <button type="button" className="coral-button" onClick={() => ref.current?.showModal()}>
        <Coral days={current} size={84} />
        <span>
          <strong>{current > 0 ? coral.name : 'Hạt giống đang ngủ'}</strong>
          <span className="small muted">
            {current === 0
              ? 'Học một bài để hạt giống thức dậy'
              : coral.left === null
                ? 'Đã lớn hết cỡ, tuyệt vời!'
                : `Còn ${coral.left} ngày đến mốc tiếp theo`}
          </span>
        </span>
      </button>
      <dialog ref={ref} className="coral-dialog" aria-labelledby="coral-title" onClick={(e) => e.target === ref.current && ref.current?.close()}>
        <h2 id="coral-title">Các mốc của cây san hô</h2>
        <p className="muted">
          {longest > 0 && `Mốc cao nhất bạn từng đạt: ${coralOf(longest).name} (chuỗi ${longest} ngày). `}
          Mất chuỗi thì cây về hạt giống khi học lại, mốc cao nhất vẫn được giữ.
        </p>
        <ol className="coral-stages">
          {CORAL_STAGES.map((s, i) => {
            const reached = longest >= s.days
            return (
              <li key={s.days} className={current >= s.days && i === coral.stage ? 'current' : reached ? undefined : 'locked'}>
                <Coral days={s.days} stage={i} size={88} />
                <strong>{s.name}</strong>
                <span className="small muted">
                  {s.days} ngày{reached ? ', đã đạt' : ''}
                </span>
              </li>
            )
          })}
        </ol>
        <p>
          <button type="button" onClick={() => ref.current?.close()}>
            Đóng
          </button>
        </p>
      </dialog>
    </>
  )
}
