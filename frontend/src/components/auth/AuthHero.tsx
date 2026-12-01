// Các mốc trên con đường lên đỉnh, khớp với luồng học trong app
const MILESTONES = [
  { x: 175, y: 282, label: 'Luyện đề', lx: 190, ly: 270 },
  { x: 250, y: 232, label: 'Thi thử', lx: 265, ly: 220 },
  { x: 275, y: 165, label: 'Ôn lỗi sai', lx: 166, ly: 153 },
  { x: 300, y: 94, label: 'Về đích', lx: 316, ly: 84 },
]

function Pill({ x, y, text }: { x: number; y: number; text: string }) {
  const w = text.length * 7 + 22
  return (
    <g>
      <rect x={x} y={y} width={w} height={24} rx={12} fill="#fff" stroke="#EBD3DE" />
      <text x={x + w / 2} y={y + 16} textAnchor="middle" fontSize="12" fontWeight="600" fill="#1F2430">
        {text}
      </text>
    </g>
  )
}

function ChatBubble({ x, y, fill }: { x: number; y: number; fill: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect width="48" height="30" rx="10" fill={fill} stroke="#EBD3DE" />
      <path d="M12 30 L10 40 L22 30 Z" fill={fill} />
      {[14, 24, 34].map((cx) => (
        <circle key={cx} cx={cx} cy="15" r="3" fill="#B8336B" opacity="0.55" />
      ))}
    </g>
  )
}

const COPY = {
  login: {
    eyebrow: 'Chào mừng trở lại',
    lead: 'Tiếp tục ',
    em: 'từ đúng chỗ bạn đã dừng.',
    desc: 'Tiến độ khóa học, lịch sử điểm và sổ câu sai của bạn vẫn còn nguyên. Còn vài chặng nữa là tới đích.',
  },
  register: {
    eyebrow: 'Bắt đầu hành trình',
    lead: 'Mỗi chặng ôn, ',
    em: 'một bước gần đích hơn.',
    desc: 'Tạo tài khoản miễn phí để học theo khóa, luyện đề, thi thử và hỏi trợ lý AI bất cứ lúc nào.',
  },
}

export function AuthHero({ variant }: { variant: keyof typeof COPY }) {
  const copy = COPY[variant]
  return (
    <section className="auth-hero">
      <svg className="auth-hero-art" viewBox="0 0 480 340" role="img" aria-label="Con đường lên đỉnh núi qua các mốc Luyện đề, Thi thử, Ôn lỗi sai, Về đích">
        <circle cx="380" cy="86" r="38" fill="#F6D6E3" />
        <polygon points="20,320 160,150 300,320" fill="#F3DDE7" />
        <polygon points="200,320 390,140 480,260 480,320" fill="#D6EEF0" />
        <polygon points="110,320 300,90 470,320" fill="#BFE3E6" />
        <rect x="0" y="312" width="480" height="28" fill="#D6EEF0" />
        <line x1="300" y1="92" x2="300" y2="48" stroke="#1C7079" strokeWidth="3" strokeLinecap="round" />
        <path d="M300 48 L330 57 L300 66 Z" fill="#1C7079" />
        <path
          d="M110 330 C150 318 200 305 175 282 S230 245 250 232 S300 190 275 165"
          fill="none"
          stroke="#B8336B"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M275 165 C258 140 300 125 300 94"
          fill="none"
          stroke="#B8336B"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray="2 9"
        />
        {MILESTONES.map((m) => (
          <g key={m.label}>
            <circle cx={m.x} cy={m.y} r="7" fill="#fff" stroke="#B8336B" strokeWidth="3" />
            <Pill x={m.lx} y={m.ly} text={m.label} />
          </g>
        ))}
        <ChatBubble x={40} y={60} fill="#fff" />
        <ChatBubble x={400} y={170} fill="#FDF7FA" />
      </svg>

      <div className="auth-hero-copy">
        <p className="auth-eyebrow">{copy.eyebrow}</p>
        <h2>
          {copy.lead}
          <em>{copy.em}</em>
        </h2>
        <p className="auth-hero-desc">{copy.desc}</p>
        <ul className="auth-hero-points">
          <li className="dot-primary">Tiến độ khóa học</li>
          <li className="dot-secondary">Lịch sử điểm</li>
          <li className="dot-muted">Sổ câu sai</li>
        </ul>
      </div>
    </section>
  )
}
