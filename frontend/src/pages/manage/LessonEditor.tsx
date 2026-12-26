import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useAuth } from '../../auth/auth-context'
import { DraftState } from '../../components/DraftState'
import { MarkdownContent } from '../../components/MarkdownContent'
import { SystemError } from '../../components/SystemError'
import { api } from '../../lib/api'
import { formatSize, type AttachmentInfo, type LessonType, type ManageLesson } from '../../lib/courses'
import { emptyLesson, isCourseContent, lessonErrors, type DraftRow, type LessonInput } from '../../lib/draft-saver'
import { listDrafts, useDraftSaver } from '../../lib/drafts'
import { newUuid } from '../../lib/uuid'
import { Save, Sparkles, Trash, Upload, X } from 'lucide-react'
import { askConfirm } from '../../lib/dialog'

/** Các ô của một bài học, dùng chung cho nháp khóa mới và sửa bài của khóa đã có. */
export function LessonFields({
  value,
  onChange,
  errors,
  courseId,
}: {
  value: LessonInput
  onChange: (patch: Partial<LessonInput>) => void
  /** Chỉ truyền lỗi của ô đã rời đi hoặc sau khi bấm lưu */
  errors: ReturnType<typeof lessonErrors>
  /** Có khi khóa đã được tạo: mở thêm AI soạn nháp */
  courseId?: string
}) {
  const id = useId()
  const { type, content } = value
  const setContent = (content: string) => onChange({ content })
  const [preview, setPreview] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [aiOpen, setAiOpen] = useState(false)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiNotice, setAiNotice] = useState<string | null>(null)
  const aiNotesRef = useRef<HTMLTextAreaElement>(null)
  const aiFileRef = useRef<HTMLInputElement>(null)

  async function onAiDraft() {
    const title = value.title.trim()
    if (!title) return setError(new Error('Nhập tiêu đề bài trước khi nhờ AI soạn'))
    if (content.trim() && !await askConfirm('Thay nội dung đang có bằng bản nháp của AI?')) return
    const body = new FormData()
    body.append('title', title)
    const notes = aiNotesRef.current?.value.trim()
    if (notes) body.append('notes', notes)
    const file = aiFileRef.current?.files?.[0]
    if (file) body.append('file', file)
    setAiBusy(true)
    setError(null)
    setAiNotice(null)
    try {
      const res = await api<{ content: string }>(`/manage/courses/${courseId}/ai/draft-lesson`, {
        method: 'POST',
        body,
      })
      setContent(res.content)
      setPreview(true)
      setAiOpen(false)
      setAiNotice('Đây là bản nháp do AI viết: đọc kỹ, sửa chỗ chưa đúng rồi mới bấm Lưu bài học.')
    } catch (err) {
      setError(err)
    } finally {
      setAiBusy(false)
    }
  }

  return (
    <>
      <div className="row">
        <label>
          Loại
          <select value={type} onChange={(e) => onChange({ type: e.target.value as LessonType })}>
            <option value="READING">Bài đọc</option>
            <option value="VIDEO">Video</option>
          </select>
        </label>
        <label className="grow">
          Tiêu đề
          <input
            value={value.title}
            onChange={(e) => onChange({ title: e.target.value })}
            maxLength={200}
            aria-invalid={!!errors.title}
            aria-describedby={errors.title && `${id}-title`}
          />
          <FieldError id={`${id}-title`}>{errors.title}</FieldError>
        </label>
        <label>
          Thời lượng (phút)
          <input
            type="number"
            min={0}
            max={1440}
            step={1}
            value={value.durationSec ? Math.round(value.durationSec / 60) : ''}
            onChange={(e) =>
              onChange({ durationSec: Math.min(1440, Math.max(0, Math.round(Number(e.target.value)))) * 60 })
            }
          />
        </label>
      </div>

      {type === 'VIDEO' && (
        <label>
          Link video (YouTube hoặc file .mp4)
          <input
            type="url"
            value={value.videoUrl}
            onChange={(e) => onChange({ videoUrl: e.target.value })}
            maxLength={2000}
            placeholder="https://www.youtube.com/watch?v=..."
            aria-invalid={!!errors.videoUrl}
            aria-describedby={errors.videoUrl && `${id}-video`}
          />
          <FieldError id={`${id}-video`}>{errors.videoUrl}</FieldError>
        </label>
      )}

      <label>
        Ghi chú quan trọng (không bắt buộc, hiện nổi bật ở đầu bài)
        <textarea
          rows={2}
          maxLength={2000}
          value={value.importantNote}
          onChange={(e) => onChange({ importantNote: e.target.value })}
        />
      </label>

      <div>
        <div className="tabs">
          <button type="button" className={preview ? 'tab' : 'tab active'} onClick={() => setPreview(false)}>
            {type === 'VIDEO' ? 'Ghi chú (Markdown)' : 'Nội dung (Markdown)'}
          </button>
          <button type="button" className={preview ? 'tab active' : 'tab'} onClick={() => setPreview(true)}>
            Xem trước
          </button>
          {courseId && (
            <button
              type="button"
              className="ai ai-draft-toggle"
              aria-expanded={aiOpen}
              onClick={() => setAiOpen((v) => !v)}
            >
              <Sparkles size={16} aria-hidden="true" /> AI soạn nháp
            </button>
          )}
        </div>
        {aiOpen && (
          <div className="ai-draft">
            <label>
              Yêu cầu thêm (không bắt buộc)
              <textarea
                ref={aiNotesRef}
                rows={2}
                maxLength={2000}
                placeholder="Ví dụ: có 3 ví dụ có lời giải, nhấn mạnh lỗi học sinh hay mắc"
              />
            </label>
            <label>
              Tài liệu tham khảo (không bắt buộc: PDF, .txt, .md, tối đa 10MB)
              <input ref={aiFileRef} type="file" accept=".pdf,.txt,.md" />
            </label>
            <div className="row">
              <button type="button" className="ai" disabled={aiBusy} onClick={() => void onAiDraft()}>
                <Sparkles size={16} aria-hidden="true" /> {aiBusy ? 'AI đang soạn (có thể mất 1 phút)...' : 'Soạn nháp theo tiêu đề bài'}
              </button>
            </div>
          </div>
        )}
        {aiNotice && <p className="notice">{aiNotice}</p>}
        {preview ? (
          <div className="markdown preview">
            {content ? <MarkdownContent>{content}</MarkdownContent> : <p className="muted">Chưa có nội dung.</p>}
          </div>
        ) : (
          <textarea
            aria-label="Nội dung"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={10}
            maxLength={100_000}
          />
        )}
      </div>
      <SystemError error={error} feature="COURSE_EDIT" />
    </>
  )
}

