import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router'
import { useAuth } from './auth/auth-context'
import { AuthProvider } from './auth/AuthProvider'
import { RequireAuth } from './auth/RequireAuth'
import { CatalogPage } from './pages/CatalogPage'
import { LoginPage } from './pages/LoginPage'
import { RegisterPage } from './pages/RegisterPage'
import { ChevronDown, Menu, X } from 'lucide-react'
import { ROLE_LABEL, type User } from './lib/api'

// Trang ngoài luồng xem khóa học tải khi cần, để gói JS ban đầu nhỏ
// Trợ lý AI kéo theo react-markdown: tải riêng sau trang chính
const AiChatWidget = lazy(() => import('./components/AiChatWidget').then((m) => ({ default: m.AiChatWidget })))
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
const StatsPage = lazy(() => import('./pages/StatsPage').then((m) => ({ default: m.StatsPage })))
const WrongNotebookPage = lazy(() =>
  import('./pages/WrongNotebookPage').then((m) => ({
    default: m.WrongNotebookPage,
  })),
)

// Trang đăng nhập/đăng ký tự vẽ bố cục toàn màn hình, không dùng header/khung chung
function useFullScreenPage() {
  const { pathname } = useLocation()
  return pathname === '/login' || pathname === '/register'
}

function Main({ children }: { children: ReactNode }) {
  // Trang chủ giữ header nhưng các section tràn hết chiều ngang
  const fullBleed = useLocation().pathname === '/'
  return <main className={useFullScreenPage() || fullBleed ? undefined : 'container'}>{children}</main>
}

// Chỗ giữ cho trang chủ: cùng chiều cao hero và lề, để chờ phiên hay chờ tải chunk đều không làm bố cục nhảy
const homePlaceholder = (
  <section className="landing-hero">
    <div className="landing-wrap">
      <p className="muted">Đang tải...</p>
    </div>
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

function Header() {
  const fullScreen = useFullScreenPage()
  const { user, loading, logout } = useAuth()
  const isAdmin = user?.role === 'ADMIN'
  // Màn hẹp: menu thu gọn sau nút ☰, chuyển trang thì tự đóng
  const [open, setOpen] = useState(false)
  const location = useLocation()
  useEffect(() => setOpen(false), [location.pathname])
  if (fullScreen) return null
  return (
    <header className="topbar">
      <Link to="/" className="brand" aria-label="HTON, trang chủ">
        HT<span className="brand-bubble" aria-hidden="true" />N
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
          <NavLink to="/courses" end>
            Khóa học
          </NavLink>
        )}
        {!isAdmin && <NavLink to="/paths">Lộ trình</NavLink>}
        {/* Nhóm phụ thuộc đăng nhập: chỉ vẽ khi đã biết phiên, ở mép phải, để link cố định không bị đẩy đi */}
        {!loading && (
          <div className="nav-account">
            {user && !isAdmin && <NavLink to="/my-courses">Khóa học của tôi</NavLink>}
            {user?.role === 'STUDENT' && <NavLink to="/exams">Kỳ thi</NavLink>}
            {user?.role === 'INSTRUCTOR' && <NavLink to="/manage">Soạn khóa học</NavLink>}
            {isAdmin && <NavLink to="/admin/users">Người dùng</NavLink>}
            {isAdmin && (
              <NavLink to="/manage" end>
                Quản lý khóa học
              </NavLink>
            )}
            {isAdmin && <NavLink to="/manage/paths">Quản lý lộ trình</NavLink>}
            {user ? (
              <AccountMenu user={user} onLogout={() => void logout()} />
            ) : (
              <>
                <NavLink to="/login">Đăng nhập</NavLink>
                <NavLink to="/register">Đăng ký</NavLink>
              </>
            )}
          </div>
        )}
      </nav>
    </header>
  )
}

// Bấm tên ở thanh menu: khung nhỏ hiện họ tên, email, vai trò và nút đăng xuất
function AccountMenu({ user, onLogout }: { user: User; onLogout: () => void }) {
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
        {user.fullName} <ChevronDown size={16} aria-hidden="true" />
      </button>
      {open && (
        <div id="account-pop" className="account-pop">
          <strong>{user.fullName}</strong>
          <span className="muted">{user.email}</span>
          <span className="muted">Vai trò: {ROLE_LABEL[user.role]}</span>
          <button className="link" onClick={onLogout}>
            Đăng xuất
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
        <Header />
        <Main>
          <Suspense fallback={<p className="muted">Đang tải...</p>}>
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
              <Route path="*" element={<p className="muted">Không tìm thấy trang.</p>} />
            </Routes>
          </Suspense>
        </Main>
        <Suspense fallback={null}>
          <AiChatWidget />
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
