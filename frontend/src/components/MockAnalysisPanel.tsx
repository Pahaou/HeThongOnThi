import { useState } from 'react'
import { Link } from 'react-router'
import { api } from '../lib/api'
import { Sparkles } from 'lucide-react'

interface Analysis {
  courseSlug: string
  analysis: {
    source: 'AI' | 'FALLBACK'
    note?: string
    comment: string
    plan: {
      day: number
      task: string
      lesson?: { id: string; title: string }
      blueprint?: { id: string; title: string }
    }[]
  }
}

/** FR-30: nhận xét sau thi thử và kế hoạch 7 ngày gắn với bài học / đề có thật. */
export function MockAnalysisPanel({ attemptId }: { attemptId: string }) {
  const [data, setData] = useState<Analysis | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    setBusy(true)
    setError(null)
    try {
      setData(await api<Analysis>(`/ai/mock-analysis/${attemptId}`, { method: 'POST' }))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="card stack">
      <div className="chapter-head">
        <h2>✦ Nhận xét và kế hoạch ôn 7 ngày</h2>
        {!data && (
          <button className="ai" onClick={() => void load()} disabled={busy}><Sparkles size={18} aria-hidden="true" />
            {busy ? 'AI đang phân tích...' : 'Phân tích bằng AI'}
          </button>
        )}
      </div>
      {error && <p className="error">{error}</p>}
      {data && (
        <>
          <div className={data.analysis.source === 'AI' ? 'ai-box' : 'source-excerpt'}>
            <p className="small muted">
              {data.analysis.source === 'AI' ? 'Nhận xét của AI (dựa trên kết quả đề này)' : 'Nhận xét tự động'}
              {data.analysis.note && ` · ${data.analysis.note}`}
            </p>
            <p className="pre-line">{data.analysis.comment}</p>
          </div>
          {data.analysis.plan.length > 0 && (
            <ol className="study-plan">
              {data.analysis.plan.map((p, i) => (
                <li key={i}>
                  <strong>Ngày {p.day}:</strong> {p.task}
                  {p.lesson && (
                    <>
                      {' · '}
                      <Link to={`/learn/${data.courseSlug}/${p.lesson.id}`}>Bài "{p.lesson.title}"</Link>
                    </>
                  )}
                  {p.blueprint && (
                    <>
                      {' · '}
                      <Link to={`/courses/${data.courseSlug}/practice`}>Đề "{p.blueprint.title}"</Link>
                    </>
                  )}
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </div>
  )
}
