import { Link } from 'react-router'
import { formatDuration, type OutlineChapter } from '../lib/courses'
import { Check, CircleCheck, CirclePlay, FileText } from 'lucide-react'

export function CourseOutline({
  slug,
  chapters,
  activeLessonId,
  completed,
  completedChapters,
}: {
  slug: string
  chapters: OutlineChapter[]
  activeLessonId?: string
  /** Id các bài đã hoàn thành; không truyền thì không hiện dấu tích */
  completed?: ReadonlySet<string>
  /** Id các chương đã hoàn thành (học hết bài và qua bài kiểm tra chương) */
  completedChapters?: ReadonlySet<string>
}) {
  // mở sẵn chương đang học: chứa bài đang xem, hoặc chương đầu tiên chưa xong
  const open = Math.max(
    0,
    chapters.findIndex((ch) => (activeLessonId ? ch.lessons.some((l) => l.id === activeLessonId) : ch.lessons.some((l) => !completed?.has(l.id)))),
  )
  return (
    <ol className="outline">
      {chapters.map((ch, i) => {
        // Chương hoàn thành: ô tròn được tô kín và đổi số thành dấu tích
        const chapterDone = !!completedChapters?.has(ch.id)
        return (
        <li key={ch.id}>
          <details className="shell-chapter" open={i === open}>
          <summary className="outline-chapter">
            <svg className="shell-icon" viewBox="0 0 40 34" aria-hidden="true" stroke="#a8627a" strokeWidth="1.5" strokeLinejoin="round">
              <path d="M4 26 Q20 36 36 26 L28 30 H12 Z" fill="#f2aac0" />
              <circle cx="20" cy="24" r="5" fill="#fff" />
              <path className="lid" d="M4 26 C0 10 12 2 20 2 C28 2 40 10 36 26 Q20 32 4 26 M20 29 V4 M12 28 L9 9 M28 28 L31 9" fill="#fbd0dc" />
            </svg>
            <span className={chapterDone ? 'chapter-bubble done' : 'chapter-bubble'} aria-hidden="true">
              {chapterDone ? <Check size={18} strokeWidth={3} /> : i + 1}
            </span>
            <span>
              <span className="sr-only">Chương {i + 1}{chapterDone ? ', đã hoàn thành' : ''}. </span>
              {ch.title}
            </span>
          </summary>
          <ol>
            {ch.lessons.map((l) => {
              const done = completed?.has(l.id)
              return (
                <li key={l.id}>
                  <Link
                    to={`/learn/${slug}/${l.id}`}
                    className={l.id === activeLessonId ? 'active' : undefined}
                  >
                    <span className={done ? 'lesson-icon done' : 'lesson-icon'}>
                      {done ? <CircleCheck size={16} /> : l.type === 'VIDEO' ? <CirclePlay size={16} /> : <FileText size={16} />}
                    </span>
                    <span className="lesson-title">{l.title}</span>
                    {l.durationSec > 0 && (
                      <span className="muted small">{formatDuration(l.durationSec)}</span>
                    )}
                  </Link>
                </li>
              )
            })}
          </ol>
          </details>
        </li>
        )
      })}
    </ol>
  )
}
