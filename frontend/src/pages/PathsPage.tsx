import { Eyebrow } from '../components/Eyebrow'
import { ArrowRight, GraduationCap, Library } from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import { PathBanner } from '../components/PathBanner'
import { SeaState } from '../components/SeaState'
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
    <section className="paths-page bare">
      <div className="page-head">
        <div>
          <h1>
          <Eyebrow>Hải trình</Eyebrow>
          Lộ trình học
        </h1>
          <p className="muted">Các khóa học được sắp theo thứ tự cho từng hướng đi.</p>
        </div>
      </div>

      {error && <SeaState kind="error">{error}</SeaState>}
      {!paths && !error && <SeaState />}
      {paths?.length === 0 && <SeaState kind="empty">Chưa có lộ trình nào.</SeaState>}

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
