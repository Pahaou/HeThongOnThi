import { Minus, Plus, RotateCcw } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import { useNavigate } from 'react-router'

export interface Isle {
  id: string
  to: string
  title: string
  color: string
  done: boolean
  here: boolean
  locked: boolean
}

const W = 600
const GAP = 190

/** Bản đồ biển: mỗi chặng một đảo san hô; kéo để di chuyển, cuộn hoặc bấm nút để phóng to. */
export function SeaMap({ isles }: { isles: Isle[] }) {
  const H = Math.max(600, isles.length * GAP + 80)
  const at = (i: number) => ({ x: W / 2 + (i % 2 ? 150 : -150) * (isles.length > 1 ? 1 : 0), y: 110 + i * GAP })
  // khung nhìn ban đầu quanh chặng hiện tại
  const start = () => {
    const i = Math.max(0, isles.findIndex((s) => s.here))
    return { x: 0, y: Math.max(0, Math.min(H - 700, at(i).y - 250)), zoom: 1 }
  }
  const [view, setView] = useState(start)
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const navigate = useNavigate()

  const zoomBy = (factor: number) => setView((v) => ({ ...v, zoom: Math.max(0.5, Math.min(2.5, v.zoom * factor)) }))

  useEffect(() => {
    const el = ref.current!
    // passive: false để chặn cuộn trang khi đang phóng bản đồ
    const wheel = (e: WheelEvent) => {
      e.preventDefault()
      zoomBy(e.deltaY < 0 ? 1.12 : 0.89)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  const down = (e: PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, moved: false }
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) < 6) return
    if (!d.moved) ref.current!.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, moved: true }
    const scale = (W / ref.current!.clientWidth) / view.zoom
    setView((v) => ({ ...v, x: v.x - dx * scale, y: v.y - dy * scale }))
  }

  const route = isles.map((_, i) => at(i)).reduce((d, p, i, all) => (i ? `${d} C${all[i - 1].x} ${p.y - GAP / 2} ${p.x} ${p.y - GAP / 2} ${p.x} ${p.y}` : `M${p.x} ${p.y}`), '')
  const vw = W / view.zoom
  const vh = 700 / view.zoom

  return (
    <div className="sea-map" ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={() => setTimeout(() => (drag.current = null))} onPointerCancel={() => (drag.current = null)}>
      <svg viewBox={`${view.x + (W - vw) / 2} ${view.y} ${vw} ${vh}`} preserveAspectRatio="xMidYMin meet" role="group" aria-label="Bản đồ lộ trình">
        <path className="route" d={route} fill="none" stroke="#e0f7ff" strokeWidth="5" strokeLinecap="round" />
        {isles.map((s, i) => {
          const p = at(i)
          return (
            <a
              key={s.id}
              className="isle"
              href={s.to}
              aria-label={`Chặng ${i + 1}: ${s.title}${s.done ? ', đã học xong' : s.locked ? ', đang khóa' : s.here ? ', bạn đang ở đây' : ''}`}
              onClick={(e) => {
                e.preventDefault()
                if (!drag.current?.moved) void navigate(s.to)
              }}
              style={{ '--s': s.color } as CSSProperties}
            >
              <g>
                <ellipse cx={p.x} cy={p.y + 26} rx="92" ry="26" fill="#022c43" opacity=".35" />
                <path className="isle-land" d={`M${p.x - 84} ${p.y + 14} Q${p.x - 66} ${p.y - 30} ${p.x - 10} ${p.y - 24} Q${p.x + 60} ${p.y - 40} ${p.x + 84} ${p.y + 10} Q${p.x + 40} ${p.y + 40} ${p.x - 20} ${p.y + 34} Q${p.x - 70} ${p.y + 38} ${p.x - 84} ${p.y + 14}Z`} fill="#f4dfa8" stroke="#b98f45" strokeWidth="3" />
                <g className="isle-reef" style={{ stroke: s.color }} fill="none" strokeWidth="8" strokeLinecap="round">
                  <path d={`M${p.x + 44} ${p.y} v-34 m0 16 l-14 -14 m14 4 l16 -16`} />
                  <path d={`M${p.x - 52} ${p.y + 4} c-12 -18 14 -24 2 -44`} />
                </g>
                <circle cx={p.x} cy={p.y - 8} r="28" fill={s.done ? '#15803d' : s.locked ? '#64748b' : s.color} stroke="#fff" strokeWidth="4" />
                <text x={p.x} y={p.y + 1} textAnchor="middle" fontSize="26" fontWeight="800" fill="#fff">
                  {s.done ? '✓' : s.locked ? '🔒' : i + 1}
                </text>
                {s.here && <path d={`M${p.x} ${p.y - 36} v-40 l30 10 l-30 10`} fill="#e8604c" stroke="#7a2418" strokeWidth="3" />}
              </g>
              <rect x={p.x - 148} y={p.y + 46} width="296" height="34" rx="17" fill="#fff" />
              <text x={p.x} y={p.y + 68} textAnchor="middle" fontSize="14" fontWeight="700" fill="#0b2540">
                {s.title.length > 40 ? `${s.title.slice(0, 39)}…` : s.title}
              </text>
            </a>
          )
        })}
      </svg>
      <div className="sea-map-zoom" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" className="sm" aria-label="Phóng to" onClick={() => zoomBy(1.25)}>
          <Plus size={18} aria-hidden="true" />
        </button>
        <button type="button" className="sm" aria-label="Thu nhỏ" onClick={() => zoomBy(0.8)}>
          <Minus size={18} aria-hidden="true" />
        </button>
        <button type="button" className="sm" aria-label="Về vị trí ban đầu" onClick={() => setView(start())}>
          <RotateCcw size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
