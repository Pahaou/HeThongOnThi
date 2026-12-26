import { X } from 'lucide-react'
import type { StreamedQuestion } from '../lib/api'
import { LETTERS } from '../lib/questions'
import { MarkdownContent } from './MarkdownContent'

/** Tiến độ AI soạn câu: dòng trạng thái, các câu đã xong và khung xương cho câu đang chờ. */
export function StreamedQuestions({
  questions,
  count,
  reading,
  onCancel,
}: {
  questions: StreamedQuestion[]
  /** Số câu đã yêu cầu */
  count: number
  /** Thứ AI đọc trước khi viết câu đầu tiên, vd. "bài học" */
  reading: string
  onCancel: () => void
}) {
  const done = questions.length
  return (
    <div className="stack">
      <div className="row tight">
        <p className="muted" role="status">
          {done === 0 ? `Đang đọc ${reading}…` : done < count ? `Đang soạn câu ${done + 1}/${count}…` : 'Đang hoàn tất…'}
        </p>
        <button type="button" className="secondary small" onClick={onCancel}>
          <X size={16} aria-hidden="true" /> Hủy
        </button>
      </div>
      {questions.map((q, i) => (
        <div key={q.id} className="question-card">
          <strong>Câu {i + 1}</strong>
          <MarkdownContent className="question-content pre-line">{q.content}</MarkdownContent>
          <ul className="answer-list">
            {q.options.map((o, j) => (
              <li key={j} className={o.isCorrect ? 'correct' : undefined}>
                <span className="option-letter">{LETTERS[j]}</span> <MarkdownContent>{o.content}</MarkdownContent>
                {o.isCorrect && <span className="sr-only"> (đúng)</span>}
              </li>
            ))}
          </ul>
        </div>
      ))}
      {Array.from({ length: Math.min(2, count - done) }, (_, i) => (
        <div key={i} className="question-card question-skeleton" aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>
      ))}
    </div>
  )
}
