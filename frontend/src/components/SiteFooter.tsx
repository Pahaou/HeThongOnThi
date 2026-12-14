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
      <p className="site-footer-bottom">© {new Date().getFullYear()} QuizAce · Đồ án hệ thống ôn thi trực tuyến</p>
    </footer>
  )
}
