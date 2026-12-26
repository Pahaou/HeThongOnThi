import type { CSSProperties } from 'react'
import { Mascot } from '../Mascot'

const COPY = {
  login: {
    title: 'Bến cảng chào bạn trở lại Vương quốc Cá Heo',
  },
  register: {
    title: 'Ghé bến cảng, nhận vé vào Vương quốc Cá Heo',
  },
}

/** Nửa trái trang đăng nhập/đăng ký: trời biển, cá heo vẫy chào trên mặt sóng (theo thiết kế Vương quốc Cá Heo) */
export function AuthHero({ variant }: { variant: keyof typeof COPY }) {
  const copy = COPY[variant]
  return (
    <section className="auth-hero">
      <h2 className="auth-hero-title">{copy.title}</h2>
      <Mascot size={220} pose="wave" className="auth-dolphin mascot-wave" />
      <div className="auth-sea">
        {/* Ba lớp sóng trôi trên nền biển sâu */}
        <div className="ocean-waves" style={{ '--wave-h': '90px' } as CSSProperties} aria-hidden="true">
          {['w1', 'w2', 'w3'].map((w) => (
            <svg key={w} className={w} viewBox="0 0 2400 90" preserveAspectRatio="none">
              <path d="M0 40 Q150 6 300 40 T600 40 T900 40 T1200 40 T1500 40 T1800 40 T2100 40 T2400 40 V90 H0 Z" fill="var(--deep)" />
            </svg>
          ))}
        </div>
      </div>
      <div className="auth-sea-deep" />
    </section>
  )
}
