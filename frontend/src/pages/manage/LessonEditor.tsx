import { useRef, useState, type FormEvent } from 'react'
import { MarkdownContent } from '../../components/MarkdownContent'
import { api } from '../../lib/api'
import { formatSize, type AttachmentInfo, type LessonType, type ManageLesson } from '../../lib/courses'
import { Save, Sparkles, Trash, Upload, X } from 'lucide-react'
import { askConfirm } from '../../lib/dialog'

export interface LessonInput {
  type: LessonType
  title: string
  videoUrl: string | null
  content: string
  durationSec: number
}

/** Form tạo/sửa bài học. Tài liệu đính kèm chỉ có khi bài đã tồn tại. */
export function LessonEditor({
  courseId,
  lesson,
  onSave,
  onCancel,
  onAttachmentsChange,
}: {
  courseId: string
  lesson?: ManageLesson
  onSave: (input: LessonInput) => Promise<void>
  onCancel: () => void
  onAttachmentsChange?: (attachments: AttachmentInfo[]) => void
}) {
  const [type, setType] = useState<LessonType>(lesson?.type ?? 'READING')
  const [content, setContent] = useState(lesson?.content ?? '')
  const [preview, setPreview] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const [aiOpen, setAiOpen] = useState(false)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiNotice, setAiNotice] = useState<string | null>(null)
  const aiNotesRef = useRef<HTMLTextAreaElement>(null)
  const aiFileRef = useRef<HTMLInputElement>(null)

  async function onAiDraft() {
    const title = titleRef.current?.value.trim() ?? ''
    if (!title) return setError('Nhập tiêu đề bài trước khi nhờ AI soạn')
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
      setError((err as Error).message)
    } finally {
      setAiBusy(false)
    }
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const minutes = Number(form.get('minutes') || 0)
    setSaving(true)
    setError(null)
    try {
      await onSave({
        type,
        title: String(form.get('title')).trim(),
        videoUrl: type === 'VIDEO' ? String(form.get('videoUrl')).trim() : null,
        content,
        durationSec: Math.round(minutes * 60),
      })
    } catch (err) {
      setError((err as Error).message)
      setSaving(false)
    }
  }

  async function onUpload() {
    const file = fileRef.current?.files?.[0]
    if (!file || !lesson) return
    const body = new FormData()
    body.append('file', file)
    setUploading(true)
    setError(null)
    try {
      const added = await api<AttachmentInfo>(`/manage/lessons/${lesson.id}/attachments`, {
        method: 'POST',
        body,
      })
      onAttachmentsChange?.([...lesson.attachments, added])
      if (fileRef.current) fileRef.current.value = ''
    } catch (err) {
      setError((err as Error).message)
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
      setError((err as Error).message)
    }
  }

  return (
    <form className="lesson-editor" onSubmit={onSubmit}>
      <div className="row">
        <label>
          Loại
          <select value={type} onChange={(e) => setType(e.target.value as LessonType)}>
            <option value="READING">Bài đọc</option>
            <option value="VIDEO">Video</option>
          </select>
        </label>
        <label className="grow">
          Tiêu đề
          <input ref={titleRef} name="title" defaultValue={lesson?.title} required maxLength={200} />
        </label>
        <label>
          Thời lượng (phút)
          <input
            name="minutes"
            type="number"
            min={0}
            step={1}
            defaultValue={lesson ? Math.round(lesson.durationSec / 60) : ''}
          />
        </label>
      </div>

      {type === 'VIDEO' && (
        <label>
          Link video (YouTube hoặc file .mp4)
          <input
            name="videoUrl"
            type="url"
            required
            defaultValue={lesson?.videoUrl ?? ''}
            placeholder="https://www.youtube.com/watch?v=..."
          />
        </label>
      )}

      <div>
        <div className="tabs">
          <button type="button" className={preview ? 'tab' : 'tab active'} onClick={() => setPreview(false)}>
            {type === 'VIDEO' ? 'Ghi chú (Markdown)' : 'Nội dung (Markdown)'}
          </button>
          <button type="button" className={preview ? 'tab active' : 'tab'} onClick={() => setPreview(true)}>
            Xem trước
          </button>
          <button
            type="button"
            className="ai ai-draft-toggle"
            aria-expanded={aiOpen}
            onClick={() => setAiOpen((v) => !v)}
          >
            <Sparkles size={16} aria-hidden="true" /> AI soạn nháp
          </button>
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
          <textarea value={content} onChange={(e) => setContent(e.target.value)} rows={10} />
        )}
      </div>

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

      {error && <p className="error">{error}</p>}
      <div className="row">
        <button type="submit" className="ok" disabled={saving}><Save size={18} aria-hidden="true" />
          {saving ? 'Đang lưu...' : 'Lưu bài học'}
        </button>
        <button type="button" className="secondary" onClick={onCancel}><X size={18} aria-hidden="true" /> Hủy</button>
      </div>
    </form>
  )
}
