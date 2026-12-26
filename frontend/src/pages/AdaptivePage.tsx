import { SeaState } from '../components/SeaState'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowLeft, Gauge, Send, Target } from 'lucide-react'
import { Eyebrow } from '../components/Eyebrow'
import { api } from '../lib/api'
import type { CourseDetail } from '../lib/courses'
import {
  formatDateTime,
  formatScore,
  type AdaptiveLatest,
  type AdaptiveResult,
  type Attempt,
  type AttemptQuestion,
} from '../lib/practice'
import { subjectOf } from '../lib/subjects'
import { QuestionCard } from './PracticePage'

interface Step {
  attemptId: string
  index: number
  question: Omit<AttemptQuestion, 'position' | 'selectedOptionIds' | 'answered'>
}
type AnswerResponse = ({ done: false } & Omit<Step, 'attemptId'>) | { done: true; result: AdaptiveResult }

/** Điểm dự đoán, khoảng sai số và chủ đề kéo điểm xuống. */
function ResultCard({ result, courseId }: { result: AdaptiveResult; courseId: string }) {
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)

  async function practiceWeak() {
    setStarting(true)
    try {
      const attempt = await api<Attempt>(`/courses/${courseId}/ai/recommended-practice`, { method: 'POST' })
      navigate(`/practice/${attempt.id}`)
    } catch (e) {
      setError((e as Error).message)
      setStarting(false)
    }
  }

  return (
    <div className="card stack">
      <p>
        Điểm dự đoán trên ngân hàng câu hỏi của khóa: <strong>{formatScore(result.predicted)}</strong> (khoảng{' '}
        {formatScore(result.low)} – {formatScore(result.high)})
      </p>
      <p className="muted small">
        Đây là điểm ước lượng nếu bạn làm toàn bộ câu hỏi trong ngân hàng của khóa này, với khoảng tin cậy 95%. Không
        phải điểm thi THPT hay điểm của kỳ thi nào khác.
      </p>
      {result.weakTopics.length > 0 && (
        <div>
          <strong>Chủ đề kéo điểm xuống</strong>
          <ul>
            {result.weakTopics.map((t) => (
              <li key={t.topicId}>
                {t.name}: mất khoảng {formatScore(t.pointsLost)} điểm
              </li>
            ))}
          </ul>
        </div>
      )}
      {error && <p className="error small">{error}</p>}
      <div className="row">
        <button className="ok" onClick={() => void practiceWeak()} disabled={starting}>
          <Target size={18} aria-hidden="true" /> Ôn theo điểm yếu
        </button>
        <Link className="button secondary" to={`/practice/${result.attemptId}`}>
          Xem lại bài làm và đáp án
        </Link>
      </div>
    </div>
  )
}

export function AdaptivePage() {
  const { slug = '' } = useParams()
  const [course, setCourse] = useState<CourseDetail | null>(null)
  const [latest, setLatest] = useState<AdaptiveLatest | null>(null)
  const [step, setStep] = useState<Step | null>(null)
  const [result, setResult] = useState<AdaptiveResult | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api<CourseDetail>(`/courses/${slug}`)
      .then(async (c) => {
        setCourse(c)
        setLatest(await api<AdaptiveLatest>(`/courses/${c.id}/adaptive/latest`))
      })
      .catch((e: Error) => setError(e.message))
  }, [slug])

  if (error && !course) return <p className="error">{error}</p>
  if (!course || !latest) return <SeaState />

  async function start() {
    setBusy(true)
    setError(null)
    try {
      setStep(await api<Step>(`/courses/${course!.id}/adaptive`, { method: 'POST' }))
      setSelected([])
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function send() {
    if (!step) return
    setBusy(true)
    setError(null)
    try {
      const res = await api<AnswerResponse>(`/practice/${step.attemptId}/adaptive/answer`, {
        method: 'POST',
        body: JSON.stringify({ questionId: step.question.questionId, selectedOptionIds: selected }),
      })
      setSelected([])
      if (res.done) {
        setStep(null)
        setResult(res.result)
        setLatest(await api<AdaptiveLatest>(`/courses/${course!.id}/adaptive/latest`))
      } else {
        setStep({ attemptId: step.attemptId, index: res.index, question: res.question })
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const head = (
    <div className="page-head">
      <div>
        <p className="muted small">
          <Link to={`/courses/${course.slug}/practice`}>
            <ArrowLeft size={16} /> Ôn tập và thi thử
          </Link>
        </p>
        <h1>
          <Eyebrow>Đo độ sâu</Eyebrow>
          Kiểm tra năng lực
        </h1>
      </div>
    </div>
  )

  return (
    <section className="stack" style={{ '--c': subjectOf(course.slug).color } as React.CSSProperties}>
      {head}
      {error && <p className="error">{error}</p>}

      {step ? (
        <>
          <p className="muted">
            Câu {step.index} (15–20 câu). Câu tiếp theo được chọn theo kết quả câu trước; đáp án hiện sau khi xong bài.
          </p>
          <QuestionCard
            index={step.index - 1}
            question={{ ...step.question, position: step.index - 1, selectedOptionIds: selected, answered: false }}
            disabled={busy}
            onChange={setSelected}
            action={
              <div>
                <button className="ok" onClick={() => void send()} disabled={busy || selected.length === 0}>
                  <Send size={18} aria-hidden="true" /> Trả lời
                </button>
              </div>
            }
          />
        </>
      ) : result ? (
        <ResultCard result={result} courseId={course.id} />
      ) : (
        <>
          <div className="card stack">
            <p>
              Bài gồm 15–20 câu lấy từ ngân hàng câu hỏi của khóa. Mỗi câu tiếp theo được chọn theo câu trả lời trước để
              đo năng lực chính xác nhất. Kết quả là điểm dự đoán trên ngân hàng câu hỏi của khóa, kèm khoảng sai số và
              các chủ đề kéo điểm xuống.
            </p>
            {latest.bestScore !== null && (
              <p className="small">
                Điểm dự đoán cao nhất của bạn ở khóa này: <strong>{formatScore(latest.bestScore)}</strong>
              </p>
            )}
            <div>
              {latest.inProgressId ? (
                <button className="ok" onClick={() => void start()} disabled={busy}>
                  Làm tiếp bài đang dở
                </button>
              ) : latest.nextAllowedAt ? (
                <p className="muted small">Bạn được làm bài tiếp từ {formatDateTime(latest.nextAllowedAt)}.</p>
              ) : (
                <button className="ok" onClick={() => void start()} disabled={busy}>
                  <Gauge size={18} aria-hidden="true" /> Bắt đầu kiểm tra
                </button>
              )}
            </div>
          </div>
          {latest.latest && (
            <>
              <h2>Kết quả gần nhất ({formatDateTime(latest.latest.submittedAt)})</h2>
              <ResultCard result={latest.latest} courseId={course.id} />
            </>
          )}
        </>
      )}
    </section>
  )
}
