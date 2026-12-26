import { SeaState } from '../components/SeaState'
import { Eyebrow } from '../components/Eyebrow'
import { useEffect, useState, type CSSProperties } from 'react'
import { CourseCover } from '../components/CourseCover'
import { subjectOf } from '../lib/subjects'
import { Link } from 'react-router'
import { ProgressBar } from '../components/ProgressBar'
import { api } from '../lib/api'
import type { MyCourse } from '../lib/courses'
import { Library, Play } from 'lucide-react'

export function MyCoursesPage() {
  const [courses, setCourses] = useState<MyCourse[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api<MyCourse[]>('/me/courses')
      .then(setCourses)
      .catch((e: Error) => setError(e.message))
  }, [])

  return (
    <section>
      <div className="page-head">
        <h1>
          <Eyebrow>Rạn san hô của bạn</Eyebrow>
          Khóa học của tôi
        </h1>
      </div>

      {error && <p className="error">{error}</p>}
      {!courses && !error && <SeaState />}
      {courses?.length === 0 && (
        <div className="card stack">
          <p className="muted">Bạn chưa ghi danh khóa học nào.</p>
          <div>
            <Link className="button" to="/courses"><Library size={18} aria-hidden="true" /> Xem danh mục khóa học</Link>
          </div>
        </div>
      )}

      {courses && courses.length > 0 && (
        <div className="course-grid">
          {courses.map((c) => {
            const to = c.lastLessonId ? `/learn/${c.slug}/${c.lastLessonId}` : `/courses/${c.slug}`
            return (
              <div key={c.id} className="course-card" style={{ '--c': subjectOf(c.slug).color } as CSSProperties}>
                <Link to={`/courses/${c.slug}`} className="thumb">
                  {c.thumbnailUrl ? <img src={c.thumbnailUrl} alt="" /> : <CourseCover slug={c.slug} />}
                </Link>
                <div className="course-card-body">
                  <p className="course-meta">
                    <span className="course-subject">{subjectOf(c.slug).label}</span>
                    {c.completedAt && <span className="badge ok">Đã hoàn thành</span>}
                  </p>
                  <h2>
                    <Link to={`/courses/${c.slug}`}>{c.title}</Link>
                  </h2>
                  <p className="muted small">{c.instructor.fullName}</p>
                  <ProgressBar
                    percent={c.progressPercent}
                    label={`${c.completedLessons}/${c.totalLessons} bài`}
                  />
                  <div>
                    <Link className="button sm" to={to}><Play size={18} aria-hidden="true" />
                      {c.progressPercent === 100 ? 'Xem lại' : c.lastLessonId ? 'Học tiếp' : 'Bắt đầu học'}
                    </Link>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
