import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { CourseCover } from '../components/CourseCover'
import { CourseOutline } from '../components/CourseOutline'
import { ProgressBar } from '../components/ProgressBar'
import { api } from '../lib/api'
import { formatDuration, type CourseDetail } from '../lib/courses'
import { subjectOf } from '../lib/subjects'
import { ArrowLeft, BookOpen, GraduationCap, LogIn, Play, Target } from 'lucide-react'

export function CourseDetailPage() {
  const { slug = '' } = useParams()
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const [course, setCourse] = useState<CourseDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [enrolling, setEnrolling] = useState(false)

  const load = useCallback(
    () =>
      api<CourseDetail>(`/courses/${slug}`)
        .then(setCourse)
        .catch((e: Error) => setError(e.message)),
    [slug],
  )

  useEffect(() => {
    // Chờ khôi phục phiên xong để biết đã ghi danh chưa / có phải chủ khóa không
    if (!loading) void load()
  }, [load, loading, user])

  if (error) return <p className="error">{error}</p>
  if (!course) return <p className="muted">Đang tải...</p>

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

  async function enroll() {
    setEnrolling(true)
    setError(null)
    try {
      await api(`/courses/${course!.id}/enroll`, { method: 'POST' })
      if (lessons[0]) navigate(`/learn/${course!.slug}/${lessons[0].id}`)
      else await load()
    } catch (e) {
      setError((e as Error).message)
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
    } else {
      action = (
        <button className="ok" onClick={() => void enroll()} disabled={enrolling}><GraduationCap size={18} aria-hidden="true" />
          {enrolling ? 'Đang ghi danh...' : 'Ghi danh miễn phí'}
        </button>
      )
    }
  }

  return (
    <section className="course-detail" style={{ '--c': subjectOf(course.slug).color } as React.CSSProperties}>
      <p className="muted small">
        <Link to="/courses"><ArrowLeft size={16} aria-hidden="true" /> Tất cả khóa học</Link>
      </p>
      <div className="card stack course-hero">
        <CourseCover slug={course.slug} />
        <div>
          {!course.published && <p className="badge">Bản nháp, học viên chưa thấy</p>}
          <h1>{course.title}</h1>
          <p className="muted">Giảng viên: {course.instructor.fullName}</p>
          {course.description && <p className="pre-line">{course.description}</p>}
          <p className="muted small">
            {course.chapters.length} chương · {lessons.length} bài học
            {total > 0 && ` · ${formatDuration(total)}`}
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
              <Link className="button secondary" to={`/courses/${course.slug}/practice`}><Target size={18} aria-hidden="true" /> Ôn tập và thi thử</Link>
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
        />
      </div>
    </section>
  )
}