function FieldError({ id, children }: { id: string; children?: string }) {
  return children ? (
    <span id={id} className="field-error" role="alert">
      {children}
    </span>
  ) : null
}

const toInput = (l: ManageLesson): LessonInput => ({
  type: l.type,
  title: l.title,
  videoUrl: l.videoUrl ?? '',
  content: l.content,
  importantNote: l.importantNote,
  durationSec: l.durationSec,
})

/** Form tạo/sửa bài của khóa đã có. Phần đang gõ tự lưu vào nháp riêng, học viên chỉ thấy khi bấm Lưu. */
export function LessonEditor(props: LessonEditorProps) {
  const { user } = useAuth()
  const [draft, setDraft] = useState<DraftRow | null | undefined>(undefined)
  const { courseId, lessonKey } = props
  const userId = user!.id
  useEffect(() => {
    let cancelled = false
    void listDrafts(userId).then(({ drafts }) => {
      if (!cancelled) setDraft(drafts.find((d) => d.courseId === courseId && d.lessonKey === lessonKey) ?? null)
    })
    return () => {
      cancelled = true
    }
  }, [userId, courseId, lessonKey])
  if (draft === undefined) return <p className="muted">Đang mở nháp...</p>
  return <LessonForm {...props} userId={userId} draft={draft} />
}

interface LessonEditorProps {
  courseId: string
  /** id bài đang sửa, hoặc "new:<id chương>" */
  lessonKey: string
  lesson?: ManageLesson
  onSave: (input: LessonInput) => Promise<void>
  onClose: () => void
  onAttachmentsChange?: (attachments: AttachmentInfo[]) => void
}

