import { Avatar } from './components/Avatar'
import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router'
import { useAuth } from './auth/auth-context'
import { SignupPopup } from './components/SignupPopup'
import { AuthProvider } from './auth/AuthProvider'
import { RequireAuth } from './auth/RequireAuth'
import { CatalogPage } from './pages/CatalogPage'
import { LoginPage } from './pages/LoginPage'
import { RegisterPage } from './pages/RegisterPage'
import {
  BookOpen,
  ChevronDown,
  ClipboardCheck,
  GraduationCap,
  Inbox,
  Library,
  LogOut,
  Mail,
  Map,
  Palette,
  Menu,
  PencilLine,
  Route as RouteIcon,
  UserRound,
  Users,
  Waves,
  X,
  type LucideIcon,
} from 'lucide-react'
import { ROLE_LABEL, type User } from './lib/api'
import { SiteLogo } from './components/Logo'
import { CoursesMenu } from './components/CoursesMenu'
import { Ocean } from './ocean/Ocean'
import { setEffects, useEffectsOn } from './ocean/settings'
import { SeaState } from './components/SeaState'
import { GradePrompt } from './components/GradePrompt'
import { Mascot } from './components/Mascot'
import { WelcomePopup } from './components/WelcomePopup'
import { NotificationBell } from './components/NotificationBell'
import { StreakBanner, StreakFlame } from './components/streak/Streak'
import { StreakProvider } from './components/streak/StreakProvider'
import { useInboxUnread } from './lib/incidents'
import { isAuthPage } from './lib/routes'
import { SiteProvider } from './site/SiteProvider'

// Trang ngoài luồng xem khóa học tải khi cần, để gói JS ban đầu nhỏ
// Trợ lý AI kéo theo react-markdown: tải riêng sau trang chính
const AiChatWidget = lazy(() => import('./components/AiChatWidget').then((m) => ({ default: m.AiChatWidget })))
const AdminSitePage = lazy(() => import('./pages/AdminSitePage').then((m) => ({ default: m.AdminSitePage })))
const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage })))
const CourseDetailPage = lazy(() =>
  import('./pages/CourseDetailPage').then((m) => ({
    default: m.CourseDetailPage,
  })),
)
const LandingPage = lazy(() => import('./pages/LandingPage').then((m) => ({ default: m.LandingPage })))
const LessonPage = lazy(() => import('./pages/LessonPage').then((m) => ({ default: m.LessonPage })))
const BlueprintsPage = lazy(() =>
  import('./pages/manage/BlueprintsPage').then((m) => ({
    default: m.BlueprintsPage,
  })),
)
const CourseEditorPage = lazy(() =>
  import('./pages/manage/CourseEditorPage').then((m) => ({
    default: m.CourseEditorPage,
  })),
)
const NewCoursePage = lazy(() =>
  import('./pages/manage/NewCoursePage').then((m) => ({
    default: m.NewCoursePage,
  })),
)
const InboxPage = lazy(() => import('./pages/InboxPage').then((m) => ({ default: m.InboxPage })))
const ManageCoursesPage = lazy(() =>
  import('./pages/manage/ManageCoursesPage').then((m) => ({
    default: m.ManageCoursesPage,
  })),
)
const ManagePathsPage = lazy(() =>
  import('./pages/manage/ManagePathsPage').then((m) => ({
    default: m.ManagePathsPage,
  })),
)
const PathEditorPage = lazy(() =>
  import('./pages/manage/PathEditorPage').then((m) => ({
    default: m.PathEditorPage,
  })),
)
const QuestionBankPage = lazy(() =>
  import('./pages/manage/QuestionBankPage').then((m) => ({
    default: m.QuestionBankPage,
  })),
)
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })))
const MyCoursesPage = lazy(() => import('./pages/MyCoursesPage').then((m) => ({ default: m.MyCoursesPage })))
const PathDetailPage = lazy(() => import('./pages/PathDetailPage').then((m) => ({ default: m.PathDetailPage })))
const PathsPage = lazy(() => import('./pages/PathsPage').then((m) => ({ default: m.PathsPage })))
const PracticeHomePage = lazy(() =>
  import('./pages/PracticeHomePage').then((m) => ({
    default: m.PracticeHomePage,
  })),
)
const PersonalSetsPage = lazy(() =>
  import('./pages/PersonalSetsPage').then((m) => ({
    default: m.PersonalSetsPage,
  })),
)
const PracticePage = lazy(() => import('./pages/PracticePage').then((m) => ({ default: m.PracticePage })))
const AdaptivePage = lazy(() => import('./pages/AdaptivePage').then((m) => ({ default: m.AdaptivePage })))
const ExamTakePage = lazy(() => import('./pages/ExamTakePage').then((m) => ({ default: m.ExamTakePage })))
const MyExamsPage = lazy(() => import('./pages/MyExamsPage').then((m) => ({ default: m.MyExamsPage })))
const ExamDetailPage = lazy(() =>
  import('./pages/manage/ExamDetailPage').then((m) => ({
    default: m.ExamDetailPage,
  })),
)
const ManageExamsPage = lazy(() =>
  import('./pages/manage/ManageExamsPage').then((m) => ({
    default: m.ManageExamsPage,
  })),
)
const ProctorPage = lazy(() =>
  import('./pages/manage/ProctorPage').then((m) => ({
    default: m.ProctorPage,
  })),
)
const StreakPage = lazy(() => import('./pages/StreakPage').then((m) => ({ default: m.StreakPage })))
const StatsPage = lazy(() => import('./pages/StatsPage').then((m) => ({ default: m.StatsPage })))
const WrongNotebookPage = lazy(() =>
  import('./pages/WrongNotebookPage').then((m) => ({
    default: m.WrongNotebookPage,
  })),
)

