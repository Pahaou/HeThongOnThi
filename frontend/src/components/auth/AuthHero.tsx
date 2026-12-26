import { Link } from 'react-router'
import { Mascot } from '../Mascot'
import { SiteLogo } from '../Logo'

const COPY = {
  login: {
    title: 'Bến cảng chào bạn trở lại Vương quốc Cá Heo',
    desc: 'Tiến độ khóa học, lịch sử điểm và sổ câu sai của bạn vẫn còn nguyên.',
  },
  register: {
    title: 'Ghé bến cảng, nhận vé vào Vương quốc Cá Heo',
    desc: 'Tạo tài khoản miễn phí để học theo khóa, luyện đề, thi thử và hỏi cá heo AI.',
  },
}

/** Nửa trái trang đăng nhập/đăng ký: trời biển, cá heo vẫy chào trên mặt sóng (theo thiết kế Vương quốc Cá Heo) */
export function AuthHero({ variant }: { variant: keyof typeof COPY }) {
  const copy = COPY[variant]
  return (
    <section className="auth-hero">
      <Link to="/" className="auth-brand" aria-label="QuizAce, trang chủ">
        <SiteLogo size={44} />
      </Link>

      <div className="auth-hero-copy">
        <h2>{copy.title}</h2>
        <p className="auth-hero-desc">{copy.desc}</p>
      </div>

      <div className="auth-art-wrap">
        <Mascot size={220} pose="wave" className="auth-dolphin" />
      </div>

      {/* Ba lớp sóng trôi ở đáy */}
      <div className="ocean-waves" aria-hidden="true">
        {['w1', 'w2', 'w3'].map((w) => (
          <svg key={w} className={w} viewBox="0 0 2400 90" preserveAspectRatio="none">
            <path d="M0 40 Q150 6 300 40 T600 40 T900 40 T1200 40 T1500 40 T1800 40 T2100 40 T2400 40 V90 H0 Z" />
          </svg>
        ))}
      </div>
    </section>
  )
}
