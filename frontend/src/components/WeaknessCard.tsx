import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { api } from '../lib/api'
import type { Attempt } from '../lib/practice'
import { Target } from 'lucide-react'

interface Recommendation {
  weakTopics: { id: string; name: string; accuracy: number | null; level: string; answered: number }[]
  unresolvedWrong: number
  questionCount: number
  advice: { source: 'AI' | 'FALLBACK'; text: string }
}

/** Gợi ý ôn theo điểm yếu: lời khuyên (AI hoặc soạn sẵn) và nút bắt đầu bài ôn. */
export function WeaknessCard({ courseId }: { courseId: string }) {
  const navigate = useNavigate()
  const [rec, setRec] = useState<Recommendation | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)

  useEffect(() => {
    api<Recommendation>(`/courses/${courseId}/ai/recommendation`)
      .then(setRec)
      .catch((e: Error) => setError(e.message))
  }, [courseId])

  async function start() {
    setStarting(true)
    try {
      const attempt = await api<Attempt>(`/courses/${courseId}/ai/recommended-practice`, { method: 'POST' })
      navigate(`/practice/${attempt.id}`)
    } catch (e) {
      setError((e as Error).message)
      setStarting(false)
    }
  }

  if (error) return <p className="error small">{error}</p>
  // Cùng khung với thẻ thật (tiêu đề, một dòng, nút) để phần bên dưới dịch ít nhất khi dữ liệu về
  if (!rec)
    return (
      <div className="card stack weakness-card" aria-busy="true">
        <div className="chapter-head">
          <h2>Gợi ý ôn theo điểm yếu</h2>
        </div>
        <p className="muted">Đang phân tích điểm yếu...</p>
        <div>
          <button className="ok" disabled><Target size={18} aria-hidden="true" /> Ôn theo điểm yếu</button>
        </div>
      </div>
    )

  return (
    <div className="card stack weakness-card">
      <div className="chapter-head">
        <h2>Gợi ý ôn theo điểm yếu</h2>
        <span className={rec.advice.source === 'AI' ? 'badge ai' : 'badge'}>
          {rec.advice.source === 'AI' ? '✦ Lời khuyên từ AI' : 'Lời khuyên soạn sẵn'}
        </span>
      </div>
      <p className="pre-line">{rec.advice.text}</p>
      {rec.weakTopics.length > 0 && (
        <p className="small">
          Chủ đề cần ôn:{' '}
          {rec.weakTopics.map((t) => `${t.name} (${Math.round((t.accuracy ?? 0) * 100)}%)`).join(', ')}
        </p>
      )}
      <div>
        <button className="ok" onClick={() => void start()} disabled={starting || rec.questionCount === 0}><Target size={18} aria-hidden="true" />
          {rec.questionCount > 0 ? `Ôn ${rec.questionCount} câu theo điểm yếu` : 'Chưa có câu để ôn theo điểm yếu'}
        </button>
      </div>
    </div>
  )
}
