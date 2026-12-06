import { Link } from 'react-router'
import { formatDuration, type OutlineChapter } from '../lib/courses'
import { CircleCheck, CirclePlay, FileText } from 'lucide-react'

export function CourseOutline({
  slug,
  chapters,
  activeLessonId,
  completed,
}: {
  slug: string
  chapters: OutlineChapter[]
  activeLessonId?: string
  /** Id các bài đã hoàn thành; không truyền thì không hiện dấu tích */
  completed?: ReadonlySet<string>
}) {
  return (
    <ol className="outline">
      {chapters.map((ch, i) => {
        // Chương học xong: ô tròn được tô kín như đã chọn đáp án
        const chapterDone = !!completed && ch.lessons.length > 0 && ch.lessons.every((l) => completed.has(l.id))
        return (
        <li key={ch.id}>
          <div className="outline-chapter">
            <span className={chapterDone ? 'chapter-bubble done' : 'chapter-bubble'} aria-hidden="true">
              {i + 1}
            </span>
            <span>
              <span className="sr-only">Chương {i + 1}{chapterDone ? ', đã học xong' : ''}. </span>
              {ch.title}
            </span>
          </div>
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
        </li>
        )
      })}
    </ol>
  )
}
