import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Check, Plus, Search, Trash } from 'lucide-react'
import { MarkdownContent } from '../../components/MarkdownContent'
import { api } from '../../lib/api'
import { CHAPTER_CHECK_COUNT, type FixedQuestion, type ManageChapter } from '../../lib/courses'
import { LETTERS, type QuestionList, type Topic } from '../../lib/questions'

/** Danh sách câu kiểm tra kèm đáp án; dùng cho giảng viên và admin duyệt bài. */
export function FixedQuestionList({
  questions,
  onRemove,
}: {
  questions: { question: FixedQuestion }[]
  onRemove?: (id: string) => void
}) {
  return (
    <ol className="fixed-questions">
      {questions.map(({ question: q }) => (
        <li key={q.id}>
          <MarkdownContent className="pre-line">{q.content}</MarkdownContent>
          <ul className="answer-list">
            {q.options.map((o, i) => (
              <li key={i} className={o.isCorrect ? 'correct' : undefined}>
                <span className="option-letter">{LETTERS[i]}</span> <MarkdownContent>{o.content}</MarkdownContent>
                {o.isCorrect && <span className="sr-only"> (đúng)</span>}
              </li>
            ))}
          </ul>
          {onRemove && (
            <button type="button" className="link danger" onClick={() => onRemove(q.id)}>
              <Trash size={16} aria-hidden="true" /> Bỏ khỏi bài kiểm tra
            </button>
          )}
        </li>
      ))}
    </ol>
  )
}

/** Chọn đúng 10 câu cố định cho bài kiểm tra chương từ ngân hàng câu hỏi của khóa. */
export function ChapterQuestions({
  chapter,
  bankCourseId,
  used,
  readOnly,
  onChange,
}: {
  chapter: ManageChapter
  /** Khóa giữ ngân hàng câu hỏi (bản sửa dùng của khóa gốc) */
  bankCourseId: string
  /** Câu đã dùng ở mọi chương của khóa */
  used: ReadonlySet<string>
  readOnly: boolean
  onChange: (questionIds: string[]) => Promise<void>
}) {
  const ids = chapter.fixedQuestions.map((f) => f.question.id)
  const full = ids.length === CHAPTER_CHECK_COUNT
  const [open, setOpen] = useState(false)
  const [topics, setTopics] = useState<Topic[]>([])
  const [topicId, setTopicId] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [list, setList] = useState<QuestionList | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const picking = open && !readOnly && !full

  useEffect(() => {
    if (!picking) return
    api<Topic[]>(`/manage/courses/${bankCourseId}/topics`)
      .then(setTopics)
      .catch((e: Error) => setError(e.message))
  }, [picking, bankCourseId])

  useEffect(() => {
    if (!picking) return
    let stale = false
    const timer = setTimeout(() => {
      const qs = new URLSearchParams({ status: 'ACTIVE', page: String(page), pageSize: '10' })
      if (topicId) qs.set('topicId', topicId)
      if (q.trim()) qs.set('q', q.trim())
      api<QuestionList>(`/manage/courses/${bankCourseId}/questions?${qs}`)
        .then((l) => !stale && setList(l))
        .catch((e: Error) => !stale && setError(e.message))
    }, 300)
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [picking, bankCourseId, topicId, q, page])

  async function save(next: string[]) {
    setBusy(true)
    await onChange(next)
    setBusy(false)
  }

  return (
    <details className="chapter-questions" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        Câu kiểm tra chương{' '}
        <span className={full ? 'badge ok' : 'badge warn'}>
          {ids.length}/{CHAPTER_CHECK_COUNT}
        </span>
        {!full && <span className="muted small"> Còn thiếu {CHAPTER_CHECK_COUNT - ids.length} câu</span>}
      </summary>
      <FixedQuestionList
        questions={chapter.fixedQuestions}
        onRemove={readOnly || busy ? undefined : (id) => void save(ids.filter((x) => x !== id))}
      />
      {picking && (
        <div className="stack">
          <div className="row">
            <label>
              Chủ đề
              <select value={topicId} onChange={(e) => { setTopicId(e.target.value); setPage(1) }}>
                <option value="">Tất cả chủ đề</option>
                {topics.map((t) => (
                  <option key={t.id} value={t.id}>{t.name} ({t.questionCount})</option>
                ))}
              </select>
            </label>
            <label>
              <span><Search size={16} aria-hidden="true" /> Tìm trong câu hỏi</span>
              <input type="search" value={q} maxLength={200} onChange={(e) => { setQ(e.target.value); setPage(1) }} />
            </label>
          </div>
          {error && <p className="error">{error}</p>}
          {list?.total === 0 && (
            <p className="muted">
              Không có câu nào. Thêm câu ở <Link to={`/manage/courses/${bankCourseId}/questions`}>Ngân hàng câu hỏi</Link> rồi quay lại chọn.
            </p>
          )}
          <ul className="lesson-list">
            {list?.items.map((item) => (
              <li key={item.id} className="lesson-row">
                <MarkdownContent>{item.content}</MarkdownContent>
                {used.has(item.id) ? (
                  <span className="muted small"><Check size={16} aria-hidden="true" /> Đã dùng</span>
                ) : (
                  <button type="button" className="secondary small" disabled={busy} onClick={() => void save([...ids, item.id])}>
                    <Plus size={16} aria-hidden="true" /> Chọn
                  </button>
                )}
              </li>
            ))}
          </ul>
          {list && list.total > list.pageSize && (
            <div className="row">
              <button type="button" className="secondary small" disabled={page === 1} onClick={() => setPage(page - 1)}>Trang trước</button>
              <span className="muted small">Trang {page}/{Math.ceil(list.total / list.pageSize)}</span>
              <button type="button" className="secondary small" disabled={page * list.pageSize >= list.total} onClick={() => setPage(page + 1)}>Trang sau</button>
            </div>
          )}
        </div>
      )}
    </details>
  )
}
