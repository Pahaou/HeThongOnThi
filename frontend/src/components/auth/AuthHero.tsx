// Hình minh họa: một cột phiếu trả lời mà mỗi câu là một chặng học, các chặng đã qua được tô kín
const STEPS = [
  { label: 'Học bài theo chương', done: true },
  { label: 'Luyện đề theo chủ đề', done: true },
  { label: 'Thi thử có giờ', done: true },
  { label: 'Ôn lại câu sai', done: false },
  { label: 'Thi chính thức', done: false },
]

const COPY = {
  login: {
    title: 'Tiếp tục từ đúng chỗ bạn đã dừng.',
    desc: 'Tiến độ khóa học, lịch sử điểm và sổ câu sai của bạn vẫn còn nguyên.',
  },
  register: {
    title: 'Mỗi chặng ôn là một ô được tô.',
    desc: 'Tạo tài khoản miễn phí để học theo khóa, luyện đề, thi thử và hỏi trợ lý AI.',
  },
}

export function AuthHero({ variant }: { variant: keyof typeof COPY }) {
  const copy = COPY[variant]
  return (
    <section className="auth-hero">
      <svg
        className="auth-hero-art"
        viewBox="0 0 420 360"
        role="img"
        aria-label={`Lộ trình học: ${STEPS.map((s) => `${s.label}${s.done ? ' (đã xong)' : ''}`).join(', ')}`}
      >
        {/* Tờ phiếu */}
        <g transform="rotate(-4 210 180)">
          <rect x="40" y="16" width="340" height="328" rx="10" className="auth-sheet" />
          <rect x="64" y="40" width="180" height="12" rx="4" className="auth-sheet-ink" />
          <line x1="64" y1="66" x2="356" y2="66" className="auth-sheet-rule" />
          {/* Nét chì nối các chặng đã qua */}
          <path d="M92 104 L92 288" className="auth-path" />
          <path d="M92 104 L92 224" className="auth-path done" />
          {STEPS.map((s, i) => {
            const y = 104 + i * 46
            return (
              <g key={s.label}>
                <circle cx="92" cy={y} r="15" className={s.done ? 'auth-bubble done' : 'auth-bubble'} />
                <text x="124" y={y + 6} className="auth-step">
                  {s.label}
                </text>
              </g>
            )
          })}
        </g>
      </svg>

      <div className="auth-hero-copy">
        <h2>{copy.title}</h2>
        <p className="auth-hero-desc">{copy.desc}</p>
      </div>
    </section>
  )
}