// Trang đăng nhập/đăng ký tự vẽ bố cục toàn màn hình, không dùng header/khung chung
function useFullScreenPage() {
  return isAuthPage(useLocation().pathname)
}

function Main({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const full = useFullScreenPage()
  const ref = useRef<HTMLElement>(null)
  // khung trang là vùng cuộn: đổi trang thì về đầu
  useEffect(() => {
    ref.current?.scrollTo(0, 0)
  }, [pathname])
  // Trang chủ giữ header nhưng các section tràn hết chiều ngang
  return (
    <main ref={ref} className={full ? undefined : pathname === '/' ? 'container landing-main' : 'container'}>
      {children}
    </main>
  )
}

// Chỗ giữ cho trang chủ: cùng chiều cao hero và lề, để chờ phiên hay chờ tải chunk đều không làm bố cục nhảy
const homePlaceholder = (
  <section className="landing-hero">
    <SeaState />
  </section>
)

// Chỉ khách thấy trang giới thiệu; người đã đăng nhập đi thẳng tới trang việc của vai trò
function HomePage() {
  const { user, loading } = useAuth()
  if (loading) return homePlaceholder
  if (!user)
    return (
      <Suspense fallback={homePlaceholder}>
        <LandingPage />
      </Suspense>
    )
  return <Navigate to={user.role === 'ADMIN' ? '/admin/users' : '/courses'} replace />
}

function EffectsToggle() {
  const on = useEffectsOn()
  return (
    <button type="button" className="secondary effects-toggle" aria-pressed={on} onClick={() => setEffects(!on)}>
      <Waves size={18} aria-hidden="true" />
      <span>{on ? 'Tắt hiệu ứng' : 'Bật hiệu ứng'}</span>
    </button>
  )
}

function Header() {
  const fullScreen = useFullScreenPage()
  const { user, loading, logout } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  const unread = useInboxUnread(!!user)
  // Màn hẹp: menu thu gọn sau nút ☰, chuyển trang thì tự đóng
  const [open, setOpen] = useState(false)
  const location = useLocation()
  useEffect(() => setOpen(false), [location.pathname])
  if (fullScreen) return null
  return (
    <header className="topbar">
      <Link to="/" className="brand" aria-label="QuizAce, trang chủ">
        <SiteLogo size={40} slogan />
      </Link>
      <button
        className="menu-toggle"
        aria-expanded={open}
        aria-controls="main-nav"
        aria-label={open ? 'Đóng menu' : 'Mở menu'}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? <X size={20} /> : <Menu size={20} />}
      </button>
      <nav id="main-nav" className={open ? 'open' : undefined}>
        {/* Admin chỉ quản lý người dùng, khóa học và lộ trình nên không có menu học tập */}
        {!isAdmin && (
          <CoursesMenu>
            <NavItem to="/courses" end icon={BookOpen} color="#0ea5e9" label="Khóa học" />
          </CoursesMenu>
        )}
        {!isAdmin && <NavItem to="/paths" icon={RouteIcon} color="#14b8a6" label="Lộ trình" />}
        {/* Nhóm phụ thuộc đăng nhập: chỉ vẽ khi đã biết phiên, ở mép phải, để link cố định không bị đẩy đi */}
        {!loading && (
          <div className="nav-account">
            {user && !isAdmin && (
              <NavItem to="/my-courses" icon={GraduationCap} color="#a78bfa" label="Khóa học của tôi" />
            )}
            {user?.role === 'STUDENT' && <NavItem to="/exams" icon={ClipboardCheck} color="#ff7f50" label="Kỳ thi" />}
            {user?.role === 'INSTRUCTOR' && (
              <NavItem to="/manage" icon={PencilLine} color="#ff7f50" label="Soạn khóa học" />
            )}
            {isAdmin && <NavItem to="/admin/users" icon={Users} color="#0ea5e9" label="Người dùng" />}
            {isAdmin && <NavItem to="/manage" end icon={Library} color="#ff7f50" label="Quản lý khóa học" />}
            {isAdmin && <NavItem to="/manage/paths" icon={Map} color="#14b8a6" label="Quản lý lộ trình" />}
            {isAdmin && <NavItem to="/inbox" icon={Inbox} color="#ef4444" label="Hộp thư & Báo cáo" count={unread} />}
            {isAdmin && <NavItem to="/admin/site" icon={Palette} color="#e65c00" label="Giao diện" />}
            {/* Admin không có chuông: việc cần xử lý nằm trong Hộp thư & Báo cáo */}
            {user && !isAdmin && <NotificationBell />}
            <StreakFlame />
            {user ? (
              <AccountMenu user={user} unread={unread} onLogout={() => void logout()} />
            ) : (
              <>
                <Link to="/login" className="button secondary sm">
                  Đăng nhập
                </Link>
                <Link to="/register" className="button sm nav-cta">
                  Đăng ký
                </Link>
              </>
            )}
          </div>
        )}
        <div className="nav-dolphin" aria-hidden="true">
          <Mascot pose="jump" crown />
        </div>
        <EffectsToggle />
      </nav>
      <p className="copyright">© {new Date().getFullYear()} QuizAce · Vương quốc Cá Heo</p>
    </header>
  )
}

