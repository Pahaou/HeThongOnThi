// Linh vật QuizAce: cá heo "Vương quốc Cá Heo" (theo thiết kế), quay sang phải. Màu lấy từ biến CSS trong theme.css.
const STROKE = { stroke: 'var(--ink)', strokeWidth: 2.5, strokeLinejoin: 'round' } as const
const BODY = 'M18 61 C30 38 58 22 84 29 C96 32 102 39 104 46 L115 49 C118 51 117 55 113 56 L103 57 C96 69 70 77 46 72 C34 70 24 66 18 61 Z'

export type MascotPose = 'swim' | 'read' | 'jump' | 'wave'

function Dolphin({ pose, crown }: { pose: MascotPose; crown: boolean }) {
  return (
    <>
      <path d="M22 60 C13 54 7 46 2 43 C4 52 8 58 11 62 C7 66 4 72 3 79 C11 76 17 69 24 64 Z" fill="var(--dolphin)" {...STROKE} />
      <path d="M62 28 C59 16 50 9 42 7 C48 16 47 26 46 34 Z" fill="var(--dolphin)" {...STROKE} />
      <path d={BODY} fill="var(--dolphin)" {...STROKE} />
      <path d="M103 57 C96 69 70 77 46 72 C40 71 34 69 29 67 C52 68 80 64 99 53 L113 53 C114 54 114 55 113 56 Z" fill="var(--dolphin-belly)" />
      <path d={BODY} fill="none" {...STROKE} />
      <path d="M96 53 C101 56 108 55 114 52" fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="85" cy="51" rx="4.5" ry="2.8" fill="#f9a8b8" opacity=".85" />
      <circle cx="90" cy="42" r="4.2" fill="var(--ink)" />
      <circle cx="91.4" cy="40.5" r="1.5" fill="#fff" />
      <circle cx="88.6" cy="43.6" r=".8" fill="#fff" />
      {pose === 'read' && (
        // kính một mắt: cá heo "đọc bài"
        <g fill="none" stroke="var(--ink)" strokeWidth="2" strokeLinecap="round">
          <circle cx="90" cy="42" r="7.5" fill="#fff" fillOpacity=".3" />
          <path d="M82.5 41 L70 37" />
          <path d="M97.5 43 L101 44" />
        </g>
      )}
      <path
        className="mascot-fin"
        d={pose === 'wave' ? 'M62 62 C66 50 74 42 82 38 C80 48 76 58 72 66 Z' : 'M70 64 C67 74 59 81 51 84 C55 76 58 69 60 62 Z'}
        fill="var(--dolphin)"
        {...STROKE}
      />
      {crown && (
        <g transform="rotate(14 84 24)">
          <path d="M73 29 L71 14 L78 20 L84 10 L90 20 L97 14 L95 29 Z" fill="var(--gold)" stroke="var(--ink)" strokeWidth="2.2" strokeLinejoin="round" />
          <circle cx="84" cy="22.5" r="2" fill="var(--coral)" />
        </g>
      )}
    </>
  )
}

export function Mascot({
  size = 48,
  className,
  pose = 'swim',
  crown = false,
}: {
  size?: number
  className?: string
  pose?: MascotPose
  /** Vương miện vàng như ở logo */
  crown?: boolean
}) {
  return (
    <svg
      className={`mascot mascot-${pose}${className ? ` ${className}` : ''}`}
      viewBox="0 0 120 120"
      width={size}
      height={size}
      style={{ overflow: 'visible', flex: 'none' }}
      aria-hidden="true"
      focusable="false"
    >
      {pose === 'jump' ? (
        <>
          {/* mặt nước và bọt khi cá heo nhảy lên */}
          <path d="M8 104 Q30 92 52 104 T96 104 T118 104 V116 H8 Z" fill="var(--water-1)" opacity=".85" />
          <path d="M14 110 Q34 100 54 110 T94 110 T116 110 V118 H14 Z" fill="var(--water-2)" opacity=".8" />
          <circle cx="24" cy="88" r="3" fill="var(--water-1)" />
          <circle cx="34" cy="78" r="2" fill="var(--water-1)" />
          <circle cx="16" cy="76" r="2" fill="var(--water-2)" />
          <g transform="rotate(-30 60 64) translate(2 -6)">
            <Dolphin pose={pose} crown={crown} />
          </g>
        </>
      ) : (
        <g transform="translate(0 10)">
          <Dolphin pose={pose} crown={crown} />
        </g>
      )}
    </svg>
  )
}
