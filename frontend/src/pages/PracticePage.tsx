import { SystemError } from '../components/SystemError'
import { SeaState } from '../components/SeaState'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { AiExplainButton } from '../components/AiExplainButton'
import { MarkdownContent } from '../components/MarkdownContent'
import { MockAnalysisPanel } from '../components/MockAnalysisPanel'
import { ScoreRing } from '../components/ScoreRing'
import { subjectOf } from '../lib/subjects'
import { api, ApiError } from '../lib/api'
import {
  formatClock,
  type Attempt,
  type AttemptQuestion,
  type TopicAnswerResult,
} from '../lib/practice'
import { DIFFICULTY_LABEL, LETTERS } from '../lib/questions'
import { ArrowLeft, ArrowRight, Check, House, RotateCcw, Send } from 'lucide-react'
import { askConfirm } from '../lib/dialog'

/** Một câu hỏi: chọn phương án; nếu đã chấm thì tô đúng/sai. */
export function QuestionCard({
  index,
  question,
  disabled,
  onChange,
  action,
}: {
  index: number
  question: AttemptQuestion
  disabled: boolean
  onChange: (ids: string[]) => void
  action?: ReactNode
}) {
  const multi = question.type === 'MULTIPLE'
  const graded = question.isCorrect !== undefined
  // Kiểm tra chương chưa đúng hết: đã chấm nhưng chưa được xem đáp án
  const revealed = question.correctOptionIds !== undefined
  const correct = new Set(question.correctOptionIds)
  const chosen = new Set(question.selectedOptionIds)

  function pick(id: string) {
    if (multi) onChange(chosen.has(id) ? [...chosen].filter((x) => x !== id) : [...chosen, id])
    else onChange([id])
  }

  return (
    <article id={`q-${index}`} className="card question-card">
      <div className="question-meta">
        <strong>Câu {index + 1}</strong>
        <span className="badge">{question.topic.name}</span>
        {question.personal && <span className="badge warn">AI tạo – chưa kiểm duyệt</span>}
        <span className={`badge diff-${question.difficulty.toLowerCase()}`}>
          {DIFFICULTY_LABEL[question.difficulty]}
        </span>
        {multi && <span className="badge">Chọn nhiều đáp án</span>}
        {graded && (
          <span className={question.isCorrect ? 'badge ok' : 'badge wrong'}>
            {question.isCorrect ? 'Đúng' : 'Sai'}
          </span>
        )}
      </div>
      <MarkdownContent className="question-content pre-line">{question.content}</MarkdownContent>
      <ul className="answer-list pick">
        {question.options.map((o, i) => {
          const cls = revealed
            ? correct.has(o.id)
              ? 'correct'
              : chosen.has(o.id)
                ? 'wrong'
                : undefined
            : chosen.has(o.id)
              ? graded
                ? question.isCorrect
                  ? 'correct'
                  : 'wrong'
                : 'chosen'
              : undefined
          return (
            <li key={o.id} className={cls}>
              <label className="choice">
                <input
                  type={multi ? 'checkbox' : 'radio'}
                  name={`q-${question.questionId}`}
                  checked={chosen.has(o.id)}
                  disabled={disabled}
                  onChange={() => pick(o.id)}
                />
                <span className="option-letter">{LETTERS[i]}</span>
                <MarkdownContent>{o.content}</MarkdownContent>
              </label>
            </li>
          )
        })}
      </ul>
      {revealed && <AiExplainButton questionId={question.questionId} />}
      {action}
    </article>
  )
}