// Mục menu: icon màu riêng; đang chọn thì thành viên thuốc tô màu đó
function NavItem(props: { to: string; end?: boolean; icon: LucideIcon; color: string; label: string; count?: number }) {
  const Icon = props.icon
  return (
    <NavLink to={props.to} end={props.end} className="nav-item" style={{ '--nav-c': props.color } as CSSProperties}>
      <span className="bell-icon">
        <Icon size={20} strokeWidth={2.5} aria-hidden="true" />
        {!!props.count && <span className="bell-count">{props.count > 99 ? '99+' : props.count}</span>}
      </span>
      {props.label}
      {!!props.count && <span className="sr-only">, {props.count} tin chưa đọc</span>}
    </NavLink>
  )
}

// Bấm tên ở thanh menu: khung nhỏ hiện họ tên, email, vai trò và nút đăng xuất
function AccountMenu({ user, unread, onLogout }: { user: User; unread: number; onLogout: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const location = useLocation()
  useEffect(() => setOpen(false), [location.pathname])
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div className="account-menu" ref={ref}>
      <button
        className="account-trigger"
        aria-expanded={open}
        aria-controls="account-pop"
        onClick={() => setOpen((v) => !v)}
      >
        <Avatar user={user} />
        <span className="account-name">{user.fullName}</span>
        <ChevronDown size={18} strokeWidth={2.5} className="chevron" aria-hidden="true" />
      </button>
      {open && (
        <div id="account-pop" className="account-pop">
          <div className="account-head">
            <Avatar user={user} large />
            <div>
              <strong>{user.fullName}</strong>
              <span className={`role-chip role-${user.role.toLowerCase()}`}>{ROLE_LABEL[user.role]}</span>
            </div>
          </div>
          <div className="account-row">
            <Mail size={18} aria-hidden="true" />
            <span>{user.email}</span>
          </div>
          <Link className="account-row account-link" to="/account">
            <UserRound size={18} aria-hidden="true" />
            <span>Thông tin cá nhân{user.role === 'STUDENT' && user.grade ? ` · Lớp ${user.grade}` : ''}</span>
          </Link>
          {user.role !== 'ADMIN' && (
            <Link className="account-row account-link" to="/inbox">
              <Inbox size={18} aria-hidden="true" />
              <span>Hộp thư, báo lỗi{unread > 0 && ` (${unread} tin mới)`}</span>
            </Link>
          )}
          <button className="account-logout" onClick={onLogout}>
            <LogOut size={18} strokeWidth={2.5} aria-hidden="true" /> Đăng xuất
          </button>
        </div>
      )}
    </div>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <SiteProvider>
        <StreakProvider>
        <div className="app">
        <Header />
        <div className="stage">
        <Ocean />
        <Main>
          <StreakBanner />
          <Suspense fallback={<SeaState />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/courses" element={<CatalogPage />} />
              <Route path="/courses/:slug" element={<CourseDetailPage />} />
              <Route path="/paths" element={<PathsPage />} />
              <Route path="/gioi-thieu" element={<Navigate to="/" replace />} />
              <Route path="/paths/:slug" element={<PathDetailPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route
                path="/learn/:slug/:lessonId"
                element={
                  <RequireAuth>
                    <LessonPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/courses/:slug/practice"
                element={
                  <RequireAuth roles={['STUDENT', 'INSTRUCTOR']}>
                    <PracticeHomePage />
                  </RequireAuth>
                }
              />
              <Route
                path="/courses/:slug/adaptive"
                element={
                  <RequireAuth roles={['STUDENT', 'INSTRUCTOR']}>
                    <AdaptivePage />
                  </RequireAuth>
                }
              />
              <Route
                path="/courses/:slug/personal"
                element={
                  <RequireAuth roles={['STUDENT', 'INSTRUCTOR']}>
                    <PersonalSetsPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/courses/:slug/stats"
                element={
                  <RequireAuth roles={['STUDENT', 'INSTRUCTOR']}>
                    <StatsPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/courses/:slug/wrong"
                element={
                  <RequireAuth roles={['STUDENT', 'INSTRUCTOR']}>
                    <WrongNotebookPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/practice/:id"
                element={
                  <RequireAuth roles={['STUDENT', 'INSTRUCTOR']}>
                    <PracticePage />
                  </RequireAuth>
                }
              />
              <Route
                path="/exams"
                element={
                  <RequireAuth roles={['STUDENT']}>
                    <MyExamsPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/exams/:id/take"
                element={
                  <RequireAuth roles={['STUDENT']}>
                    <ExamTakePage />
                  </RequireAuth>
                }
              />
              <Route
                path="/streak"
                element={
                  <RequireAuth roles={['STUDENT']}>
                    <StreakPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/account"
                element={
                  <RequireAuth>
                    <ProfilePage />
                  </RequireAuth>
                }
              />
              <Route
                path="/my-courses"
                element={
                  <RequireAuth roles={['STUDENT', 'INSTRUCTOR']}>
                    <MyCoursesPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/manage"
                element={
                  <RequireAuth roles={['INSTRUCTOR', 'ADMIN']}>
                    <ManageCoursesPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/manage/courses/:id"
                element={
                  <RequireAuth roles={['INSTRUCTOR']}>
                    <CourseEditorPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/manage/courses/:id/questions"
                element={
                  <RequireAuth roles={['INSTRUCTOR']}>
                    <QuestionBankPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/manage/courses/:id/blueprints"
                element={
                  <RequireAuth roles={['INSTRUCTOR']}>
                    <BlueprintsPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/manage/courses/:id/exams"
                element={
                  <RequireAuth roles={['INSTRUCTOR']}>
                    <ManageExamsPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/manage/exams/:id/proctor"
                element={
                  <RequireAuth roles={['INSTRUCTOR']}>
                    <ProctorPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/manage/exams/:id"
                element={
                  <RequireAuth roles={['INSTRUCTOR']}>
                    <ExamDetailPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/manage/paths"
                element={
                  <RequireAuth roles={['INSTRUCTOR', 'ADMIN']}>
                    <ManagePathsPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/manage/paths/:id"
                element={
                  <RequireAuth roles={['INSTRUCTOR']}>
                    <PathEditorPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/admin/users"
                element={
                  <RequireAuth roles={['ADMIN']}>
                    <AdminUsersPage />
                  </RequireAuth>
                }
              />
              <Route
                path="/inbox/:id?"
                element={
                  <RequireAuth>
                    <InboxPage />
                  </RequireAuth>
                }
              />
              <Route path="/admin/incidents" element={<Navigate to="/inbox?tab=su-co" replace />} />
              <Route
                path="/manage/courses/new"
                element={
                  <RequireAuth roles={['INSTRUCTOR']}>
                    <NewCoursePage />
                  </RequireAuth>
                }
              />
              <Route
                path="/admin/site"
                element={
                  <RequireAuth roles={['ADMIN']}>
                    <AdminSitePage />
                  </RequireAuth>
                }
              />
              <Route path="*" element={<p className="muted">Không tìm thấy trang.</p>} />
            </Routes>
          </Suspense>
        </Main>
        </div>
        </div>
        <Suspense fallback={null}>
          <AiChatWidget />
        </Suspense>
        <SignupPopup />
        <WelcomePopup />
        <GradePrompt />
        </StreakProvider>
        </SiteProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
