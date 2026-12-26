import type { CSSProperties } from 'react'
import { Mascot } from './Mascot'

export function ProgressBar({ percent, label }: { percent: number; label?: string }) {
  const value = Math.max(0, Math.min(100, percent))
  return (
    <div className="progress-wrap">
      <div
        className="progress"
        style={{ '--p': value / 100 } as CSSProperties}
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="progress-fill" />
        {/* cá heo bơi ở đầu dòng nước */}
        <span className="pipe-dolphin">
          <Mascot size={26} />
        </span>
      </div>
      <span className="muted small">{label ?? `${value}%`}</span>
    </div>
  )
}
