import { useEffect, useState, type CSSProperties } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '../auth/auth-context'
import { Mascot } from '../components/Mascot'
import { PathBanner } from '../components/PathBanner'
import { ProgressBar } from '../components/ProgressBar'
import { SeaMap } from '../components/SeaMap'
import { SeaState } from '../components/SeaState'
import { api } from '../lib/api'
import type { PathDetail } from '../lib/courses'
import { pathColor, subjectOf } from '../lib/subjects'
import { formatScore } from '../lib/practice'
import { BookOpen, Check, Eye, FileText, Gauge, GraduationCap, Library, Lock, Play, RotateCcw, Trophy } from 'lucide-react'

export function PathDetailPage() {
  const { slug = '' } = useParams()
  const { user, loading } = useAuth()
  const [path, setPath] = useState<PathDetail | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    // Chờ khôi phục phiên để lấy được tiến độ của người xem
    if (loading) return
    api<PathDetail>(`/paths/${slug}`)
      .then(setPath)
      .catch((e: Error) => setError(e.message))
  }, [slug, loading, user])

  if (error) return <SeaState kind="error">{error}</SeaState>
  if (!path) return <SeaState />

  // Chặng hiện tại: khóa đầu tiên chưa học xong (chỉ khi đã đăng nhập, có tiến độ)
  const here = path.progressPercent !== null ? path.courses.findIndex((c) => c.progressPercent < 100) : -1
  const allDone = path.progressPercent === 100

  return (
    <section className="path-layout bare" style={{ '--c': pathColor(path.slug) } as CSSProperties}>
      <SeaMap
        key={path.slug}
        isles={path.courses.map((c, i) => ({
          id: c.id,
          to: `/courses/${c.slug}`,
          title: c.title,
          color: subjectOf(c.slug).color,
          done: c.progressPercent === 100,
          here: i === here,
          locked: !!(c.locked && c.unlockRule && i > 0),
        }))}
      />
      <div className="stack">
      <div className="card stack path-hero">
        <PathBanner count={path.courses.length} />
        <div>
          {!path.published && <p className="badge">Bản nháp, chỉ bạn thấy</p>}
          <h1>{path.title}</h1>
          {path.description && <p className="pre-line">{path.description}</p>}
          <div className="path-stats">
            <span>
              <Library size={16} aria-hidden="true" /> {path.courses.length} khóa học
            </span>
            <span>
              <FileText size={16} aria-hidden="true" /> {path.totalLessons} bài học
            </span>
            <span>
              <GraduationCap size={16} aria-hidden="true" /> Biên soạn: {path.createdBy.fullName}
            </span>
          </div>
        </div>
        {path.progressPercent !== null && (
          <ProgressBar
            percent={path.progressPercent}
            label={`Đã học ${path.completedLessons}/${path.totalLessons} bài của lộ trình (${path.progressPercent}%)`}
          />
        )}
        {!user && (
          <p className="muted">
            <Link to="/login" state={{ from: `/paths/${path.slug}` }}>
              Đăng nhập
            </Link>{' '}
            để theo dõi tiến độ.
          </p>
        )}
      </div>

      <ol className="path-steps">
        {path.courses.map((c, i) => {
          const { color, icon: Icon } = subjectOf(c.slug)
          const done = c.progressPercent === 100
          return (
            <li
              key={c.id}
              className={['path-step', done && 'done', i === here && 'here'].filter(Boolean).join(' ')}
              style={{ '--s': color } as CSSProperties}
            >
              <span className="step-node">
                {done ? <Check size={22} strokeWidth={3} aria-label="Đã học xong" /> : i + 1}
              </span>
              <div className="card path-step-card">
                {i === here && (
                  <span className="here-tag">
                    <Mascot size={30} /> Bạn đang ở đây
                  </span>
                )}
                <span className="step-sticker" aria-hidden="true">
                  <Icon size={28} strokeWidth={2.4} />
                </span>
                <div className="path-step-body">
                  <h2>
                    <Link to={`/courses/${c.slug}`}>{c.title}</Link>
                    {!c.published && <span className="badge"> Bản nháp</span>}
                  </h2>
                  <p className="card-meta">
                    <GraduationCap size={15} aria-hidden="true" /> {c.instructor.fullName}
                    <BookOpen size={15} aria-hidden="true" /> {c.totalLessons} bài học
                  </p>
                  {c.description && <p className="muted clamp-3">{c.description}</p>}
                  {c.enrolled && (
                    <ProgressBar percent={c.progressPercent} label={`${c.completedLessons}/${c.totalLessons} bài`} />
                  )}
                </div>
                {c.locked && c.unlockRule && i > 0 ? (
                  <p className="small path-lock">
                    <Lock size={16} aria-hidden="true" /> Cần điểm dự đoán trên ngân hàng câu hỏi của khóa{' '}
                    <strong>{path.courses[i - 1].title}</strong> từ {formatScore(c.unlockRule.minScore)}
                    {c.prevBestScore !== null && ` (bạn đang có ${formatScore(c.prevBestScore)})`}.{' '}
                    <Link to={`/courses/${path.courses[i - 1].slug}/adaptive`}>
                      <Gauge size={16} aria-hidden="true" /> Kiểm tra ngay
                    </Link>
                  </p>
                ) : (
                  <Link
                    className={done || !c.enrolled ? 'button secondary' : 'button ok'}
                    to={`/courses/${c.slug}`}
                  >
                    {done ? (
                      <>
                        <RotateCcw size={18} aria-hidden="true" /> Xem lại
                      </>
                    ) : c.enrolled ? (
                      <>
                        <Play size={18} aria-hidden="true" /> Học tiếp
                      </>
                    ) : (
                      <>
                        <Eye size={18} aria-hidden="true" /> Xem khóa học
                      </>
                    )}
                  </Link>
                )}
              </div>
            </li>
          )
        })}
        <li className={allDone ? 'path-finish done' : 'path-finish'}>
          <span className="step-node">
            <Trophy size={24} strokeWidth={2.5} aria-hidden="true" />
          </span>
          <strong>{allDone ? 'Bạn đã về đích! 🎉' : `Về đích: hoàn thành cả ${path.courses.length} khóa`}</strong>
        </li>
      </ol>
      </div>
    </section>
  )
}