export function PracticePage() {
  const { id = '' } = useParams()
  // Ôn tập cuối bài học: ?from=<bài vừa học>&next=<bài kế> (LessonPage gắn vào)
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [remaining, setRemaining] = useState<number | null>(null)
  // Chênh lệch giữa đồng hồ server và máy học viên, để đếm ngược theo giờ server
  const clockOffset = useRef(0)
  const submitting = useRef(false)
  // Các lần lưu chạy nối tiếp, để request cũ không ghi đè lựa chọn mới hơn
  const saveQueue = useRef<Promise<void>>(Promise.resolve())

  const apply = useCallback((a: Attempt) => {
    clockOffset.current = new Date(a.serverNow).getTime() - Date.now()
    setAttempt(a)
  }, [])

  useEffect(() => {
    // Làm lại bài kiểm tra chương: cùng trang, bài mới
    setAttempt(null)
    setSaveState('idle')
    submitting.current = false
    api<Attempt>(`/practice/${id}`)
      .then(apply)
      .catch(setError)
  }, [id, apply])

  const submit = useCallback(async () => {
    if (submitting.current) return
    submitting.current = true
    setBusy('submit')
    try {
      // Chờ lựa chọn cuối lưu xong, nếu không câu đó bị chấm như chưa chọn
      await saveQueue.current
      apply(await api<Attempt>(`/practice/${id}/submit`, { method: 'POST' }))
      document.querySelector('main')?.scrollTo({ top: 0 })
    } catch (e) {
      setError(e)
      submitting.current = false
    } finally {
      setBusy(null)
    }
  }, [id, apply])

  // Đồng hồ đếm ngược cho thi thử; hết giờ thì tự nộp
  const deadline = attempt?.mode === 'MOCK' && !attempt.submittedAt ? attempt.deadlineAt : null
  useEffect(() => {
    if (!deadline) return setRemaining(null)
    const end = new Date(deadline).getTime()
    const tick = () => {
      const left = (end - (Date.now() + clockOffset.current)) / 1000
      setRemaining(Math.max(0, left))
      if (left <= 0) void submit()
    }
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [deadline, submit])

  if (error && !attempt) return <SystemError error={error} feature="PRACTICE" />
  if (!attempt) return <SeaState />
  const lessonUrl = (lessonId: string | null) =>
    lessonId && `/learn/${attempt.course.slug}/${encodeURIComponent(lessonId)}`
  const fromLesson = lessonUrl(params.get('from'))
  const nextLesson = lessonUrl(params.get('next'))

  const done = !!attempt.submittedAt
  // Bài kiểm tra năng lực đang dở chỉ làm tiếp ở trang riêng
  if (attempt.mode === 'ADAPTIVE' && !done) return <Navigate to={`/courses/${attempt.course.slug}/adaptive`} replace />
  const isMock = attempt.mode === 'MOCK'
  const isCheck = attempt.mode === 'CHAPTER_CHECK'
  const isFinal = attempt.mode === 'FINAL_TEST'
  const passed = attempt.correctCount === attempt.totalCount
  // Chỉ lưu lựa chọn, chấm khi nộp
  const gradedOnSubmit = isMock || isCheck || isFinal
  const answeredCount = attempt.questions.filter((q) => (gradedOnSubmit ? q.selectedOptionIds.length > 0 : q.answered)).length

  function patchQuestion(questionId: string, patch: Partial<AttemptQuestion>) {
    setAttempt((a) =>
      a && { ...a, questions: a.questions.map((q) => (q.questionId === questionId ? { ...q, ...patch } : q)) },
    )
  }

  /** Thi thử: lưu ngay mỗi lần chọn. Hết giờ thì server trả 409 và mình tải lại bài đã nộp. */
  function saveMock(q: AttemptQuestion, ids: string[]) {
    patchQuestion(q.questionId, { selectedOptionIds: ids })
    setSaveState('saving')
    saveQueue.current = saveQueue.current
      .then(() => doSave(q.questionId, ids))
      .catch(setError)
  }

  async function doSave(questionId: string, ids: string[]) {
    try {
      await api(`/practice/${id}/answers/${questionId}`, {
        method: 'PUT',
        body: JSON.stringify({ selectedOptionIds: ids }),
      })
      setSaveState('saved')
    } catch (e) {
      setSaveState('error')
      if (e instanceof ApiError && e.status === 409) apply(await api<Attempt>(`/practice/${id}`))
      else setError(e)
    }
  }

  /** Ôn tập: gửi câu trả lời và nhận đáp án ngay. */
  async function check(q: AttemptQuestion) {
    setBusy(q.questionId)
    setError(null)
    try {
      const res = await api<TopicAnswerResult>(`/practice/${id}/answers/${q.questionId}`, {
        method: 'PUT',
        body: JSON.stringify({ selectedOptionIds: q.selectedOptionIds }),
      })
      patchQuestion(q.questionId, { answered: true, ...res })
      setAttempt((a) => a && { ...a, correctCount: (a.correctCount ?? 0) + (res.isCorrect ? 1 : 0) })
    } catch (e) {
      setError(e)
    } finally {
      setBusy(null)
    }
  }

  async function retry() {
    setBusy('retry')
    setError(null)
    try {
      const next = await api<{ id: string }>(
        isFinal ? `/courses/${attempt!.course.id}/final-test` : `/chapters/${attempt!.chapter!.id}/check`,
        { method: 'POST' },
      )
      navigate(`/practice/${next.id}?${params}`)
    } catch (e) {
      setError(e)
    } finally {
      setBusy(null)
    }
  }

  async function confirmSubmit() {
    const left = attempt!.totalCount - answeredCount
    const msg = left > 0 ? `Còn ${left} câu chưa trả lời. Vẫn nộp bài?` : 'Nộp bài?'
    if (await askConfirm(msg)) void submit()
  }

  return (
    <section className={done ? 'stack result-reveal' : 'stack'} style={{ '--c': subjectOf(attempt.course.slug).color } as React.CSSProperties}>
      <div className="page-head">
        <div>
          <p className="muted small">
            {isFinal ? (
              <Link to={`/courses/${attempt.course.slug}`}><ArrowLeft size={16} /> Trang khóa học</Link>
            ) : fromLesson ? (
              <Link to={fromLesson}><ArrowLeft size={16} /> Quay lại bài học</Link>
            ) : (
              <Link to={`/courses/${attempt.course.slug}/practice`}><ArrowLeft size={16} /> Ôn tập và thi thử</Link>
            )}
          </p>
          <h1>{attempt.title}</h1>
        </div>
      </div>

      {done && (
        <div className="card result-box">
          <ScoreRing score={attempt.score ?? 0} />
          <div>
            {attempt.mode === 'ADAPTIVE' && (
              <p>
                Điểm dự đoán trên ngân hàng câu hỏi của khóa (không phải điểm thi THPT).{' '}
                <Link to={`/courses/${attempt.course.slug}/adaptive`}>Xem khoảng sai số và chủ đề kéo điểm xuống</Link>
              </p>
            )}
            <p>
              Đúng <strong>{attempt.correctCount}</strong>/{attempt.totalCount} câu
              {isFinal && `, sai ${attempt.totalCount - (attempt.correctCount ?? 0)} câu`}
            </p>
            {isFinal && <p>Bạn đã hoàn thành khóa học. Làm lại thì hệ thống giữ điểm cao nhất.</p>}
            {isCheck && (
              <p>
                {passed
                  ? 'Bạn đã hoàn thành chương này.'
                  : 'Chưa đạt: cần đúng tất cả các câu để hoàn thành chương. Làm lại vẫn 10 câu này, chỉ đổi thứ tự.'}
              </p>
            )}
            {((isCheck && !passed && attempt.chapter) || isFinal) && (
              <p>
                <button className={isFinal ? 'secondary' : 'ok'} onClick={() => void retry()} disabled={busy === 'retry'}>
                  <RotateCcw size={18} aria-hidden="true" /> {busy === 'retry' ? 'Đang tạo...' : isFinal ? 'Làm lại bài test' : 'Làm lại bài kiểm tra'}
                </button>
              </p>
            )}
            <p className="muted small">
              {isCheck && !passed
                ? 'Bên dưới cho biết câu nào sai. Đáp án đúng hiện khi bạn làm đúng cả 10 câu.'
                : 'Xem lại từng câu bên dưới. Chưa hiểu câu nào thì bấm "Giải thích bằng AI".'}
            </p>
            {isFinal ? (
              <Link className="button ok" to="/courses"><House size={18} aria-hidden="true" /> Về trang chủ</Link>
            ) : fromLesson ? (
              <div className="row">
                {nextLesson ? (
                  <Link className="button ok" to={nextLesson}>
                    Học bài tiếp theo <ArrowRight size={18} aria-hidden="true" />
                  </Link>
                ) : (
                  <Link className="button ok" to={`/courses/${attempt.course.slug}`}>
                    {isCheck ? 'Về trang khóa học' : 'Hoàn thành khóa, về trang khóa học'} <ArrowRight size={18} aria-hidden="true" />
                  </Link>
                )}
                <Link className="button secondary" to={fromLesson}>
                  <RotateCcw size={18} aria-hidden="true" /> Xem lại bài vừa học
                </Link>
              </div>
            ) : (
              <Link className="button ok" to={`/courses/${attempt.course.slug}/practice`}><RotateCcw size={18} aria-hidden="true" /> Làm bài khác</Link>
            )}
          </div>
        </div>
      )}

      {done && isMock && <MockAnalysisPanel attemptId={attempt.id} />}

      {!done && (
        <div className="card exam-bar">
          <span>
            {gradedOnSubmit ? 'Đã chọn' : 'Đã trả lời'} {answeredCount}/{attempt.totalCount}
            {!gradedOnSubmit && ` · đúng ${attempt.correctCount ?? 0}`}
          </span>
          {gradedOnSubmit && (
            <span className="muted small">
              {saveState === 'saving' && 'Đang lưu...'}
              {saveState === 'saved' && 'Đã lưu'}
              {saveState === 'error' && 'Lưu lỗi, thử chọn lại'}
            </span>
          )}
          {remaining !== null && (
            <span className={remaining < 60 ? 'clock urgent' : 'clock'}>⏱ {formatClock(remaining)}</span>
          )}
          <button className="ok" onClick={confirmSubmit} disabled={busy === 'submit'}><Send size={18} aria-hidden="true" />
            {gradedOnSubmit ? 'Nộp bài' : 'Kết thúc ôn tập'}
          </button>
        </div>
      )}

      {gradedOnSubmit && !done && (
        <nav className="card q-nav" aria-label="Chọn câu">
          {attempt.questions.map((q, i) => (
            <a key={q.questionId} href={`#q-${i}`} className={q.selectedOptionIds.length ? 'filled' : undefined}>
              {i + 1}
            </a>
          ))}
        </nav>
      )}

      <SystemError error={error} feature="PRACTICE" />

      {attempt.questions.map((q, i) => {
        const locked = done || (!gradedOnSubmit && q.answered)
        return (
          <QuestionCard
            key={q.questionId}
            index={i}
            question={q}
            disabled={locked}
            onChange={(ids) => (gradedOnSubmit ? saveMock(q, ids) : patchQuestion(q.questionId, { selectedOptionIds: ids }))}
            action={
              !gradedOnSubmit && !locked ? (
                <div>
                  <button
                    className="ok"
                    onClick={() => void check(q)}
                    disabled={q.selectedOptionIds.length === 0 || busy === q.questionId}
                  ><Check size={18} aria-hidden="true" /> Kiểm tra</button>
                </div>
              ) : undefined
            }
          />
        )
      })}
    </section>
  )
}
