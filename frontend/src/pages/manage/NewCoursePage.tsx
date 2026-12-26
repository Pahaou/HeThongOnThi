import { ArrowDown, ArrowLeft, ArrowUp, Plus, Rocket, Trash } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '../../auth/auth-context'
import { DraftState } from '../../components/DraftState'
import { Eyebrow } from '../../components/Eyebrow'
import { MaintenanceNotice } from '../../components/Maintenance'
import { SeaState } from '../../components/SeaState'
import { SystemError } from '../../components/SystemError'
import { api, ApiError } from '../../lib/api'
import type { CourseLevel } from '../../lib/courses'
import {
  emptyLesson,
  isCourseContent,
  lessonErrors,
  readLocal,
  type CourseDraftContent,
  type DraftRow,
  type LessonInput,
} from '../../lib/draft-saver'
import { askConfirm } from '../../lib/dialog'
import { useDraftSaver } from '../../lib/drafts'
import { useMaintenance } from '../../lib/incidents'
import { newUuid } from '../../lib/uuid'
import { LessonFields } from './LessonEditor'

const EMPTY: CourseDraftContent = { title: '', description: '', level: 'THPT', chapters: [] }

/** Soạn khóa mới trên bản nháp; khóa chỉ được tạo khi bấm "Tạo khóa học". */
export function NewCoursePage() {
  const { user } = useAuth()
  const userId = user!.id
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [freshId] = useState(newUuid)
  const id = params.get('draft') ?? freshId
  const [loaded, setLoaded] = useState<{ id: string; draft: DraftRow | null } | null>(null)
  const [error, setError] = useState<unknown>(null)

  useEffect(() => {
    if (id === freshId) return
    let cancelled = false
    setError(null)
    // Bản trên trình duyệt chỉ còn khi chưa lên được server, nên luôn mới hơn
    const local = readLocal(userId, id)
    if (local) return setLoaded({ id, draft: local })
    api<DraftRow>(`/manage/course-drafts/${id}`)
      .then((draft) => !cancelled && setLoaded({ id, draft }))
      .catch(async (e: unknown) => {
        // Nháp đã thành khóa học thì khóa mang đúng id của nháp
        const made =
          e instanceof ApiError && e.status === 404 && (await api(`/manage/courses/${id}`).catch(() => null))
        if (cancelled) return
        if (made) navigate(`/manage/courses/${id}`, { replace: true })
        else setError(e)
      })
    return () => {
      cancelled = true
    }
  }, [id, freshId, userId, navigate])

  const ready = id === freshId || loaded?.id === id
  return (
    <section className="stack">
      <div className="page-head">
        <div>
          <p className="muted small">
            <Link to="/manage">
              <ArrowLeft size={16} aria-hidden="true" /> Quản lý khóa học
            </Link>
          </p>
          <h1>
            <Eyebrow>Xưởng soạn bài</Eyebrow>
            Tạo khóa học mới
          </h1>
        </div>
      </div>
      {error ? (
        <SystemError error={error} feature="DRAFT_SAVE" draftId={id} />
      ) : ready ? (
        <DraftForm
          key={id}
          id={id}
          userId={userId}
          draft={id === freshId ? null : loaded!.draft}
          // Ghi id lên URL để tải lại trang vẫn mở đúng nháp
          onFirstChange={() => setParams({ draft: id }, { replace: true })}
        />
      ) : (
        <SeaState />
      )}
    </section>
  )
}

// key chỉ dùng để React giữ đúng ô khi đổi thứ tự, không gửi lên server
type FormLesson = LessonInput & { key: string }
type FormChapter = { key: string; title: string; lessons: FormLesson[] }
type Form = Omit<CourseDraftContent, 'chapters'> & { chapters: FormChapter[] }

const toForm = (c: CourseDraftContent): Form => ({
  ...EMPTY,
  ...c,
  chapters: (c.chapters ?? []).map((ch) => ({
    ...ch,
    key: newUuid(),
    lessons: ch.lessons.map((l) => ({ ...l, key: newUuid() })),
  })),
})

const toContent = (f: Form): CourseDraftContent => ({
  ...f,
  chapters: f.chapters.map((ch) => ({
    title: ch.title,
    lessons: ch.lessons.map(({ type, title, videoUrl, content, importantNote, durationSec }) => ({
      type,
      title,
      videoUrl,
      content,
      importantNote,
      durationSec,
    })),
  })),
})