function LessonForm({
  courseId,
  lessonKey,
  lesson,
  onSave,
  onClose,
  onAttachmentsChange,
  userId,
  draft,
}: LessonEditorProps & { userId: string; draft: DraftRow | null }) {
  const [draftId] = useState(() => draft?.id ?? newUuid())
  const restored = draft && !isCourseContent(draft.content) ? draft.content.lesson : null
  const [value, setValue] = useState<LessonInput>(restored ?? (lesson ? toInput(lesson) : emptyLesson()))
  const [dirty, setDirty] = useState(!!restored)
  const [checked, setChecked] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [fileError, setFileError] = useState<unknown>(null)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const { status, error: draftError, change, saver } = useDraftSaver(
    userId,
    { id: draftId, courseId, lessonKey },
    draft?.version ?? 0,
  )
  // Nháp còn kẹt trên trình duyệt thì gửi lên server ngay khi mở lại
  useEffect(() => {
    if (draft?.localOnly) change(draft.content)
  }, [draft, change])

  function update(patch: Partial<LessonInput>) {
    const next = { ...value, ...patch }
    setValue(next)
    setDirty(true)
    change({ lesson: next })
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setChecked(true)
    if (Object.keys(lessonErrors(value)).length) return
    setSaving(true)
    setError(null)
    try {
      await onSave({ ...value, title: value.title.trim(), videoUrl: value.videoUrl.trim() })
      await saver.current?.discard()
      onClose()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  async function onCancel() {
    if (dirty && !(await askConfirm('Bỏ phần đang soạn và xóa bản nháp của bài này?'))) return
    await saver.current?.discard()
    onClose()
  }

  async function onUpload() {
    const file = fileRef.current?.files?.[0]
    if (!file || !lesson) return
    const body = new FormData()
    body.append('file', file)
    setUploading(true)
    setFileError(null)
    try {
      const added = await api<AttachmentInfo>(`/manage/lessons/${lesson.id}/attachments`, {
        method: 'POST',
        body,
      })
      onAttachmentsChange?.([...lesson.attachments, added])
      if (fileRef.current) fileRef.current.value = ''
    } catch (err) {
      setFileError(err)
    } finally {
      setUploading(false)
    }
  }

  async function onRemoveAttachment(id: string) {
    if (!lesson || !await askConfirm('Xóa tài liệu này?')) return
    try {
      await api<void>(`/manage/attachments/${id}`, { method: 'DELETE' })
      onAttachmentsChange?.(lesson.attachments.filter((a) => a.id !== id))
    } catch (err) {
      setFileError(err)
    }
  }

  return (
    <form className="lesson-editor" onSubmit={onSubmit} noValidate>
      {restored && <p className="notice">Đã mở lại bản nháp chưa lưu của bài này.</p>}
      <LessonFields value={value} onChange={update} errors={checked ? lessonErrors(value) : {}} courseId={courseId} />

      {lesson && (
        <div className="attachments">
          <strong>Tài liệu đính kèm</strong>
          <ul>
            {lesson.attachments.map((a) => (
              <li key={a.id}>
                {a.fileName} <span className="muted small">({formatSize(a.size)})</span>{' '}
                <button type="button" className="link danger" onClick={() => void onRemoveAttachment(a.id)}><Trash size={16} aria-hidden="true" /> Xóa</button>
              </li>
            ))}
          </ul>
          <div className="row">
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.md,.zip,.png,.jpg,.jpeg,.gif,.webp"
            />
            <button type="button" className="secondary" disabled={uploading} onClick={() => void onUpload()}><Upload size={18} aria-hidden="true" />
              {uploading ? 'Đang tải lên...' : 'Tải lên'}
            </button>
          </div>
          <p className="muted small">Tối đa 20MB: PDF, Word, PowerPoint, Excel, ảnh, zip.</p>
        </div>
      )}

      <SystemError error={fileError} feature="ATTACHMENT_UPLOAD" />
      <SystemError error={error} feature="COURSE_EDIT" draftId={draftId} />
      <DraftState status={status} error={draftError} saver={saver} draftId={draftId} />
      <div className="row">
        <button type="submit" className="ok" disabled={saving}><Save size={18} aria-hidden="true" />
          {saving ? 'Đang lưu...' : 'Lưu bài học'}
        </button>
        <button type="button" className="secondary" onClick={() => void onCancel()}><X size={18} aria-hidden="true" /> Hủy</button>
      </div>
    </form>
  )
}
