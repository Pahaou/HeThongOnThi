import { useState } from 'react'
import { api } from '../../lib/api'
import { Sparkles } from 'lucide-react'

interface ExamSummary {
  stats: {
    candidates: number
    graded: number
    average: number | null
    median: number | null
    min: number | null
    max: number | null
    distribution: { range: string; count: number }[]
    hardest: { content: string; correct: string[]; wrongRate: number; answered: number }[]
    topics: { name: string; accuracy: number; answered: number }[]
  }
  summary: { source: 'AI' | 'FALLBACK'; content: string; note?: string }
}

const pct = (x: number) => `${Math.round(x * 100)}%`

/** Tóm tắt kết quả lớp sau kỳ thi: số liệu do server tính, AI chỉ diễn giải. */
export function ExamSummaryPanel({ examId }: { examId: string }) {
  const [data, setData] = useState<ExamSummary | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    setBusy(true)
    setError(null)
    try {
      setData(await api<ExamSummary>(`/manage/exams/${examId}/ai/summary`, { method: 'POST' }))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const s = data?.stats
  const maxBucket = Math.max(1, ...(s?.distribution.map((d) => d.count) ?? [1]))

  return (
    <div className="card stack">
      <div className="chapter-head">
        <h2>✦ Tóm tắt kết quả lớp</h2>
        <button className="ai" onClick={() => void load()} disabled={busy}><Sparkles size={18} aria-hidden="true" />
          {busy ? 'Đang tổng hợp...' : data ? 'Tải lại' : 'Tóm tắt bằng AI'}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
      {s && data && (
        <>
          <p className="small">
            {s.graded}/{s.candidates} thí sinh có điểm · trung bình <strong>{s.average ?? '–'}</strong> · trung vị{' '}
            {s.median ?? '–'} · thấp nhất {s.min ?? '–'} · cao nhất {s.max ?? '–'}
          </p>
          <div className="score-bars" aria-label="Phổ điểm">
            {s.distribution.map((d) => (
              <div key={d.range} className="score-bar">
                <span className="small muted">{d.range}</span>
                <span className="bar" style={{ width: `${(d.count / maxBucket) * 100}%` }} />
                <span className="small">{d.count}</span>
              </div>
            ))}
          </div>
          <div className={data.summary.source === 'AI' ? 'ai-box' : 'source-excerpt'}>
            <p className="small muted">
              {data.summary.source === 'AI' ? 'Nhận xét của AI (dựa trên số liệu ở trên)' : 'Nhận xét tự động'}
              {data.summary.note && ` · ${data.summary.note}`}
            </p>
            <p className="pre-line">{data.summary.content}</p>
          </div>
          {s.topics.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Chủ đề</th>
                    <th>Tỉ lệ đúng</th>
                    <th>Lượt trả lời</th>
                  </tr>
                </thead>
                <tbody>
                  {s.topics.map((t) => (
                    <tr key={t.name}>
                      <td>{t.name}</td>
                      <td>{pct(t.accuracy)}</td>
                      <td>{t.answered}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {s.hardest.length > 0 && (
            <div>
              <h3>Câu nhiều người sai</h3>
              <ol className="small">
                {s.hardest.map((q) => (
                  <li key={q.content}>
                    {q.content} — sai {pct(q.wrongRate)} / {q.answered} lượt · đáp án đúng: {q.correct.join(', ')}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </>
      )}
    </div>
  )
}
