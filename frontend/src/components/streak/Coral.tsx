import { coralOf } from '../../lib/coral'

// Cỡ cây ở từng mốc; giữa hai mốc thì nội suy nên mỗi ngày cây lớn thêm một chút
const SCALE = [0.3, 0.46, 0.56, 0.68, 0.77, 0.85, 0.93, 1]

// Nhánh vẽ ở cỡ đầy đủ, gốc tại (60, 108): [mốc xuất hiện, đường, bề dày, màu]
const BRANCHES: [number, string, number, string][] = [
  [7, 'M60 108 Q20 100 12 66 M20 84 Q8 80 6 70', 7, '#8b5cf6'],
  [7, 'M60 108 Q100 100 108 66 M100 84 Q112 80 114 70', 7, '#8b5cf6'],
  [5, 'M60 100 Q34 84 26 50 M30 66 Q18 60 18 48', 7, '#f472b6'],
  [5, 'M60 100 Q86 84 94 50 M90 66 Q102 60 102 48', 7, '#f472b6'],
  [4, 'M60 92 Q44 72 42 34 M43 54 Q32 48 32 34', 7, '#fb7185'],
  [4, 'M60 92 Q76 72 78 34 M77 54 Q88 48 88 34', 7, '#fb7185'],
  [3, 'M60 84 Q46 74 38 58', 8, '#ff7f6b'],
  [3, 'M60 78 Q74 68 82 54', 8, '#ff7f6b'],
  [1, 'M60 110 Q57 70 60 22', 10, '#ff6b57'],
  [1, 'M59 80 Q46 74 44 60 M60 72 Q74 66 76 52', 8, '#ff7f6b'],
  [2, 'M59 66 Q50 58 48 44 M60 58 Q70 50 71 36', 7, '#ff6b57'],
]
// Đầu nhánh phát sáng từ mốc "rực rỡ"
const POLYPS = [[60, 22], [42, 34], [78, 34], [26, 50], [94, 50], [48, 44], [71, 36], [32, 34], [88, 34], [18, 48], [102, 48]]

/** Cây san hô vẽ bằng SVG, lớn dần theo số ngày của chuỗi. */
export function Coral({ days, size = 96, stage: fixed }: { days: number; size?: number; stage?: number }) {
  const now = coralOf(days)
  // fixed: vẽ đúng một mốc trong bảng các mốc
  const stage = fixed ?? now.stage
  const growth = fixed === undefined ? now.growth : 0
  const scale = SCALE[stage] + ((SCALE[stage + 1] ?? 1) - SCALE[stage]) * growth
  return (
    <svg className="coral" width={size} height={size} viewBox={stage === 0 ? '10 66 100 54' : '0 0 120 120'} aria-hidden="true">
      <ellipse cx="60" cy="111" rx="50" ry="8" fill="#f3d9a4" />
      <ellipse cx="60" cy="109" rx="34" ry="5" fill="#fbe8c0" />
      {stage === 0 ? (
        <g transform={`translate(60 106) scale(${0.8 + growth * 0.6})`}>
          <ellipse rx="13" ry="10" cy="-6" fill={days > 0 ? '#ff8f7c' : '#b8c4cf'} />
          <ellipse rx="5" ry="3" cx="-4" cy="-10" fill="#fff" opacity="0.6" />
          {growth > 0.4 && <path d="M0 -15 Q1 -22 5 -25" stroke="#ff6b57" strokeWidth="4" strokeLinecap="round" fill="none" />}
        </g>
      ) : (
        <g className="coral-tree" transform={`translate(60 108) scale(${scale}) translate(-60 -108)`} fill="none" strokeLinecap="round" strokeLinejoin="round">
          {BRANCHES.filter(([from]) => stage >= from).map(([, d, width, color]) => (
            <g key={d}>
              <path d={d} stroke={color} strokeWidth={width} />
              <path d={d} stroke="#fff" strokeWidth={width / 4} opacity="0.35" transform="translate(-1.5 0)" />
            </g>
          ))}
          {stage >= 6 && POLYPS.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="5" fill="#fde047" stroke="#fff" strokeWidth="1.5" />)}
          {stage >= 7 && (
            <g fill="#38bdf8" stroke="none">
              <path d="M92 20 q8 -7 16 0 q-8 7 -16 0 m0 0 l-6 -5 v10 z" />
              <path d="M26 18 q-7 -6 -14 0 q7 6 14 0 m0 0 l5 -4 v8 z" fill="#facc15" />
            </g>
          )}
        </g>
      )}
    </svg>
  )
}
