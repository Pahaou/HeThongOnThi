import { SeaState } from '../../components/SeaState'
import { Eyebrow } from '../../components/Eyebrow'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api } from '../../lib/api'
import { CHAPTER_CHECK_COUNT, formatDuration, isApproved, reviewBadge, type ManageChapter, type ManageCourse } from '../../lib/courses'
import type { LessonInput } from '../../lib/draft-saver'
import { listDrafts } from '../../lib/drafts'
import { useAuth } from '../../auth/auth-context'
import { SystemError } from '../../components/SystemError'
import { ChapterQuestions } from './ChapterQuestions'
import { LessonEditor } from './LessonEditor'
import { ArrowDown, ArrowLeft, ArrowUp, CirclePlay, ClipboardList, Eye, FileText, ListChecks, Pencil, Plus, Save, Send, Trash, Undo2 } from 'lucide-react'
import { askConfirm } from '../../lib/dialog'

/** Đổi chỗ phần tử i với i+delta, trả về danh sách id theo thứ tự mới. */
function moved<T extends { id: string }>(items: T[], i: number, delta: number): string[] {
  const ids = items.map((x) => x.id)
  ;[ids[i], ids[i + delta]] = [ids[i + delta], ids[i]]
  return ids
}

export function CourseEditorPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [course, setCourse] = useState<ManageCourse | null>(null)
  const { user } = useAuth()
  const userId = user!.id
  const [error, setError] = useState<unknown>(null)
  // Bài còn nháp chưa lưu, để giảng viên biết chỗ mở lại
  const [draftKeys, setDraftKeys] = useState<string[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  // 'new:<chapterId>' khi đang thêm bài vào chương, hoặc id bài đang sửa
  const [editing, setEditing] = useState<string | null>(null)

  const load = useCallback(() => {
    return api<ManageCourse>(`/manage/courses/${id}`)
      .then(setCourse)
      .catch(setError)
  }, [id])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    void listDrafts(userId).then(({ drafts }) =>
      setDraftKeys(drafts.flatMap((d) => (d.courseId === id && d.lessonKey) || [])),
    )
  }, [userId, id, editing])

  async function run(action: () => Promise<unknown>, message?: string) {
    setError(null)
    setNotice(null)
    try {
      await action()
      await load()
      if (message) setNotice(message)
    } catch (err) {
      setError(err)
    }
  }

  const errorBox = <SystemError error={error} feature="COURSE_EDIT" />
  // Mở bản sửa là đổi id trên cùng trang: chờ dữ liệu của đúng khóa
  if (course?.id !== id) return error ? errorBox : <SeaState />

  const approved = isApproved(course)
  const pending = course.reviewStatus === 'PENDING'
  const isRevision = !!course.revisionOfId
  const revision = course.revisions[0]
  const badge = reviewBadge(course)
  // Câu hỏi và kỳ thi thuộc khóa đang đăng, bản sửa chỉ chứa nội dung
  const liveId = course.revisionOfId ?? course.id
  const usedQuestions = new Set(course.chapters.flatMap((c) => c.fixedQuestions.map((f) => f.question.id)))
  const short = course.chapters.filter((c) => c.fixedQuestions.length !== CHAPTER_CHECK_COUNT)

  function onSaveInfo(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const thumbnailUrl = String(form.get('thumbnailUrl')).trim()
    void run(
      () =>
        api(`/manage/courses/${course!.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: String(form.get('title')).trim(),
            description: String(form.get('description')),
            thumbnailUrl: thumbnailUrl || null,
            level: form.get('level') || null,
            price: Number(form.get('price')),
          }),
        }),
      'Đã lưu thông tin khóa học',
    )
  }

  const submit = () =>
    run(() => api(`/manage/courses/${course.id}/submit`, { method: 'POST' }), 'Đã gửi duyệt')
  const withdraw = () =>
    run(() => api(`/manage/courses/${course.id}/submit`, { method: 'DELETE' }), 'Đã rút yêu cầu duyệt, bạn sửa tiếp được')

  async function openRevision() {
    setError(null)
    setNotice(null)
    try {
      const { id } = await api<{ id: string }>(`/manage/courses/${course!.id}/revision`, { method: 'POST' })
      void navigate(`/manage/courses/${id}`)
    } catch (err) {
      setError(err)
    }
  }

  async function discardRevision() {
    if (!(await askConfirm('Bỏ bản sửa này? Mọi thay đổi trong bản sửa sẽ mất, khóa đang đăng không đổi.'))) return
    setError(null)
    try {
      await api(`/manage/revisions/${course!.id}`, { method: 'DELETE' })
      void navigate(`/manage/courses/${course!.revisionOfId}`)
    } catch (err) {
      setError(err)
    }
  }

  async function toggleDeleteRequest() {
    const asked = !!course!.deleteRequestedAt
    if (!asked && !await askConfirm(`Gửi yêu cầu xóa khóa học "${course!.title}" cùng toàn bộ chương, bài học và tài liệu?`)) return
    void run(
      () => api(`/manage/courses/${course!.id}/delete-request`, { method: asked ? 'DELETE' : 'POST' }),
      asked ? 'Đã rút yêu cầu xóa' : 'Đã gửi yêu cầu xóa. Khóa học chỉ được gỡ khi admin duyệt.',
    )
  }

  function addChapter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const formEl = e.currentTarget
    const title = String(new FormData(formEl).get('title')).trim()
    if (!title) return
    void run(async () => {
      await api(`/manage/courses/${course!.id}/chapters`, {
        method: 'POST',
        body: JSON.stringify({ title }),
      })
      formEl.reset()
    })
  }

  function renameChapter(ch: ManageChapter) {
    const title = prompt('Tên chương', ch.title)?.trim()
    if (!title || title === ch.title) return
    void run(() =>
      api(`/manage/chapters/${ch.id}`, { method: 'PATCH', body: JSON.stringify({ title }) }),
    )
  }

  async function deleteChapter(ch: ManageChapter) {
    if (!await askConfirm(`Xóa chương "${ch.title}" và ${ch.lessons.length} bài học bên trong?`)) return
    void run(() => api(`/manage/chapters/${ch.id}`, { method: 'DELETE' }))
  }

  function moveChapter(i: number, delta: number) {
    void run(() =>
      api(`/manage/courses/${course!.id}/chapter-order`, {
        method: 'PUT',
        body: JSON.stringify({ ids: moved(course!.chapters, i, delta) }),
      }),
    )
  }

  function moveLesson(ch: ManageChapter, i: number, delta: number) {
    void run(() =>
      api(`/manage/chapters/${ch.id}/lesson-order`, {
        method: 'PUT',
        body: JSON.stringify({ ids: moved(ch.lessons, i, delta) }),
      }),
    )
  }

  async function createLesson(chapterId: string, input: LessonInput) {
    await api(`/manage/chapters/${chapterId}/lessons`, {
      method: 'POST',
      body: JSON.stringify({ ...input, videoUrl: input.type === 'VIDEO' ? input.videoUrl : undefined }),
    })
    await load()
  }

  async function updateLesson(lessonId: string, input: LessonInput) {
    await api(`/manage/lessons/${lessonId}`, {
      method: 'PATCH',
      body: JSON.stringify({ ...input, videoUrl: input.type === 'VIDEO' ? input.videoUrl : null }),
    })
    await load()
  }

  async function deleteLesson(lessonId: string, title: string) {
    if (!await askConfirm(`Xóa bài học "${title}"?`)) return
    void run(() => api(`/manage/lessons/${lessonId}`, { method: 'DELETE' }))
  }

  return (
    <section className="stack">
      <div className="page-head">
        <div>
          <p className="muted small">
            <Link to="/manage"><ArrowLeft size={16} /> Quản lý khóa học</Link>
          </p>
          <h1>
          <Eyebrow>{isRevision ? 'Bản sửa' : 'Xưởng soạn bài'}</Eyebrow>
          {course.title}
        </h1>
        </div>
        <div className="row">
          <Link className="button secondary" to={`/manage/courses/${liveId}/questions`}><ListChecks size={18} aria-hidden="true" /> Ngân hàng câu hỏi</Link>
          <Link className="button secondary" to={`/manage/courses/${liveId}/exams`}><ClipboardList size={18} aria-hidden="true" /> Kỳ thi</Link>
          <Link className="button secondary" to={`/courses/${course.slug}`}><Eye size={18} aria-hidden="true" /> Xem như học viên</Link>
        </div>
      </div>

      {errorBox}
      <div className="card stack">
        <div className="row">
          <h2>Duyệt đăng</h2>
          <span className={badge.className}>{badge.text}</span>
        </div>
        {course.reviewStatus === 'REJECTED' && (
          <p className="draft-warning" role="alert">
            Quản trị viên từ chối. Lý do: {course.rejectReason}. Sửa xong bạn gửi duyệt lại được.
          </p>
        )}
        <p className="muted">
          {pending
            ? 'Đang chờ quản trị viên duyệt nên nội dung tạm khóa. Muốn sửa thì rút yêu cầu duyệt.'
            : approved
              ? revision
                ? 'Khóa học có một bản sửa. Học viên vẫn thấy nội dung dưới đây cho đến khi bản sửa được duyệt.'
                : 'Muốn thay đổi, hãy tạo bản sửa. Học viên vẫn thấy nội dung dưới đây cho đến khi bản sửa được duyệt.'
              : isRevision
                ? 'Học viên vẫn thấy bản cũ cho đến khi bản sửa này được duyệt.'
                : 'Học viên chỉ thấy khóa học sau khi quản trị viên duyệt.'}
        </p>
        {short.length > 0 && (
          <p className="draft-warning">
            Mỗi chương cần đúng {CHAPTER_CHECK_COUNT} câu kiểm tra. Còn thiếu:{' '}
            {short.map((c) => `${c.title} (${c.fixedQuestions.length}/${CHAPTER_CHECK_COUNT})`).join(', ')}.
          </p>
        )}
        <div className="row">
          {pending ? (
            <button type="button" className="secondary" onClick={() => void withdraw()}><Undo2 size={18} aria-hidden="true" /> Rút yêu cầu duyệt</button>
          ) : approved ? (
            <button type="button" className="ok" onClick={() => void openRevision()}><Pencil size={18} aria-hidden="true" /> {revision ? `Mở bản sửa (${reviewBadge({ ...revision, published: false, lockedAt: null }).text})` : 'Sửa khóa học'}</button>
          ) : (
            <button type="button" className="ok" onClick={() => void submit()}><Send size={18} aria-hidden="true" /> {course.reviewStatus === 'REJECTED' ? 'Gửi duyệt lại' : 'Gửi duyệt'}</button>
          )}
          {isRevision && (
            <button type="button" className="danger" onClick={() => void discardRevision()}><Trash size={18} aria-hidden="true" /> Bỏ bản sửa</button>
          )}
        </div>
      </div>
      {course.lockedAt && (
        <p className="draft-warning" role="alert">
          Khóa học đang bị quản trị viên khóa, học viên không xem được. Lý do: {course.lockReason}. Bạn vẫn sửa được nội
          dung và gửi duyệt, chỉ quản trị viên mở khóa lại được.
        </p>
      )}
      {notice && <p className="notice">{notice}</p>}

      <fieldset className="editor-lock stack" disabled={approved || pending}>
      <form className="card stack" onSubmit={onSaveInfo} key={course.id + course.title}>
        <h2>Thông tin chung</h2>
        <label>
          Tên khóa học
          <input name="title" defaultValue={course.title} required maxLength={200} />
        </label>
        <label>
          Mô tả
          <textarea name="description" defaultValue={course.description} rows={4} maxLength={5000} />
        </label>
        <label>
          Cấp học
          <select name="level" defaultValue={course.level ?? ''}>
            <option value="THCS">Trung học cơ sở (lớp 6–9)</option>
            <option value="THPT">Trung học phổ thông (lớp 10–12)</option>
            <option value="">Khóa khác</option>
          </select>
        </label>
        <label>
          Giá (VND, 0 là miễn phí; có phí thì từ 2.000 đến 10.000.000)
          <input name="price" type="number" min={0} max={10000000} step={1000} defaultValue={course.price} required />
        </label>
        <label>
          Link ảnh bìa (không bắt buộc)
          <input name="thumbnailUrl" type="url" defaultValue={course.thumbnailUrl ?? ''} />
        </label>
        <div className="row">
          <button type="submit" className="ok"><Save size={18} aria-hidden="true" /> Lưu thông tin</button>
        </div>
      </form>

      <div className="card stack">
        <h2>Chương và bài học</h2>
        {course.chapters.length === 0 && <p className="muted">Chưa có chương nào.</p>}

        {course.chapters.map((ch, ci) => (
          <div key={ch.id} className="chapter-box">
            <div className="chapter-head">
              <strong>
                Chương {ci + 1}. {ch.title}
              </strong>
              <div className="row tight">
                <button className="icon" title="Lên" disabled={ci === 0} onClick={() => moveChapter(ci, -1)}><ArrowUp size={18} aria-hidden="true" /></button>
                <button
                  className="icon"
                  title="Xuống"
                  disabled={ci === course.chapters.length - 1}
                  onClick={() => moveChapter(ci, 1)}
                ><ArrowDown size={18} aria-hidden="true" /></button>
                <button className="link" onClick={() => renameChapter(ch)}><Pencil size={16} aria-hidden="true" /> Đổi tên</button>
                <button className="link danger" onClick={() => deleteChapter(ch)}><Trash size={16} aria-hidden="true" /> Xóa</button>
              </div>
            </div>

            <ol className="lesson-list">
              {ch.lessons.map((l, li) => (
                <li key={l.id}>
                  {editing === l.id ? (
                    <LessonEditor
                      courseId={course.id}
                      lessonKey={l.id}
                      lesson={l}
                      onSave={(input) => updateLesson(l.id, input)}
                      onClose={() => setEditing(null)}
                      onAttachmentsChange={() => void load()}
                    />
                  ) : (
                    <div className="lesson-row">
                      <span>
                        {l.type === 'VIDEO' ? <CirclePlay size={16} /> : <FileText size={16} />} {l.title}
                        {l.durationSec > 0 && (
                          <span className="muted small"> · {formatDuration(l.durationSec)}</span>
                        )}
                        {l.attachments.length > 0 && (
                          <span className="muted small"> · {l.attachments.length} tài liệu</span>
                        )}{' '}
                        {draftKeys.includes(l.id) && <span className="badge warn">Có nháp chưa lưu</span>}
                      </span>
                      <div className="row tight">
                        <button className="icon" title="Lên" disabled={li === 0} onClick={() => moveLesson(ch, li, -1)}><ArrowUp size={18} aria-hidden="true" /></button>
                        <button
                          className="icon"
                          title="Xuống"
                          disabled={li === ch.lessons.length - 1}
                          onClick={() => moveLesson(ch, li, 1)}
                        ><ArrowDown size={18} aria-hidden="true" /></button>
                        <button className="link" onClick={() => setEditing(l.id)}><Pencil size={16} aria-hidden="true" /> Sửa</button>
                        <button className="link danger" onClick={() => deleteLesson(l.id, l.title)}><Trash size={16} aria-hidden="true" /> Xóa</button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ol>

            {editing === `new:${ch.id}` ? (
              <LessonEditor
                courseId={course.id}
                lessonKey={`new:${ch.id}`}
                onSave={(input) => createLesson(ch.id, input)}
                onClose={() => setEditing(null)}
              />
            ) : (
              <button className="secondary" onClick={() => setEditing(`new:${ch.id}`)}><Plus size={18} aria-hidden="true" /> {draftKeys.includes(`new:${ch.id}`) ? 'Soạn tiếp bài đang nháp' : 'Thêm bài học'}
              </button>
            )}

            <ChapterQuestions
              chapter={ch}
              bankCourseId={liveId}
              used={usedQuestions}
              readOnly={approved || pending}
              onChange={(questionIds) =>
                run(() => api(`/manage/chapters/${ch.id}/questions`, { method: 'PUT', body: JSON.stringify({ questionIds }) }))
              }
            />
          </div>
        ))}

        <form className="inline-form" onSubmit={addChapter}>
          <input name="title" placeholder="Tên chương mới" maxLength={200} required />
          <button type="submit" className="ok"><Plus size={18} aria-hidden="true" /> Thêm chương</button>
        </form>
      </div>

      </fieldset>

      {!isRevision && <div className="card danger-zone">
        <h2>Xóa khóa học</h2>
        <p className="muted">
          {course.deleteRequestedAt
            ? 'Đã gửi yêu cầu xóa, đang chờ admin duyệt. Khóa học vẫn hoạt động bình thường cho đến khi được duyệt.'
            : 'Khóa học được gỡ khỏi hệ thống sau khi admin duyệt. Kết quả của học viên vẫn được giữ.'}
        </p>
        <button className={course.deleteRequestedAt ? 'secondary' : 'danger'} onClick={toggleDeleteRequest}><Trash size={18} aria-hidden="true" />
          {course.deleteRequestedAt ? 'Rút yêu cầu xóa' : 'Gửi yêu cầu xóa'}
        </button>
      </div>}
    </section>
  )
}
