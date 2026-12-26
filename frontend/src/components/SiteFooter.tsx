import { Link, useLocation } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { LEVEL_SECTIONS, levelAnchor } from '../lib/courses'
import { isAuthPage } from '../lib/routes'
import { SiteLogo } from './Logo'

/** Chân trang chung. Ẩn ở trang đăng nhập/đăng ký và lúc đang làm bài thi để không phân tâm. */
export function SiteFooter() {
  const { pathname } = useLocation()
  const { user } = useAuth()
  if (isAuthPage(pathname) || /^\/exams\/[^/]+\/take$/.test(pathname)) return null
  // Cột Học tập theo vai trò; khách thì mời đăng ký
  const links: [string, string][] = !user
    ? [
        ['/register', 'Đăng ký miễn phí'],
        ['/login', 'Đăng nhập'],
      ]
    : user.role === 'ADMIN'
      ? [['/manage', 'Quản lý khóa học']]
      : [
          ['/my-courses', 'Khóa học của tôi'],
          user.role === 'STUDENT' ? ['/exams', 'Kỳ thi'] : ['/manage', 'Soạn khóa học'],
        ]
  return (
    <footer className="site-footer">
      {/* Đáy biển: rong, san hô, sỏi vàng, vỏ sò, sao biển trên nền cát */}
      <svg className="sea-floor" viewBox="0 0 1440 180" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
        <g fill="none" stroke="var(--secondary)" strokeWidth="9" strokeLinecap="round" opacity=".85">
          <path d="M120 150 C100 120 140 100 118 66" />
          <path d="M150 150 C170 124 132 108 156 82" />
          <path d="M1290 150 C1270 118 1312 100 1288 60" />
          <path d="M1326 150 C1346 126 1306 112 1330 90" />
          <path d="M700 156 C686 134 714 122 698 100" />
        </g>
        <g fill="none" stroke="var(--coral)" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round">
          <path d="M330 150 V104 M330 124 L306 100 M330 116 L356 92 M306 100 V84 M356 92 V74" />
          <path d="M1080 150 V110 M1080 128 L1058 108 M1080 122 L1104 100 M1104 100 V84" />
        </g>
        <g fill="var(--gold)" opacity=".9">
          <circle cx="520" cy="126" r="16" />
          <circle cx="544" cy="134" r="11" />
          <circle cx="900" cy="130" r="13" />
        </g>
        <path d="M0 140 Q180 108 360 136 T720 134 T1080 138 T1440 128 V180 H0 Z" fill="var(--sand)" />
        <path d="M0 160 Q240 140 480 158 T960 156 T1440 152 V180 H0 Z" fill="var(--gold)" opacity=".22" />
        <g stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round">
          <path d="M228 158 C228 142 256 142 256 158 Z" fill="var(--pearl)" />
          <path d="M242 158 V146 M235 158 L233 148 M249 158 L251 148" fill="none" />
          <path d="M1180 162 C1180 148 1204 148 1204 162 Z" fill="#f9a8b8" />
          <path d="M1192 162 V151 M1186 162 L1185 153 M1198 162 L1199 153" fill="none" />
        </g>
        <path d="M800 150 l4 9 10 1 -8 6 3 10 -9 -6 -9 6 3 -10 -8 -6 10 -1 z" fill="var(--coral)" stroke="var(--ink)" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
      <div className="site-footer-grid">
        <div className="site-footer-brand">
          <Link to="/" aria-label="QuizAce, trang chủ" className="brand">
            <SiteLogo size={48} slogan />
          </Link>
          <p>
            Nền tảng ôn thi trực tuyến cho học sinh THCS và THPT: học bài giảng, luyện câu hỏi, thi thử và nhờ AI giải
            thích.
          </p>
        </div>
        <nav aria-label="Khóa học">
          <h2>Khóa học</h2>
          <ul>
            {LEVEL_SECTIONS.map((s) => (
              <li key={s.title}>
                <Link to={`/courses#${levelAnchor(s.level)}`}>{s.title}</Link>
              </li>
            ))}
            <li>
              <Link to="/paths">Lộ trình học</Link>
            </li>
          </ul>
        </nav>
        <nav aria-label="Học tập">
          <h2>Học tập</h2>
          <ul>
            {links.map(([to, label]) => (
              <li key={to}>
                <Link to={to}>{label}</Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <p className="site-footer-bottom">© {new Date().getFullYear()} QuizAce · Vương quốc Cá Heo · Đồ án hệ thống ôn thi trực tuyến</p>
    </footer>
  )
}
