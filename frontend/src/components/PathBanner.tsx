import { Dolphin } from './Dolphin'

/** Banner trang trí: mỗi khóa là một "đảo" đánh số trên đường đi, cá heo ở điểm xuất phát, cờ ở đích. */
export function PathBanner({ count }: { count: number }) {
  // shortcut: quá 7 khóa thì chỉ vẽ 7 đảo cho khỏi chật; con số thật vẫn ghi ở thân thẻ
  const n = Math.max(1, Math.min(count, 7))
  const pts = Array.from({ length: n }, (_, i) => ({
    x: n === 1 ? 200 : 90 + (i * 250) / (n - 1),
    y: 58 + (i % 2 ? 14 : -12),
  }))
  // Đường đi uốn lượn qua các đảo
  const d = pts.reduce(
    (acc, p, i) => (i === 0 ? `M60 70 Q75 ${p.y} ${p.x} ${p.y}` : `${acc} Q${(pts[i - 1].x + p.x) / 2} ${i % 2 ? p.y + 22 : p.y - 22} ${p.x} ${p.y}`),
    '',
  )
  const last = pts[n - 1]
  return (
    <div className="path-banner" aria-hidden="true">
      <svg viewBox="0 0 400 120" preserveAspectRatio="xMidYMid slice">
        <circle cx="330" cy="22" r="6" className="pb-bubble" />
        <circle cx="350" cy="12" r="3" className="pb-bubble" />
        <circle cx="40" cy="22" r="4" className="pb-bubble" />
        <path d={d} className="pb-route" />
        {pts.map((p, i) => (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r="12" className="pb-stop" />
            <text x={p.x} y={p.y + 4.5} className="pb-num">
              {i + 1}
            </text>
          </g>
        ))}
        <path d={`M${last.x + 10} ${last.y - 10} V${last.y - 40}`} className="pb-pole" />
        <path d={`M${last.x + 10} ${last.y - 40} L${last.x + 30} ${last.y - 33} L${last.x + 10} ${last.y - 26} Z`} className="pb-flag" />
        <path d="M0 98 C60 86 120 108 200 96 C280 84 340 106 400 94 V120 H0 Z" className="pb-wave" />
      </svg>
      <Dolphin size={64} className="pb-dolphin" />
    </div>
  )
}
