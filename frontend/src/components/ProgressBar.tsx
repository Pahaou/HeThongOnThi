import type { CSSProperties } from 'react'

export function ProgressBar({ percent, label }: { percent: number; label?: string }) {
  const value = Math.max(0, Math.min(100, percent))
  return (
    <div className="progress-wrap">
      <div
        className="progress"
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="progress-fill" style={{ '--p': value / 100 } as CSSProperties} />
      </div>
      <span className="muted small">{label ?? `${value}%`}</span>
    </div>
  )
}
