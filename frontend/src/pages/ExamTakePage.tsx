import { SystemError } from '../components/SystemError'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { clearLocal, loadLocal, markSynced, saveLocal, type LocalAnswer } from '../lib/answer-store'
import { api, ApiError } from '../lib/api'
import type { ExamAttemptView, ExamQuestion } from '../lib/exams'
import { useExamGuard } from '../lib/exam-guard'
import { clearFlags, loadFlags, saveFlags } from '../lib/flags'
import ConfirmDialog from '../components/ConfirmDialog'
import { MarkdownContent } from '../components/MarkdownContent'
import { ArrowLeft, Check, Flag, Maximize, Play, Send } from 'lucide-react'
import { isFlagKey, isTypingTarget, isWarningTime, nextQuestionIndex, optionIndexForKey, pickCurrent, shouldHandleExamKey } from '../lib/exam-keys'
import { formatClock, formatDateTime } from '../lib/practice'
import { LETTERS } from '../lib/questions'

// Tự lưu định kỳ những câu chưa gửi được (roadmap: 5-10 giây)
const AUTOSAVE_MS = 7000
// Gom các lần chọn liên tiếp thành một request
const DEBOUNCE_MS = 400

/** Mỗi tab một mã phiên; server chỉ cho phiên mới nhất ghi bài. */
function sessionIdFor(examId: string): string {
  const key = `exam-session:${examId}`
  try {
    const existing = sessionStorage.getItem(key)
    if (existing) return existing
    const id = crypto.randomUUID()
    sessionStorage.setItem(key, id)
    return id
  } catch {
    return crypto.randomUUID()
  }
}

