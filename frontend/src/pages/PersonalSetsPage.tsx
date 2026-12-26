import { SeaState } from '../components/SeaState'
import { Eyebrow } from '../components/Eyebrow'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api, apiQuestionStream, type StreamedQuestion } from '../lib/api'
import { MarkdownContent } from '../components/MarkdownContent'
import { StreamedQuestions } from '../components/StreamedQuestions'
import type { CourseDetail } from '../lib/courses'
import type { Attempt, PracticeOptions } from '../lib/practice'
import { DIFFICULTY_LABEL, LETTERS, type Difficulty, type QuestionType } from '../lib/questions'
import { ArrowLeft, Eye, Play, Sparkles, Trash } from 'lucide-react'
import { askConfirm } from '../lib/dialog'

interface SetSummary {
  id: string
  title: string
  createdAt: string
  questionCount: number
  lesson: { id: string; title: string } | null
}

interface SetDetail extends SetSummary {
  questions: {
    id: string
    type: QuestionType
    difficulty: Difficulty
    content: string
    explanation: string
    sourceExcerpt: string | null
    reportedAt: string | null
    reportNote: string | null
    options: { id: string; content: string; isCorrect: boolean }[]
  }[]
}

/** FR-28: học viên tự soạn bộ câu bằng AI; chỉ mình thấy, chưa ai kiểm duyệt. */
export function PersonalSetsPage() {
  const { slug = '' } = useParams()
  const navigate = useNavigate()
  const [course, setCourse] = useState<CourseDetail | null>(null)
  const [options, setOptions] = useState<PracticeOptions | null>(null)
  const [sets, setSets] = useState<SetSummary[]>([])
  const [open, setOpen] = useState<SetDetail | null>(null)
  const [source, setSource] = useState<'lesson' | 'text'>('lesson')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [streamed, setStreamed] = useState<StreamedQuestion[]>([])
  /** Số câu đang được AI soạn; 0 khi không soạn */
  const [creating, setCreating] = useState(0)
  const abort = useRef<AbortController>(null)

  const loadSets = useCallback(
    (courseId: string) =>
      api<SetSummary[]>(`/ai/personal-sets?courseId=${courseId}`)
        .then(setSets)
        .catch((e: Error) => setError(e.message)),
    [],
  )

  useEffect(() => {
    api<CourseDetail>(`/courses/${slug}`)
      .then(async (c) => {
        setCourse(c)
        setOptions(await api<PracticeOptions>(`/courses/${c.id}/practice-options`))
        await loadSets(c.id)
      })
      .catch((e: Error) => setError(e.message))
  }, [slug, loadSets])

  async function run<T>(action: () => Promise<T>, done?: (r: T) => void | Promise<void>) {
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      const r = await action()
      await done?.(r)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const { signal } = (abort.current = new AbortController())
    let shown = 0
    setStreamed([])
    setCreating(Number(form.get('count')))
    void run(
      () =>
        apiQuestionStream<{ id: string; created: number; skipped: number; duplicates: number }>(
          '/ai/personal-sets/stream',
          {
            method: 'POST',
            signal,
            body: JSON.stringify({
              courseId: course!.id,
              topicId: form.get('topicId'),
              difficulty: form.get('difficulty'),
              count: Number(form.get('count')),
              ...(source === 'lesson' ? { lessonId: form.get('lessonId') } : { text: form.get('text') }),
            }),
          },
          (q) => {
            shown++
            setStreamed((cur) => [...cur, q])
          },
        ).catch(async (err: unknown) => {
          // Dừng giữa chừng: bộ câu vẫn giữ các câu đã soạn xong
          await loadSets(course!.id)
          if (!signal.aborted) throw err
        }),
      async (r) => {
        if (!r) return setNotice(`Đã hủy.${shown ? ` Giữ lại ${shown} câu đã soạn xong trong bộ câu.` : ''}`)
        const dropped = r.skipped + r.duplicates
        await loadSets(course!.id)
        setOpen(await api<SetDetail>(`/ai/personal-sets/${r.id}`))
        setNotice(`AI đã soạn ${r.created} câu${dropped ? `, bỏ ${dropped} câu lỗi hoặc trùng` : ''}.`)
      },
    ).finally(() => setCreating(0))
  }

  const openSet = (id: string) => run(() => api<SetDetail>(`/ai/personal-sets/${id}`), setOpen)

  if (error && !course) return <p className="error">{error}</p>
  if (!course || !options) return <SeaState />
  const lessons = course.chapters.flatMap((c) => c.lessons)

  return (
    <section className="stack">
      <div className="page-head">
        <div>
          <p className="muted small">
            <Link to={`/courses/${course.slug}/practice`}><ArrowLeft size={16} /> Ôn tập {course.title}</Link>
          </p>
          <h1>
          <Eyebrow>Cá heo AI soạn đề</Eyebrow>
          Bộ câu của tôi
        </h1>
          <p className="muted small">
            Câu do AI soạn riêng cho bạn, <strong>chưa được giảng viên kiểm duyệt</strong>: chỉ bạn thấy, không tính vào
            điểm hay thống kê năng lực. Thấy câu sai thì bấm "Báo câu sai"; thấy câu hay thì đề xuất cho giảng viên.
          </p>
        </div>
      </div>
      {error && <p className="error">{error}</p>}
      {notice && <p className="notice">{notice}</p>}

      <form className="card stack" onSubmit={onCreate}>
        <h2>Soạn bộ câu mới</h2>
        <div className="row">
          <label className="grow">
            Chủ đề
            <select name="topicId" required>
              {options.topics.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Độ khó
            <select name="difficulty" defaultValue="MEDIUM">
              {Object.entries(DIFFICULTY_LABEL).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label>
            Số câu
            <input name="count" type="number" min={1} max={15} defaultValue={5} required />
          </label>
        </div>
        <fieldset className="topic-picks">
          <legend className="small muted">Tài liệu</legend>
          <label className="choice">
            <input type="radio" checked={source === 'lesson'} onChange={() => setSource('lesson')} disabled={!lessons.length} />
            Bài học trong khóa
          </label>
          <label className="choice">
            <input type="radio" checked={source === 'text'} onChange={() => setSource('text')} /> Dán ghi chú / tài liệu của tôi
          </label>
        </fieldset>
        {source === 'lesson' ? (
          <select name="lessonId" required aria-label="Bài học">
            {lessons.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </select>
        ) : (
          <textarea name="text" rows={5} maxLength={20000} required placeholder="Dán nội dung cần ôn..." />
        )}
        <div>
          <button type="submit" className="ai" disabled={busy || options.topics.length === 0}><Sparkles size={18} aria-hidden="true" />
            {creating > 0 ? 'AI đang soạn...' : 'Soạn bằng AI'}
          </button>
        </div>
        {creating > 0 && (
          <StreamedQuestions
            questions={streamed}
            count={creating}
            reading={source === 'lesson' ? 'bài học' : 'ghi chú'}
            onCancel={() => abort.current?.abort()}
          />
        )}
      </form>

      {sets.length === 0 && <p className="muted">Bạn chưa có bộ câu nào.</p>}
      {sets.map((s) => (
        <article key={s.id} className="card stack">
          <div className="chapter-head">
            <div>
              <h2>{s.title}</h2>
              <p className="muted small">
                {s.questionCount} câu · {new Date(s.createdAt).toLocaleDateString('vi-VN')}
                {s.lesson && ` · bài "${s.lesson.title}"`}
              </p>
            </div>
            <div className="row tight">
              <button className="ok" disabled={busy || s.questionCount === 0}
                onClick={() =>
                  void run(
                    () => api<Attempt>(`/ai/personal-sets/${s.id}/practice`, { method: 'POST' }),
                    (a) => navigate(`/practice/${a.id}`),
                  )
                }
              ><Play size={18} aria-hidden="true" /> Ôn bộ này</button>
              <button className="secondary" onClick={() => void (open?.id === s.id ? setOpen(null) : openSet(s.id))}><Eye size={18} aria-hidden="true" />
                {open?.id === s.id ? 'Ẩn câu' : 'Xem câu'}
              </button>
              <button
                className="link danger small"
                onClick={async () => {
                  if (!await askConfirm(`Xóa bộ "${s.title}"?`)) return
                  void run(
                    () => api(`/ai/personal-sets/${s.id}`, { method: 'DELETE' }),
                    async () => {
                      if (open?.id === s.id) setOpen(null)
                      await loadSets(course.id)
                    },
                  )
                }}
              ><Trash size={16} aria-hidden="true" /> Xóa</button>
            </div>
          </div>
          {open?.id === s.id &&
            open.questions.map((q, i) => (
              <div key={q.id} className="question-card">
                <div className="question-meta">
                  <strong>Câu {i + 1}</strong>
                  <span className="badge warn">AI tạo – chưa kiểm duyệt</span>
                  {q.reportedAt && <span className="badge wrong">Bạn đã báo sai</span>}
                </div>
                <MarkdownContent className="question-content pre-line">{q.content}</MarkdownContent>
                <ul className="answer-list">
                  {q.options.map((o, j) => (
                    <li key={o.id} className={o.isCorrect ? 'correct' : undefined}>
                      <span className="option-letter">{LETTERS[j]}</span> <MarkdownContent>{o.content}</MarkdownContent>
                      {o.isCorrect && <span className="sr-only"> (đúng)</span>}
                    </li>
                  ))}
                </ul>
                {q.explanation && <div className="muted small pre-line">Giải thích: <MarkdownContent>{q.explanation}</MarkdownContent></div>}
                {q.sourceExcerpt && (
                  <blockquote className="source-excerpt small">
                    <strong>Căn cứ:</strong> {q.sourceExcerpt}
                  </blockquote>
                )}
                <div className="row tight">
                  <button
                    className="secondary small"
                    disabled={busy}
                    onClick={() => {
                      const note = prompt('Câu này sai ở đâu? (không bắt buộc)')
                      if (note === null) return
                      void run(
                        () =>
                          api(`/ai/personal-questions/${q.id}/report`, {
                            method: 'POST',
                            body: JSON.stringify({ note: note || undefined }),
                          }),
                        () => openSet(s.id),
                      )
                    }}
                  >
                    Báo câu sai
                  </button>
                  <button
                    className="link small"
                    disabled={busy}
                    onClick={() =>
                      void run(
                        () => api(`/ai/personal-questions/${q.id}/propose`, { method: 'POST' }),
                        () => setNotice('Đã gửi đề xuất cho giảng viên. Câu sẽ vào ngân hàng chung nếu được duyệt.'),
                      )
                    }
                  >
                    Đề xuất cho giảng viên
                  </button>
                </div>
              </div>
            ))}
        </article>
      ))}
    </section>
  )
}
