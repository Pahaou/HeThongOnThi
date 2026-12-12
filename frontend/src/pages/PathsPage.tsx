import { TitleIcon } from '../components/TitleIcon'
import { ArrowRight, GraduationCap, Library, Route } from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import { PathBanner } from '../components/PathBanner'
import { pathColor } from '../lib/subjects'
import { Link } from 'react-router'
import { api } from '../lib/api'
import type { PathSummary } from '../lib/courses'

export function PathsPage() {
  const [paths, setPaths] = useState<PathSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api<PathSummary[]>('/paths')
      .then(setPaths)
      .catch((e: Error) => setError(e.message))
  }, [])

  return (
    <section>
      <div className="page-head">
        <div>
          <h1>
          <TitleIcon icon={Route} color="#14b8a6" />
          Lộ trình học
        </h1>
          <p className="muted">Các khóa học được sắp theo thứ tự cho từng hướng đi.</p>
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {!paths && !error && <p className="muted">Đang tải...</p>}
      {paths?.length === 0 && <p className="muted">Chưa có lộ trình nào.</p>}

      {paths && paths.length > 0 && (
        <div className="path-grid">
          {paths.map((p) => (
            <Link
              key={p.id}
              to={`/paths/${p.slug}`}
              className="card path-card"
              style={{ '--c': pathColor(p.slug) } as CSSProperties}
            >
              <PathBanner count={p.courseCount} />
              <div className="path-card-body">
                <h2>{p.title}</h2>
                {p.description && <p className="muted clamp-3">{p.description}</p>}
                <div className="card-foot">
                  <span className="card-meta">
                    <Library size={15} aria-hidden="true" /> {p.courseCount} khóa
                    <GraduationCap size={15} aria-hidden="true" /> {p.createdBy.fullName}
                  </span>
                  <span className="card-go" aria-hidden="true">
                    Xem lộ trình <ArrowRight size={15} />
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}
