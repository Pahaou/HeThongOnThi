import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import { BookOpen, Sparkles, Timer, Trophy, type LucideIcon } from 'lucide-react'
import { Mascot } from '../Mascot'
import { SiteLogo } from '../Logo'

// Hình minh họa: một cột phiếu trả lời mà mỗi câu là một chặng học, các chặng đã qua được tô kín
const STEPS = [
  { label: 'Học bài theo chương', done: true, color: '#0ea5e9' },
  { label: 'Luyện đề theo chủ đề', done: true, color: '#14b8a6' },
  { label: 'Thi thử có giờ', done: true, color: '#ff7f50' },
  { label: 'Ôn lại câu sai', done: false, color: '#a78bfa' },
  { label: 'Thi chính thức', done: false, color: '#e5484d' },
]

// Sticker trang trí quanh tờ phiếu: [icon, màu, vị trí, góc nghiêng]
const STICKERS: [LucideIcon, string, CSSProperties, number][] = [
  [BookOpen, '#0ea5e9', { top: '4%', left: '6%' }, -10],
  [Timer, '#ff7f50', { bottom: '8%', left: '2%' }, 6],
  [Trophy, '#fbbf24', { bottom: '2%', right: '6%' }, -8],
  [Sparkles, '#a78bfa', { top: '44%', right: '-2%' }, 12],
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
      <Link to="/" className="auth-brand" aria-label="QuizAce, trang chủ">
        <SiteLogo size={44} />
      </Link>

      <div className="auth-art-wrap">
        {/* Cá heo nhảy lên khỏi mặt phiếu, kèm vài bong bóng */}
        <Mascot size={170} className="auth-dolphin" />
        <span className="auth-bubbles" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        {STICKERS.map(([Icon, color, pos, rot], i) => (
          <span
            key={i}
            className="auth-sticker"
            style={{ ...pos, '--c': color, '--r': `${rot}deg`, animationDelay: `${i * 0.6}s` } as CSSProperties}
            aria-hidden="true"
          >
            <Icon size={28} strokeWidth={2.5} />
          </span>
        ))}
        <svg
          className="auth-hero-art"
          viewBox="0 0 420 360"
          role="img"
          aria-label={`Lộ trình học: ${STEPS.map((s) => `${s.label}${s.done ? ' (đã xong)' : ''}`).join(', ')}`}
        >
          {/* Tờ phiếu */}
          <g transform="rotate(-4 210 180)">
            <rect x="40" y="22" width="340" height="328" rx="22" className="auth-sheet-shadow" />
            <rect x="40" y="16" width="340" height="328" rx="22" className="auth-sheet" />
            <rect x="64" y="40" width="180" height="12" rx="6" className="auth-sheet-ink" />
            <line x1="64" y1="66" x2="356" y2="66" className="auth-sheet-rule" />
            {/* Nét chì nối các chặng đã qua */}
            <path d="M92 104 L92 288" className="auth-path" />
            <path d="M92 104 L92 196" className="auth-path done" />
            {STEPS.map((s, i) => {
              const y = 104 + i * 46
              return (
                <g key={s.label} style={{ '--c': s.color } as CSSProperties}>
                  <circle cx="92" cy={y} r="16" className={s.done ? 'auth-bubble done' : 'auth-bubble'} />
                  {s.done && <path d={`M84 ${y} l5 5 l10 -10`} className="auth-tick" />}
                  <text x="124" y={y + 6} className="auth-step">
                    {s.label}
                  </text>
                </g>
              )
            })}
          </g>
        </svg>
      </div>

      {/* Sóng biển ở đáy */}
      <svg className="auth-waves" viewBox="0 0 1200 120" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 60 C150 20 300 100 450 60 C600 20 750 100 900 60 C1050 20 1150 80 1200 60 V120 H0 Z" />
        <path d="M0 80 C200 50 350 110 600 80 C850 50 1000 110 1200 80 V120 H0 Z" />
      </svg>

      <div className="auth-hero-copy">
        <h2>{copy.title}</h2>
        <p className="auth-hero-desc">{copy.desc}</p>
      </div>
    </section>
  )
}
