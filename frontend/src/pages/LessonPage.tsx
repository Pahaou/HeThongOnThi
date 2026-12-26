import { SeaState } from '../components/SeaState'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MarkdownContent } from '../components/MarkdownContent'
import { Link, useNavigate, useParams } from 'react-router'
import { CourseOutline } from '../components/CourseOutline'
import { ProgressBar } from '../components/ProgressBar'
import { VideoPlayer } from '../components/VideoPlayer'
import { api, ApiError, downloadFile } from '../lib/api'
import {
  formatSize,
  type CourseDetail,
  type LessonDetail,
  type LessonProgress,
} from '../lib/courses'
import { ArrowLeft, ArrowRight, CircleCheck, ClipboardCheck, Lightbulb, ListChecks } from 'lucide-react'

// Bài đọc: tự hoàn thành khi cuộn tới cuối bài và đã mở bài ít nhất chừng này
const MIN_READ_MS = 10_000
// Số câu tối đa mỗi lần ôn tập cuối bài
const REVIEW_COUNT = 10

export function LessonPage() {
  const { slug = '', lessonId = '' } = useParams()
  const [course, setCourse] = useState<CourseDetail | null>(null)
  const [lesson, setLesson] = useState<LessonDetail | null>(null)
  const [completed, setCompleted] = useState<Set<string>>(new Set())
  const [error, setError] = useState<{ status?: number; message: string } | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  const [startingReview, setStartingReview] = useState(false)

  useEffect(() => {
    api<CourseDetail>(`/courses/${slug}`)
      .then((c) => {
        setCourse(c)
        setCompleted(new Set(c.enrollment?.completedLessonIds))
      })
      .catch((e: Error) => setError({ message: e.message }))
  }, [slug])

  const enrolled = !!course?.enrollment

  useEffect(() => {
    setLesson(null)
    setError(null)
    api<LessonDetail>(`/lessons/${lessonId}`)
      .then(setLesson)
      .catch((e: Error) =>
        setError({ status: e instanceof ApiError ? e.status : undefined, message: e.message }),
      )
  }, [lessonId])

  // Vừa mở bài thì ghi lại là bài gần nhất, để nút "Học tiếp" mở đúng chỗ
  useEffect(() => {
    if (enrolled && lesson?.id === lessonId) {
      void api(`/lessons/${lessonId}/progress`, { method: 'PUT', body: '{}' }).catch(() => {})
    }
  }, [enrolled, lesson?.id, lessonId])

  const saveProgress = useCallback(
    async (body: { positionSec?: number; completed?: boolean }) => {
      if (!enrolled) return
      const res = await api<LessonProgress>(`/lessons/${lessonId}/progress`, {
        method: 'PUT',
        body: JSON.stringify(body),
      })
      setCompleted((prev) => {
        const next = new Set(prev)
        if (res.completed) next.add(lessonId)
        else next.delete(lessonId)
        return next
      })
    },
    [enrolled, lessonId],
  )

  // Bài đọc (không có video): cuộn tới cuối bài là tự đánh dấu hoàn thành
  const autoRead = enrolled && lesson?.id === lessonId && !(lesson.type === 'VIDEO' && lesson.videoUrl)
  const alreadyDone = completed.has(lessonId)
  useEffect(() => {
    const end = endRef.current
    if (!autoRead || alreadyDone || !end) return
    const openedAt = Date.now()
    let timer: number | undefined
    const observer = new IntersectionObserver(([entry]) => {
      window.clearTimeout(timer)
      if (!entry.isIntersecting) return
      timer = window.setTimeout(() => {
        observer.disconnect()
        void saveProgress({ completed: true }).catch(() => {})
      }, Math.max(0, openedAt + MIN_READ_MS - Date.now()))
    })
    observer.observe(end)
    return () => {
      observer.disconnect()
      window.clearTimeout(timer)
    }
  }, [autoRead, alreadyDone, saveProgress])

  const ordered = useMemo(() => course?.chapters.flatMap((c) => c.lessons) ?? [], [course])

  if (error?.status === 403) {
    return (
      <div className="card stack">
        <h1>Bạn chưa ghi danh khóa học này</h1>
        <p className="muted">Ghi danh để xem bài học và lưu tiến độ.</p>
        <div>
          <Link className="button" to={`/courses/${slug}`}><ArrowLeft size={18} aria-hidden="true" /> Tới trang khóa học</Link>
        </div>
      </div>
    )
  }
  if (error) return <p className="error">{error.message}</p>
  if (!course || !lesson) return <SeaState />

  const index = ordered.findIndex((l) => l.id === lessonId)
  const prev = ordered[index - 1]
  const next = ordered[index + 1]
  const isDone = completed.has(lessonId)
  const chapter = course.chapters.find((c) => c.lessons.some((l) => l.id === lessonId))
  const completedChapters = new Set(course.enrollment?.completedChapterIds)
  const chapterDone = !!chapter && completedChapters.has(chapter.id)
  const chapterLearned = !!chapter?.lessons.every((l) => completed.has(l.id))
  const lastOfChapter = !!chapter && chapter.lessons[chapter.lessons.length - 1].id === lessonId
  const percent = ordered.length ? Math.round((completed.size / ordered.length) * 100) : 0

  const startReview = () =>
    startAttempt('/practice/topic', {
      courseId: course.id,
      lessonId,
      count: Math.min(lesson.reviewCount, REVIEW_COUNT),
    })

  async function startAttempt(path: string, body: object = {}) {
    setStartingReview(true)
    try {
      const attempt = await api<{ id: string }>(path, { method: 'POST', body: JSON.stringify(body) })
      // Ghi bài nguồn và bài kế lên URL để trang kết quả dẫn học tiếp (tải lại trang vẫn còn)
      const qs = new URLSearchParams({ from: lessonId })
      if (next) qs.set('next', next.id)
      navigate(`/practice/${attempt.id}?${qs}`)
    } catch (e) {
      setError({ message: (e as Error).message })
      setStartingReview(false)
    }
  }

  return (
    <div className="learn">
      <article className="learn-main">
        <p className="muted small">
          <Link to={`/courses/${course.slug}`}>{course.title}</Link> / {lesson.chapter.title}
        </p>
        <h1>{lesson.title}</h1>

        {lesson.type === 'VIDEO' && lesson.videoUrl && (
          <VideoPlayer
            key={lesson.id}
            url={lesson.videoUrl}
            title={lesson.title}
            startAt={lesson.progress?.completed ? 0 : (lesson.progress?.positionSec ?? 0)}
            onProgress={(positionSec) => void saveProgress({ positionSec }).catch(() => {})}
            onWatched={() => {
              if (!completed.has(lessonId)) void saveProgress({ completed: true }).catch(() => {})
            }}
          />
        )}
        {lesson.importantNote && (
          <aside className="important-note">
            <strong>
              <Lightbulb size={18} aria-hidden="true" /> Ghi chú quan trọng
            </strong>
            <p>{lesson.importantNote}</p>
          </aside>
        )}
        {lesson.content && (
          <MarkdownContent className="markdown">{lesson.content}</MarkdownContent>
        )}

        {lesson.attachments.length > 0 && (
          <div className="attachments">
            <h2>Tài liệu</h2>
            <ul>
              {lesson.attachments.map((a) => (
                <li key={a.id}>
                  <button
                    className="link"
                    onClick={() =>
                      void downloadFile(`/attachments/${a.id}/download`, a.fileName).catch(
                        (e: Error) => setError({ message: e.message }),
                      )
                    }
                  >
                    {a.fileName}
                  </button>{' '}
                  <span className="muted small">({formatSize(a.size)})</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {enrolled && (
          <div className="complete-box" ref={endRef} role="status">
            {isDone ? (
              <span className="complete-done">
                <CircleCheck size={18} aria-hidden="true" /> Đã hoàn thành bài này
              </span>
            ) : (
              <span className="muted small">
                {autoRead
                  ? 'Đọc hết bài, bài sẽ tự được đánh dấu hoàn thành.'
                  : 'Xem hết video, bài sẽ tự được đánh dấu hoàn thành.'}
              </span>
            )}
          </div>
        )}

        {enrolled && lesson.reviewCount > 0 && (
          <div className="lesson-review">
            <ListChecks size={28} aria-hidden="true" />
            <div>
              <h2>Câu hỏi ôn tập</h2>
              <p className="muted small">
                Làm {Math.min(lesson.reviewCount, REVIEW_COUNT)} câu để ôn lại kiến thức vừa học, có
                giải thích ngay sau mỗi câu.
              </p>
            </div>
            <button className="ok" onClick={() => void startReview()} disabled={startingReview}>
              {startingReview ? 'Đang tạo...' : 'Làm bài ôn tập'}
            </button>
          </div>
        )}

        {enrolled && chapter && lastOfChapter && (
          <div className="lesson-review">
            <ClipboardCheck size={28} aria-hidden="true" />
            <div>
              <h2>Kiểm tra chương</h2>
              <p className="muted small">
                {chapterDone
                  ? 'Bạn đã hoàn thành chương này.'
                  : !lesson.chapterCheckReady
                    ? 'Chưa đủ câu hỏi. Bài kiểm tra sẽ mở khi giảng viên bổ sung câu hỏi cho chương.'
                    : chapterLearned
                      ? 'Làm 10 câu, đúng cả 10 thì hoàn thành chương. Sai câu nào thì làm lại từ đầu với bộ câu mới.'
                      : 'Hoàn thành mọi bài trong chương để mở bài kiểm tra.'}
              </p>
            </div>
            {!chapterDone && lesson.chapterCheckReady && chapterLearned && (
              <button
                className="ok"
                onClick={() => void startAttempt(`/chapters/${chapter.id}/check`)}
                disabled={startingReview}
              >
                {startingReview ? 'Đang tạo...' : 'Làm bài kiểm tra chương'}
              </button>
            )}
          </div>
        )}

        <nav className="lesson-nav">
          {prev ? (
            <Link className="button secondary" to={`/learn/${slug}/${prev.id}`}>
              <ArrowLeft size={16} /> Bài trước
            </Link>
          ) : (
            <span />
          )}
          {next ? (
            <Link className="button ok" to={`/learn/${slug}/${next.id}`}>
              Bài tiếp <ArrowRight size={16} />
            </Link>
          ) : (
            <Link className="button ok" to="/my-courses">
              Quay lại các khóa học
            </Link>
          )}
        </nav>
      </article>

      <aside className="learn-side card">
        <h2>Nội dung</h2>
        {enrolled && (
          <ProgressBar
            percent={percent}
            label={`${completed.size}/${ordered.length} bài (${percent}%)`}
          />
        )}
        <CourseOutline
          slug={course.slug}
          chapters={course.chapters}
          activeLessonId={lessonId}
          completed={enrolled ? completed : undefined}
          completedChapters={completedChapters}
        />
      </aside>
    </div>
  )
}