function swap<T>(list: T[], i: number, delta: number): T[] {
  const next = [...list]
  ;[next[i], next[i + delta]] = [next[i + delta], next[i]]
  return next
}

function DraftForm({
  id,
  userId,
  draft,
  onFirstChange,
}: {
  id: string
  userId: string
  draft: DraftRow | null
  onFirstChange: () => void
}) {
  const navigate = useNavigate()
  const [form, setForm] = useState<Form>(() =>
    toForm(draft && isCourseContent(draft.content) ? draft.content : EMPTY),
  )
  const [checked, setChecked] = useState(false)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const { maintenance, refresh } = useMaintenance()
  const { status, error: draftError, change, saver } = useDraftSaver(userId, { id }, draft?.version ?? 0)

  // Nháp còn kẹt trên trình duyệt thì gửi lên server ngay khi mở lại
  useEffect(() => {
    if (draft?.localOnly) change(draft.content)
  }, [draft, change])

  function update(patch: Partial<Form>) {
    const next = { ...form, ...patch }
    setForm(next)
    change(toContent(next))
    onFirstChange()
  }
  const setChapter = (c: number, patch: Partial<FormChapter>) =>
    update({ chapters: form.chapters.map((ch, i) => (i === c ? { ...ch, ...patch } : ch)) })
  const setLesson = (c: number, l: number, patch: Partial<LessonInput>) =>
    setChapter(c, { lessons: form.chapters[c].lessons.map((x, i) => (i === l ? { ...x, ...patch } : x)) })

  const titleError = checked && !form.title.trim() ? 'Nhập tên khóa học' : undefined
  const invalid =
    !form.title.trim() ||
    form.chapters.some((ch) => !ch.title.trim() || ch.lessons.some((l) => Object.keys(lessonErrors(l)).length > 0))

  async function onCreate(e: FormEvent) {
    e.preventDefault()
    setChecked(true)
    setError(null)
    if (invalid) {
      // Chờ React vẽ lỗi ra rồi đưa con trỏ tới ô sai đầu tiên, mở mục đang gập nếu cần
      setTimeout(() => {
        const el = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')
        el?.closest('details')?.setAttribute('open', '')
        el?.focus()
      })
      return
    }
    setCreating(true)
    try {
      // Khóa được tạo từ nháp trên server, nên phải đẩy hết phần vừa gõ lên trước
      if (await saver.current!.flush()) {
        await api('/manage/courses', {
          method: 'POST',
          body: JSON.stringify({ title: form.title.trim(), draftId: id }),
        })
        saver.current!.finish()
        navigate(`/manage/courses/${id}`, { replace: true })
        return
      }
    } catch (err) {
      setError(err)
      void refresh().catch(() => {})
    }
    setCreating(false)
  }

  return (
    <form className="stack" onSubmit={onCreate} noValidate ref={formRef}>
      {maintenance && <MaintenanceNotice maintenance={maintenance} />}
      <div className="card stack">
        <h2>Thông tin chung</h2>
        <label>
          Tên khóa học
          <input
            value={form.title}
            maxLength={200}
            onChange={(e) => update({ title: e.target.value })}
            aria-invalid={!!titleError}
            aria-describedby={titleError && 'course-title-error'}
          />
          {titleError && (
            <span id="course-title-error" className="field-error" role="alert">
              {titleError}
            </span>
          )}
        </label>
        <label>
          Mô tả
          <textarea
            rows={4}
            maxLength={5000}
            value={form.description}
            onChange={(e) => update({ description: e.target.value })}
          />
        </label>
        <label>
          Cấp học
          <select value={form.level ?? ''} onChange={(e) => update({ level: (e.target.value || null) as CourseLevel | null })}>
            <option value="THCS">Trung học cơ sở (lớp 6–9)</option>
            <option value="THPT">Trung học phổ thông (lớp 10–12)</option>
            <option value="">Khóa khác</option>
          </select>
        </label>
      </div>

      <div className="card stack">
        <h2>Chương và mục</h2>
        <p className="muted small">Giá, ảnh bìa và tài liệu đính kèm thêm được sau khi khóa học đã tạo.</p>
        {form.chapters.map((ch, c) => {
          const chapterError = checked && !ch.title.trim()
          return (
            <div key={ch.key} className="chapter-box stack">
              <div className="chapter-head">
                <label className="grow">
                  Chương {c + 1}
                  <input
                    value={ch.title}
                    maxLength={200}
                    placeholder="Tên chương"
                    onChange={(e) => setChapter(c, { title: e.target.value })}
                    aria-invalid={chapterError}
                    aria-describedby={chapterError ? `${ch.key}-error` : undefined}
                  />
                  {chapterError && (
                    <span id={`${ch.key}-error`} className="field-error" role="alert">
                      Nhập tên chương
                    </span>
                  )}
                </label>
                <MoveButtons
                  name={`chương ${c + 1}`}
                  index={c}
                  count={form.chapters.length}
                  onMove={(d) => update({ chapters: swap(form.chapters, c, d) })}
                  onRemove={() => update({ chapters: form.chapters.filter((_, i) => i !== c) })}
                  filled={!!ch.title.trim() || ch.lessons.length > 0}
                />
              </div>
              {ch.lessons.map((l, i) => (
                <Collapsible key={l.key} startOpen={!l.title}>
                  <summary>
                    Mục {i + 1}. {l.title.trim() || 'Chưa đặt tên'}
                    {checked && Object.keys(lessonErrors(l)).length > 0 && (
                      <span className="field-error"> Còn ô chưa đúng</span>
                    )}
                  </summary>
                  <div className="stack">
                    <MoveButtons
                      name={`mục ${i + 1} của chương ${c + 1}`}
                      index={i}
                      count={ch.lessons.length}
                      onMove={(d) => setChapter(c, { lessons: swap(ch.lessons, i, d) })}
                      onRemove={() => setChapter(c, { lessons: ch.lessons.filter((_, x) => x !== i) })}
                      filled={!!(l.title.trim() || l.content.trim())}
                    />
                    <LessonFields
                      value={l}
                      onChange={(patch) => setLesson(c, i, patch)}
                      errors={checked ? lessonErrors(l) : {}}
                    />
                  </div>
                </Collapsible>
              ))}
              <div>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setChapter(c, { lessons: [...ch.lessons, { ...emptyLesson(), key: newUuid() }] })}
                >
                  <Plus size={18} aria-hidden="true" /> Thêm mục
                </button>
              </div>
            </div>
          )
        })}
        <div>
          <button
            type="button"
            className="secondary"
            onClick={() => update({ chapters: [...form.chapters, { key: newUuid(), title: '', lessons: [] }] })}
          >
            <Plus size={18} aria-hidden="true" /> Thêm chương
          </button>
        </div>
      </div>

      <SystemError error={error} feature="COURSE_CREATE" draftId={id} />
      <DraftState status={status} error={draftError} saver={saver} draftId={id} />
      <div className="row">
        <button type="submit" className="ok" disabled={creating || !!maintenance}>
          <Rocket size={18} aria-hidden="true" />{' '}
          {maintenance ? 'Đang bảo trì' : creating ? 'Đang tạo...' : 'Tạo khóa học'}
        </button>
        <span className="muted small">Khóa mới ở trạng thái nháp, học viên chỉ thấy sau khi bạn gửi duyệt và quản trị viên đồng ý.</span>
      </div>
    </form>
  )
}

/** Mục mới mở sẵn để nhập, mục đã có tên thì gập lại; sau đó theo người dùng bấm. */
function Collapsible({ startOpen, children }: { startOpen: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(startOpen)
  return (
    <details className="draft-lesson" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      {children}
    </details>
  )
}

function MoveButtons({
  name,
  index,
  count,
  onMove,
  onRemove,
  filled,
}: {
  name: string
  index: number
  count: number
  onMove: (delta: number) => void
  onRemove: () => void
  filled: boolean
}) {
  return (
    <div className="row tight">
      <button type="button" className="icon" aria-label={`Đưa ${name} lên`} disabled={index === 0} onClick={() => onMove(-1)}>
        <ArrowUp size={18} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="icon"
        aria-label={`Đưa ${name} xuống`}
        disabled={index === count - 1}
        onClick={() => onMove(1)}
      >
        <ArrowDown size={18} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="link danger"
        aria-label={`Xóa ${name}`}
        onClick={async () => {
          if (!filled || (await askConfirm(`Xóa ${name} khỏi bản nháp?`))) onRemove()
        }}
      >
        <Trash size={16} aria-hidden="true" /> Xóa
      </button>
    </div>
  )
}
