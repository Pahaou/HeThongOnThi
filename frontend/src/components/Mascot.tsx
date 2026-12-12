const INK = '#1e2235'
const BODY = '#6fa3e3'
const WATER = '#86c8f0'

// Linh vật của QuizAce: cá voi xanh viền đậm, mặt cười, phun nước ba giọt — theo logo (tự vẽ), quay sang phải.
export function Mascot({
  size = 48,
  className,
  cap = false,
}: {
  size?: number
  className?: string
  /** Đội mũ tốt nghiệp thay cho tia nước */
  cap?: boolean
}) {
  return (
    <svg
      className={className ? `mascot ${className}` : 'mascot'}
      viewBox="0 0 160 130"
      width={size}
      height={(size * 130) / 160}
      aria-hidden="true"
      focusable="false"
    >
      <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round">
        {/* đuôi vểnh hai thùy */}
        <path d="M38 80 C30 74 24 66 18 56 C10 60 8 70 13 77 C6 79 2 86 5 93 C16 95 28 90 40 84 Z" fill={BODY} />
        {/* thân: đầu tròn to bên phải, thon về đuôi */}
        <path
          d="M34 78 C46 66 56 46 84 38 C114 30 148 42 151 74 C153 96 136 110 110 111 C84 112 62 104 48 92 C42 87 38 83 34 78 Z"
          fill={BODY}
        />
      </g>
      {/* bụng sáng và vệt bóng trên lưng */}
      <path d="M50 93 C74 102 116 103 147 88 C141 104 126 111 110 111 C84 112 62 104 50 93 Z" fill="#c8e8f8" />
      <path d="M50 93 C74 102 116 103 147 88" fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" opacity=".5" />
      <ellipse cx="100" cy="47" rx="22" ry="6" transform="rotate(-12 100 47)" fill="#fff" opacity=".35" />
      {/* vây dưới bụng */}
      <path d="M86 106 C84 116 90 122 101 121 C99 115 97 109 95 106 Z" fill={BODY} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      {/* mặt: hai mắt chấm, má hồng, miệng cười */}
      <circle cx="112" cy="74" r="3.8" fill={INK} />
      <circle cx="138" cy="74" r="3.8" fill={INK} />
      <ellipse cx="106" cy="84" rx="5.5" ry="3.2" fill="#ffa3b5" />
      <ellipse cx="144" cy="84" rx="5.5" ry="3.2" fill="#ffa3b5" />
      <path d="M119 81 Q125 89 131 81" fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
      {cap ? (
        <g stroke={INK} strokeWidth="2" strokeLinejoin="round">
          {/* mũ tốt nghiệp: phần ôm đầu, mặt mũ, tua cam */}
          <path d="M100 42 L102 30 L130 30 L132 42 C122 46 110 46 100 42 Z" fill="#0d2c54" />
          <path d="M84 28 L116 16 L148 28 L116 40 Z" fill="#0d2c54" />
          <path d="M116 28 L140 32 L140 46" fill="none" stroke="#e65c00" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="140" cy="48" r="3.6" fill="#e65c00" stroke="none" />
          <circle cx="116" cy="28" r="2.6" fill="#e65c00" stroke="none" />
        </g>
      ) : (
        <g stroke={INK} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round">
          {/* tia nước: một giọt giữa, hai nhánh cong hai bên */}
          <path d="M112 34 C111 26 104 20 97 22" fill="none" stroke={INK} strokeWidth="7" />
          <path d="M112 34 C111 26 104 20 97 22" fill="none" stroke={WATER} strokeWidth="3" />
          <path d="M116 34 C117 26 124 20 131 22" fill="none" stroke={INK} strokeWidth="7" />
          <path d="M116 34 C117 26 124 20 131 22" fill="none" stroke={WATER} strokeWidth="3" />
          <circle cx="96" cy="23" r="4.5" fill={WATER} />
          <circle cx="132" cy="23" r="4.5" fill={WATER} />
          <path d="M114 30 C110 24 110 16 114 10 C118 16 118 24 114 30 Z" fill={WATER} />
        </g>
      )}
    </svg>
  )
}
