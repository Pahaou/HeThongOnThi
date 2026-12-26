import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { CourseCover } from '../components/CourseCover'
import { CourseOutline } from '../components/CourseOutline'
import { ProgressBar } from '../components/ProgressBar'
import { SystemError } from '../components/SystemError'
import { SeaState } from '../components/SeaState'
import { api } from '../lib/api'
import { CHAPTER_CHECK_COUNT, formatDuration, formatPrice, type CourseDetail, type ManageChapter } from '../lib/courses'
import { formatScore } from '../lib/practice'
import { FixedQuestionList } from './manage/ChapterQuestions'
import { subjectOf } from '../lib/subjects'
import { ArrowLeft, Award, BookOpen, Gauge, GraduationCap, LogIn, Play, ShoppingCart, Target } from 'lucide-react'

export function CourseDetailPage() {
  const { slug = '' } = useParams()
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const [course, setCourse] = useState<CourseDetail | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [enrolling, setEnrolling] = useState(false)
  // Chỉ admin: câu kiểm tra kèm đáp án, để xem trước khi duyệt
  const [checks, setChecks] = useState<Pick<ManageChapter, 'id' | 'title' | 'fixedQuestions'>[]>([])
  const adminCourseId = user?.role === 'ADMIN' ? course?.id : undefined
  useEffect(() => {
    if (!adminCourseId) return
    api<typeof checks>(`/manage/courses/${adminCourseId}/chapter-questions`)
      .then(setChecks)
      .catch(setError)
  }, [adminCourseId])
  // VNPay đưa về ?payment=return kèm vnp_ResponseCode. URL này không được tin để ghi danh,
  // chỉ dùng để hiện thông báo; kết quả thật do IPN cập nhật ở backend
  const [params] = useSearchParams()
  const code = params.get('vnp_ResponseCode')
  const payment = params.get('payment') === 'return' && code && code !== '00' ? 'failed' : params.get('payment')
  const [waitedOut, setWaitedOut] = useState(false)

  const load = useCallback(
    () =>
      api<CourseDetail>(`/courses/${slug}`)
        .then(setCourse)
        .catch(setError),
    [slug],
  )

  useEffect(() => {
    // Chờ khôi phục phiên xong để biết đã ghi danh chưa / có phải chủ khóa không
    if (!loading) void load()
  }, [load, loading, user])

  // Vừa trả tiền xong: IPN có thể đến chậm, hỏi lại tối đa 30 giây
  const paid = !!course?.enrollment
  useEffect(() => {
    if (payment !== 'return' || paid) return
    const started = Date.now()
    const timer = setInterval(() => {
      if (Date.now() - started >= 30_000) {
        clearInterval(timer)
        setWaitedOut(true)
      } else void load()
    }, 3000)
    return () => clearInterval(timer)
  }, [payment, paid, load])

  if (error) return <SystemError error={error} feature="PAYMENT" />
  if (!course) return <SeaState />

  const lessons = course.chapters.flatMap((c) => c.lessons)
  const total = lessons.reduce((s, l) => s + l.durationSec, 0)
  // Admin chỉ xem nội dung: bỏ cả ghi danh cũ (nếu có) khỏi tiến độ và ôn tập
  const enrollment = user?.role === 'ADMIN' ? null : course.enrollment
  const completed = new Set(enrollment?.completedLessonIds)
  // Học tiếp: bài mở gần nhất, nếu chưa có thì bài đầu tiên chưa hoàn thành
  const resume =
    lessons.find((l) => l.id === enrollment?.lastLessonId) ??
    lessons.find((l) => !completed.has(l.id)) ??
    lessons[0]

  async function checkout() {
    setEnrolling(true)
    setError(null)
    try {
      const { checkoutUrl } = await api<{ checkoutUrl: string }>(`/courses/${course!.id}/checkout`, { method: 'POST' })
      window.location.assign(checkoutUrl)
    } catch (e) {
      setError(e)
      setEnrolling(false)
    }
  }

  async function startFinalTest() {
    setEnrolling(true)
    setError(null)
    try {
      const attempt = await api<{ id: string }>(`/courses/${course!.id}/final-test`, { method: 'POST' })
      navigate(`/practice/${attempt.id}`)
    } catch (e) {
      setError(e)
      setEnrolling(false)
    }
  }

  async function enroll() {
    setEnrolling(true)
    setError(null)
    try {
      await api(`/courses/${course!.id}/enroll`, { method: 'POST' })
      if (lessons[0]) navigate(`/learn/${course!.slug}/${lessons[0].id}`)
      else await load()
    } catch (e) {
      setError(e)
      setEnrolling(false)
    }
  }

  let action = null
  if (lessons.length > 0) {
    if (!user) {
      action = (
        <Link className="button ok" to="/login" state={{ from: `/courses/${course.slug}` }}><LogIn size={18} aria-hidden="true" /> Đăng nhập để ghi danh</Link>
      )
    } else if (user.role === 'ADMIN') {
      // Admin chỉ xem nội dung, không ghi danh hay học
      action = (
        <Link className="button ok" to={`/learn/${course.slug}/${lessons[0].id}`}><BookOpen size={18} aria-hidden="true" /> Xem nội dung</Link>
      )
    } else if (enrollment || course.canManage) {
      action = (
        <Link className="button ok" to={`/learn/${course.slug}/${resume.id}`}><Play size={18} aria-hidden="true" />
          {enrollment && enrollment.lastLessonId ? 'Học tiếp' : 'Vào học'}
        </Link>
      )
    } else if (course.price > 0) {
      action = (
        <button className="ok" onClick={() => void checkout()} disabled={enrolling}><ShoppingCart size={18} aria-hidden="true" />
          {enrolling ? 'Đang chuyển tới VNPay...' : `Mua khóa học – ${formatPrice(course.price)}`}
        </button>
      )
    } else {
      action = (
        <button className="ok" onClick={() => void enroll()} disabled={enrolling}><GraduationCap size={18} aria-hidden="true" />
          {enrolling ? 'Đang ghi danh...' : 'Ghi danh miễn phí'}
        </button>
      )
    }
  }

  return (
    <section className="course-detail bare" style={{ '--c': subjectOf(course.slug).color } as React.CSSProperties}>
      <p className="muted small back">
        <Link to="/courses"><ArrowLeft size={16} aria-hidden="true" /> Tất cả khóa học</Link>
      </p>
      <div className="card stack course-hero">
        <CourseCover slug={course.slug} />
        <div>
          {!course.published && <p className="badge">Bản nháp, học viên chưa thấy</p>}
          {payment === 'failed' && !enrollment && (
            <p className="notice">{code === '24' ? 'Bạn đã hủy thanh toán.' : 'Thanh toán chưa thành công, bạn có thể thử lại.'}</p>
          )}
          {payment === 'return' && !enrollment && (
            <p className="notice" role="status">
              {waitedOut
                ? 'Chưa nhận được xác nhận thanh toán. Nếu đã trả tiền, hãy tải lại trang sau ít phút.'
                : 'Đang xác nhận thanh toán...'}
            </p>
          )}
          <h1>{course.title}</h1>
          <p className="muted">Giảng viên: {course.instructor.fullName}</p>
          {course.description && <p className="pre-line">{course.description}</p>}
          <p className="muted small">
            {course.chapters.length} chương · {lessons.length} bài học
            {total > 0 && ` · ${formatDuration(total)}`}
            {course.price > 0 && ` · ${formatPrice(course.price)}`}
          </p>
        </div>
        {enrollment && (
          <ProgressBar
            percent={enrollment.progressPercent}
            label={`Đã học ${enrollment.completedLessonIds.length}/${enrollment.totalLessons} bài (${enrollment.progressPercent}%)`}
          />
        )}
        {(action || enrollment || course.canManage) && (
          <div className="row">
            {action}
            {(enrollment || course.canManage) && (
              <>
                <Link className="button secondary" to={`/courses/${course.slug}/practice`}><Target size={18} aria-hidden="true" /> Ôn tập và thi thử</Link>
                <Link className="button secondary" to={`/courses/${course.slug}/adaptive`}><Gauge size={18} aria-hidden="true" /> Kiểm tra năng lực</Link>
              </>
            )}
          </div>
        )}
      </div>

      <div className="card">
        <h2>Nội dung khóa học</h2>
        <CourseOutline
          slug={course.slug}
          chapters={course.chapters}
          completed={enrollment ? completed : undefined}
          completedChapters={new Set(enrollment?.completedChapterIds)}
        />
      </div>

      {enrollment && enrollment.finalTest.questionCount > 0 && (
        <div className="card lesson-review">
          <Award size={28} aria-hidden="true" />
          <div>
            <h2>Bài test cuối khóa</h2>
            <p className="muted small">
              {enrollment.finalTest.unlocked
                ? `${enrollment.finalTest.questionCount} câu, gom từ bài kiểm tra của các chương. Nộp bài là hoàn thành khóa học.`
                : `Hoàn thành tất cả các chương để mở (${enrollment.completedChapterIds.length}/${course.chapters.length} chương).`}
              {enrollment.finalTest.bestScore !== null && ` Điểm cao nhất: ${formatScore(enrollment.finalTest.bestScore)}/10.`}
            </p>
          </div>
          {enrollment.completedAt && <span className="badge ok">Đã hoàn thành khóa</span>}
          {enrollment.finalTest.unlocked && (
            <button className="ok" onClick={() => void startFinalTest()} disabled={enrolling}>
              {enrolling ? 'Đang tạo...' : enrollment.completedAt ? 'Làm lại' : 'Làm bài test'}
            </button>
          )}
        </div>
      )}

      {checks.length > 0 && (
        <div className="card">
          <h2>Câu kiểm tra chương</h2>
          {checks.map((ch) => (
            <details key={ch.id} className="chapter-questions">
              <summary>
                {ch.title}{' '}
                <span className={ch.fixedQuestions.length === CHAPTER_CHECK_COUNT ? 'badge ok' : 'badge warn'}>
                  {ch.fixedQuestions.length}/{CHAPTER_CHECK_COUNT}
                </span>
              </summary>
              <FixedQuestionList questions={ch.fixedQuestions} />
            </details>
          ))}
        </div>
      )}
    </section>
  )
}
