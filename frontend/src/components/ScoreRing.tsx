import { useEffect, useRef } from 'react'
import { countUpValue } from '../lib/count-up'

const R = 52
const CIRCUMFERENCE = 2 * Math.PI * R

/** Vòng điểm: vòng tự vẽ (stroke-dashoffset, CSS) và số đếm lên 800 ms; bấm vào để hiện ngay số cuối. */
export function ScoreRing({ score, max = 10 }: { score: number; max?: number }) {
  const numRef = useRef<HTMLSpanElement>(null)
  const ringRef = useRef<SVGCircleElement>(null)
  const stopRef = useRef<() => void>(() => {})
  const finalOffset = CIRCUMFERENCE * (1 - Math.min(Math.max(score / max, 0), 1))

  useEffect(() => {
    const num = numRef.current
    const ring = ringRef.current
    if (!num || !ring) return
    // Cùng số chữ số thập phân với điểm cuối, để độ rộng con số không nhảy trong lúc đếm
    const decimals = (String(score).split('.')[1] ?? '').length
    ring.style.transition = '' // bỏ "none" còn sót nếu lần trước đã bấm bỏ qua
    const showFinal = () => {
      num.textContent = String(score)
      ring.style.transition = 'none'
      ring.style.strokeDashoffset = String(finalOffset)
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      showFinal()
      return
    }
    // Ghi thẳng vào DOM mỗi khung hình, không setState
    let raf = 0
    const start = performance.now()
    const tick = (now: number) => {
      const v = countUpValue(score, now - start)
      num.textContent = v.toFixed(decimals)
      if (v !== score) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    ring.getBoundingClientRect() // chốt trạng thái đầu để transition chạy từ vòng rỗng
    ring.style.strokeDashoffset = String(finalOffset)
    stopRef.current = () => {
      cancelAnimationFrame(raf)
      showFinal()
    }
    return () => cancelAnimationFrame(raf)
  }, [score, finalOffset])

  return (
    <div className="score-ring" role="img" aria-label={`Điểm ${score} trên ${max}`} onClick={() => stopRef.current()}>
      <svg viewBox="0 0 120 120" width="120" height="120" aria-hidden="true">
        <circle className="score-ring-track" cx="60" cy="60" r={R} />
        <circle
          ref={ringRef}
          className="score-ring-value"
          cx="60"
          cy="60"
          r={R}
          strokeDasharray={CIRCUMFERENCE}
          style={{ strokeDashoffset: CIRCUMFERENCE }}
        />
      </svg>
      <div className="score score-ring-num" aria-hidden="true">
        <span ref={numRef} className="score-ring-value-text">
          0
        </span>
        <span>/{max}</span>
      </div>
    </div>
  )
}