export function ExamTakePage() {
  const { id = '' } = useParams()
  const [view, setView] = useState<ExamAttemptView | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [remaining, setRemaining] = useState<number | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [offline, setOffline] = useState(!navigator.onLine)
  const [sessionLost, setSessionLost] = useState(false)
  const [pendingCount, setPendingCount] = useState(0)
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null)
  const [waitingToSubmit, setWaitingToSubmit] = useState(false)

  const sessionId = useRef(sessionIdFor(id))
  // Lệch giữa giờ server và giờ máy, để đếm ngược và đóng dấu thời gian theo giờ server
  const clockOffset = useRef(0)
  // Các câu chưa gửi được lên server, theo questionId
  const pending = useRef(new Map<string, LocalAnswer>())
  const flushing = useRef(false)
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null)
  const submitted = useRef(false)
  const submitting_ = useRef(false)

  const serverNow = () => Date.now() + clockOffset.current
  const guard = useExamGuard(id, sessionId.current, view?.status === 'IN_PROGRESS' && !sessionLost, serverNow)
  const clearGuard = guard.clear

  /** Áp trạng thái từ server, gộp với bản lưu trên máy (bản nào chọn sau thắng). */
  const applyServer = useCallback(
    async (v: ExamAttemptView) => {
      clockOffset.current = new Date(v.serverNow).getTime() - Date.now()
      if (v.status !== 'IN_PROGRESS') {
        submitted.current = true
        pending.current.clear()
        setPendingCount(0)
        clearGuard()
        await clearLocal(id)
        setView(v)
        return
      }
      const local = await loadLocal(id)
      const byQuestion = new Map(local.map((l) => [l.questionId, l]))
      pending.current.clear()
      const questions = v.questions.map((q) => {
        const l = byQuestion.get(q.questionId)
        const serverAt = q.clientSavedAt ? new Date(q.clientSavedAt).getTime() : -1
        if (l && l.clientSavedAt > serverAt) {
          pending.current.set(q.questionId, { ...l, synced: false })
          return { ...q, selectedOptionIds: l.selectedOptionIds }
        }
        return q
      })
      setPendingCount(pending.current.size)
      setView({ ...v, questions })
    },
    [id, clearGuard],
  )

  const reload = useCallback(async () => {
    await applyServer(await api<ExamAttemptView>(`/exams/${id}/attempt`))
  }, [id, applyServer])

  /** Gửi các câu chưa đồng bộ. Mất mạng thì giữ lại để lần sau gửi tiếp. */
  const flush = useCallback(async (): Promise<boolean> => {
    if (flushing.current || submitted.current || pending.current.size === 0) return pending.current.size === 0
    flushing.current = true
    const batch = [...pending.current.values()]
    try {
      await api(`/exams/${id}/attempt/answers`, {
        method: 'PUT',
        body: JSON.stringify({
          sessionId: sessionId.current,
          answers: batch.map((a) => ({
            questionId: a.questionId,
            selectedOptionIds: a.selectedOptionIds,
            clientSavedAt: new Date(a.clientSavedAt).toISOString(),
          })),
        }),
      })
      for (const a of batch) {
        // Thí sinh đổi ý trong lúc đang gửi thì giữ bản mới để gửi tiếp
        if (pending.current.get(a.questionId)?.clientSavedAt === a.clientSavedAt) pending.current.delete(a.questionId)
        await markSynced(a)
      }
      setOffline(false)
      setLastSavedAt(new Date())
      return pending.current.size === 0
    } catch (e) {
      if (!(e instanceof ApiError)) {
        setOffline(true)
      } else if (e.code === 'SESSION_REPLACED') {
        setSessionLost(true)
      } else if (e.code === 'ATTEMPT_SUBMITTED') {
        await reload().catch(() => {})
      } else {
        setError(e)
      }
      return false
    } finally {
      flushing.current = false
      setPendingCount(pending.current.size)
    }
  }, [id, reload])

  const start = useCallback(async () => {
    // start trả về bài đang làm nếu đã bắt đầu, và giành phiên ghi bài cho tab này
    const v = await api<ExamAttemptView>(`/exams/${id}/start`, {
      method: 'POST',
      body: JSON.stringify({ sessionId: sessionId.current }),
    })
    setSessionLost(false)
    await applyServer(v)
  }, [id, applyServer])

  useEffect(() => {
    start()
      .then(() => flush())
      .catch((e: Error) => (e instanceof ApiError ? setError(e) : setOffline(true)))
  }, [start, flush])

  // Tự lưu định kỳ, gửi bù ngay khi có mạng lại, cảnh báo nếu đóng trang khi còn câu chưa gửi
  useEffect(() => {
    const timer = setInterval(() => void flush(), AUTOSAVE_MS)
    const onOnline = () => {
      setOffline(false)
      void flush()
    }
    const onOffline = () => setOffline(true)
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pending.current.size > 0 && !submitted.current) e.preventDefault()
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      clearInterval(timer)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [flush])

  const submit = useCallback(async () => {
    if (submitted.current || submitting_.current) return // chặn nộp hai lần đồng bộ, không đợi render
    submitting_.current = true
    setSubmitting(true)
    try {
      // Gửi hết câu còn chờ trước khi nộp; còn mất mạng thì đợi
      if (!(await flush())) {
        setWaitingToSubmit(true)
        return
      }
      const v = await api<ExamAttemptView>(`/exams/${id}/attempt/submit`, {
        method: 'POST',
        body: JSON.stringify({ sessionId: sessionId.current }),
      })
      setWaitingToSubmit(false)
      clearFlags(id)
      setConfirmOpen(false) // hết giờ tự nộp khi hộp thoại đang mở: đóng nó để thấy kết quả
      await applyServer(v)
      document.querySelector('main')?.scrollTo({ top: 0 })
    } catch (e) {
      if (!(e instanceof ApiError)) {
        setOffline(true)
        setWaitingToSubmit(true)
      } else if (e.code === 'SESSION_REPLACED') {
        setSessionLost(true)
      } else {
        setError(e)
      }
    } finally {
      submitting_.current = false
      setSubmitting(false)
    }
  }, [id, flush, applyServer])

  // Mất phiên khi đang cuộn giữa đề: đưa thí sinh lên chỗ thông báo
  useEffect(() => {
    if (sessionLost) document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' })
  }, [sessionLost])

  // Đang chờ mạng để nộp: có mạng lại thì nộp luôn
  useEffect(() => {
    if (waitingToSubmit && !offline) void submit()
  }, [waitingToSubmit, offline, submit])

  // Hỏi trạng thái định kỳ: nhận hạn nộp mới khi được gia hạn, hoặc biết bài đã bị nộp
  const inProgress = view?.status === 'IN_PROGRESS'
  useEffect(() => {
    if (!inProgress) return
    const poll = async () => {
      try {
        const s = await api<{ status: string; deadlineAt: string; serverNow: string }>(`/exams/${id}/attempt/status`)
        clockOffset.current = new Date(s.serverNow).getTime() - Date.now()
        if (s.status !== 'IN_PROGRESS') await reload()
        else setView((v) => (v && v.deadlineAt !== s.deadlineAt ? { ...v, deadlineAt: s.deadlineAt } : v))
      } catch {
        // mất mạng: lần sau hỏi lại
      }
    }
    const timer = setInterval(() => void poll(), 20_000)
    return () => clearInterval(timer)
  }, [inProgress, id, reload])

  const deadline = view?.status === 'IN_PROGRESS' ? view.deadlineAt : null
  useEffect(() => {
    if (!deadline) return setRemaining(null)
    const end = new Date(deadline).getTime()
    const tick = () => {
      const left = (end - (Date.now() + clockOffset.current)) / 1000
      setRemaining(Math.max(0, left))
      if (left <= 0 && !submitted.current) void submit()
    }
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [deadline, submit])

  // Phím tắt: một handler duy nhất; thêm phím mới bằng một nhánh nữa trong onKey.
  const [flags, setFlags] = useState(() => loadFlags(id))
  const [confirmOpen, setConfirmOpen] = useState(false)
  function toggleFlag(qid: string) {
    const next = new Set(flags)
    if (!next.delete(qid)) next.add(qid)
    setFlags(next)
    saveFlags(id, next)
  }
  const keyCtx = useRef<{ questions: ExamQuestion[]; choose: (q: ExamQuestion, optionId: string) => void; toggleFlag: (qid: string) => void; sessionLost: boolean; submitting: boolean; dialogOpen: boolean } | null>(null)
  keyCtx.current = null // chỉ được gán lại ở lần render có đề đang làm; tránh ngữ cảnh cũ sau khi nộp/đóng/đang tải
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const ctx = keyCtx.current
      if (
        !ctx ||
        !shouldHandleExamKey({
          dialogOpen: ctx.dialogOpen,
          inProgress: true,
          submitting: ctx.submitting,
          submitted: submitted.current,
          sessionLost: ctx.sessionLost,
          typing: isTypingTarget(document.activeElement),
          modifier: e.ctrlKey || e.altKey || e.metaKey,
          repeat: e.repeat,
        })
      )
        return
      const cards = [...document.querySelectorAll<HTMLElement>('article.question-card')]
      const stickyBottom = document.querySelector('.exam-bar')?.getBoundingClientRect().bottom ?? 0
      const cur = pickCurrent(
        cards.findIndex((c) => c.contains(document.activeElement)),
        cards.map((c) => c.getBoundingClientRect()),
        stickyBottom,
        window.innerHeight,
      )
      if (cur === -1) return
      // Đang đứng trên ô chọn: để trình duyệt tự xử lý mũi tên (chuyển giữa các phương án)
      const onChoice = document.activeElement instanceof HTMLInputElement && /^(radio|checkbox)$/.test(document.activeElement.type)
      if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !onChoice) {
        const target = cards[nextQuestionIndex(cur, e.key, cards.length)]
        if (!target) return
        e.preventDefault()
        target.focus({ preventScroll: true })
        target.scrollIntoView({ block: 'start' })
        return
      }
      const q = ctx.questions[cur]
      if (q && isFlagKey(e.key)) {
        e.preventDefault()
        ctx.toggleFlag(q.questionId)
        return
      }
      const idx = q ? optionIndexForKey(e.key, q.options.length) : null
      if (q && idx !== null) {
        e.preventDefault()
        ctx.choose(q, q.options[idx].id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (error && !view) {
    return (
      <div className="card stack">
        <SystemError error={error} feature="EXAM" />
        <div>
          <Link className="button secondary" to="/exams"><ArrowLeft size={18} aria-hidden="true" /> Về danh sách kỳ thi</Link>
        </div>
      </div>
    )
  }
  if (!view) {
    return <p className="muted">{offline ? 'Không có mạng, chưa tải được đề. Hãy kiểm tra kết nối.' : 'Đang tải đề...'}</p>
  }

  if (view.status !== 'IN_PROGRESS') {
    return (
      <section className="stack">
        <h1>{view.exam.title}</h1>
        <div className="card result-box">
          {view.score !== null ? (
            <>
              <div className="score">
                {view.score}
                <span>/10</span>
              </div>
              <p>
                Đúng <strong>{view.correctCount}</strong>/{view.totalCount} câu
              </p>
            </>
          ) : (
            <div>
              <p>
                <strong>Bạn đã nộp bài</strong>
                {view.submittedAt && ` lúc ${formatDateTime(view.submittedAt)}`}.
              </p>
              <p className="muted">Điểm sẽ công bố sau khi kỳ thi đóng lúc {formatDateTime(view.exam.closesAt)}.</p>
            </div>
          )}
        </div>
        <div>
          <Link className="button secondary" to="/exams"><ArrowLeft size={18} aria-hidden="true" /> Về danh sách kỳ thi</Link>
        </div>
      </section>
    )
  }

  const answered = view.questions.filter((q) => q.selectedOptionIds.length > 0).length

  function choose(q: ExamQuestion, optionId: string) {
    if (sessionLost) return
    const current = new Set(q.selectedOptionIds)
    const ids =
      q.type === 'MULTIPLE'
        ? current.has(optionId)
          ? [...current].filter((x) => x !== optionId)
          : [...current, optionId]
        : [optionId]
    const local: LocalAnswer = {
      key: `${id}:${q.questionId}`,
      examId: id,
      questionId: q.questionId,
      selectedOptionIds: ids,
      clientSavedAt: serverNow(),
      synced: false,
    }
    setView(
      (v) =>
        v && { ...v, questions: v.questions.map((x) => (x.questionId === q.questionId ? { ...x, selectedOptionIds: ids } : x)) },
    )
    pending.current.set(q.questionId, local)
    setPendingCount(pending.current.size)
    void saveLocal(local)
    if (debounce.current) clearTimeout(debounce.current)
    debounce.current = setTimeout(() => void flush(), DEBOUNCE_MS)
  }

  if (inProgress) keyCtx.current = { questions: view.questions, choose, toggleFlag, sessionLost, submitting, dialogOpen: confirmOpen }

  const flaggedCount = view.questions.filter((q) => flags.has(q.questionId)).length
  const left = view.totalCount - answered
  const confirmMsg =
    (left > 0 ? `Còn ${left} câu chưa làm. ` : 'Bạn đã làm hết các câu. ') +
    (flaggedCount > 0 ? `${flaggedCount} câu đang đánh dấu. ` : '') +
    'Nộp rồi không sửa được.'
  // Hộp thoại <dialog> không làm cửa sổ mất focus nên không cần guard.quietly như confirm() gốc.
  function confirmSubmit() {
    setConfirmOpen(true)
  }
  function doSubmit() {
    setConfirmOpen(false)
    if (submitting || sessionLost) return
    void submit()
  }

  let saveText = ''
  if (sessionLost) saveText = 'Tạm dừng: bài đang mở ở nơi khác'
  else if (pendingCount > 0) saveText = offline ? `${pendingCount} câu chờ gửi` : 'Đang lưu...'
  else if (lastSavedAt) saveText = `Đã lưu lúc ${lastSavedAt.toLocaleTimeString('vi-VN')}`

  return (
    <section className="stack">
      <h1>{view.exam.title}</h1>

      {guard.warning && (
        <div className="card banner banner-danger" role="alert">
          <p>
            <strong>{guard.warning}</strong>
            {guard.violations > 0 && ` (đã ghi nhận ${guard.violations} lần)`}
          </p>
          <button className="secondary" onClick={guard.dismissWarning}><Check size={18} aria-hidden="true" /> Đã hiểu</button>
        </div>
      )}
      {!guard.fullscreen && !sessionLost && (
        <div className="card banner" role="status">
          <p>Hãy làm bài ở chế độ toàn màn hình. Rời trang, chuyển cửa sổ hay copy/paste đều được ghi lại.</p>
          <button onClick={guard.enterFullscreen}><Maximize size={18} aria-hidden="true" /> Vào toàn màn hình</button>
        </div>
      )}
      {sessionLost && (
        <div className="card banner banner-warn" role="alert">
          <p>
            <strong>Bài thi đang được mở ở thiết bị hoặc tab khác.</strong> Tab này tạm dừng ghi bài để hai nơi không ghi đè nhau.
          </p>
          <button onClick={() => void start().then(() => flush()).catch(setError)}><Play size={18} aria-hidden="true" /> Tiếp tục làm ở đây</button>
        </div>
      )}
      {offline && !sessionLost && (
        <div className="card banner banner-warn" role="status">
          <p>
            <strong>Mất kết nối.</strong> Đáp án vẫn được lưu trên máy này
            {pendingCount > 0 && ` (${pendingCount} câu chờ gửi)`} và sẽ tự gửi khi có mạng lại. Đừng đóng trang.
          </p>
        </div>
      )}
      {waitingToSubmit && (
        <div className="card banner banner-warn" role="status">
          <p>
            <strong>Đang chờ mạng để nộp bài.</strong> Hãy giữ trang mở; bài sẽ được nộp ngay khi có kết nối.
          </p>
        </div>
      )}

      <div className="card exam-bar">
        <span>
          Đã làm {answered}/{view.totalCount}
        </span>
        <SaveStatus text={saveText} className={offline || sessionLost ? 'small error' : 'muted small'} />
        {remaining !== null && (
          <span className={remaining < 60 ? 'clock urgent final' : isWarningTime(remaining) ? 'clock urgent' : 'clock'} aria-label="Thời gian còn lại">
            ⏱ {formatClock(remaining)}
          </span>
        )}
        <button className="ok" onClick={confirmSubmit} disabled={submitting || sessionLost}><Send size={18} aria-hidden="true" />
          Nộp bài
        </button>
      </div>

      <p className="muted small exam-keys-hint">Phím A–H chọn đáp án · ←/→ chuyển câu · M đánh dấu</p>
      {inProgress && <ConfirmDialog open={confirmOpen} title="Nộp bài?" message={confirmMsg} confirmLabel="Nộp bài" onConfirm={doSubmit} onCancel={() => setConfirmOpen(false)} />}

      <nav className="card q-nav" aria-label="Chọn câu">
        {view.questions.map((q, i) => (
          <a
            key={q.questionId}
            href={`#q-${i}`}
            onClick={() => document.getElementById(`q-${i}`)?.focus({ preventScroll: true })}
            className={[q.selectedOptionIds.length ? 'filled' : '', flags.has(q.questionId) ? 'flagged' : ''].filter(Boolean).join(' ') || undefined}
            aria-label={`Câu ${i + 1}${flags.has(q.questionId) ? ' (đã đánh dấu)' : ''}`}>
            {i + 1}
          </a>
        ))}
      </nav>

      <SystemError error={error} feature="EXAM" />

      {view.questions.map((q, i) => {
        const multi = q.type === 'MULTIPLE'
        const chosen = new Set(q.selectedOptionIds)
        return (
          <article key={q.questionId} id={`q-${i}`} className="card question-card" tabIndex={-1}>
            <div className="question-meta">
              <strong>Câu {i + 1}</strong>
              {multi && <span className="badge">Chọn nhiều đáp án</span>}
              <button type="button" className="secondary flag-btn" aria-pressed={flags.has(q.questionId)} onClick={() => toggleFlag(q.questionId)}>
                <Flag size={14} aria-hidden /> Đánh dấu
              </button>
            </div>
            <MarkdownContent className="question-content pre-line">{q.content}</MarkdownContent>
            <ul className="answer-list pick">
              {q.options.map((o, j) => (
                <li key={o.id} className={chosen.has(o.id) ? 'chosen' : undefined}>
                  <label className="choice">
                    <input
                      type={multi ? 'checkbox' : 'radio'}
                      name={`q-${q.questionId}`}
                      checked={chosen.has(o.id)}
                      disabled={sessionLost}
                      onChange={() => choose(q, o.id)}
                    />
                    <span className="option-letter">{LETTERS[j]}</span>
                    <MarkdownContent>{o.content}</MarkdownContent>
                  </label>
                </li>
              ))}
            </ul>
          </article>
        )
      })}
    </section>
  )
}

// Fade 150 ms mỗi khi nội dung đổi; không remount để transition chạy được
function SaveStatus({ text, className }: { text: string; className: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    // Fade 150 ms mỗi lần chữ đổi; Web Animations chạy lại được kể cả khi animation trước chưa xong
    ref.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' })
  }, [text])
  return (
    <span ref={ref} className={`${className} fade-status`} aria-live="polite">
      {text}
    </span>
  )
}
