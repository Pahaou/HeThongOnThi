import { InstructorCombo } from '../../components/InstructorCombo'
import { TitleIcon } from '../../components/TitleIcon'
import { useEffect, useState, type FormEvent, type CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../../auth/auth-context'
import { api, type User } from '../../lib/api'
import { scrollToError } from '../../lib/scroll-to-error'
import type { CourseRequest, CourseRequestStatus, ManageCourseRow } from '../../lib/courses'
import { ArrowRight, Ban, Check, EyeOff, Library, Map, Plus, Rocket, Send, Trash } from 'lucide-react'

const instructorLabel = (u: User) => `${u.fullName} (${u.email})`

const REQUEST_STATUS: Record<CourseRequestStatus, { label: string; cls: string }> = {
  PENDING: { label: 'Chờ duyệt', cls: 'badge' },
  APPROVED: { label: 'Đã duyệt', cls: 'badge ok' },
  REJECTED: { label: 'Từ chối', cls: 'badge wrong' },
}

export function ManageCoursesPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [courses, setCourses] = useState<ManageCourseRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  // Admin không soạn nội dung: tạo khóa cho giảng viên, ẩn/hiện, xóa, duyệt yêu cầu; busy là id đang xử lý để chặn bấm lặp
  const isAdmin = user?.role === 'ADMIN'
  const [busy, setBusy] = useState<string | null>(null)
  const [requests, setRequests] = useState<CourseRequest[]>([])
  // Admin tạo khóa phải chọn giảng viên phụ trách (ADR-008)
  const [instructors, setInstructors] = useState<User[]>([])
  // Giảng viên tạo khóa bị lỗi: giữ tên và lỗi để gửi yêu cầu cho admin
  const [failed, setFailed] = useState<{ title: string; message: string } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const loadCourses = () =>
    api<ManageCourseRow[]>('/manage/courses')
      .then(setCourses)
      .catch((e: Error) => setError(e.message))
  const loadRequests = () =>
    api<CourseRequest[]>('/manage/course-requests')
      .then(setRequests)
      .catch((e: Error) => setError(e.message))

  useEffect(() => {
    void loadCourses()
    void loadRequests()
    if (isAdmin) {
      api<User[]>('/users')
        .then((list) => setInstructors(list.filter((u) => u.role === 'INSTRUCTOR' && u.status === 'ACTIVE')))
        .catch((e: Error) => setError(e.message))
    }
  }, [isAdmin])

  async function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    const title = String(data.get('title')).trim()
    if (!title) return
    setError(null)
    setNotice(null)
    setFailed(null)
    let instructorId: string | undefined
    if (isAdmin) {
      // Ô gõ tay có gợi ý: nhận email, họ tên, hoặc dòng gợi ý "Tên (email)"
      const typed = String(data.get('instructor')).trim().toLowerCase()
      const match = instructors.find(
        (u) =>
          u.email.toLowerCase() === typed ||
          u.fullName.toLowerCase() === typed ||
          instructorLabel(u).toLowerCase() === typed,
      )
      if (!match) {
        setError('Không tìm thấy giảng viên đang hoạt động khớp với tên hoặc email đã nhập')
        return
      }
      instructorId = match.id
    }
    setCreating(true)
    try {
      const course = await api<{ id: string }>('/manage/courses', {
        method: 'POST',
        body: JSON.stringify({ title, instructorId }),
      })
      if (!isAdmin) {
        navigate(`/manage/courses/${course.id}`)
        return
      }
      // Admin không soạn nội dung: ở lại trang, khóa mới hiện trong bảng
      form.reset()
      setNotice(`Đã tạo khóa "${title}". Giảng viên phụ trách sẽ soạn nội dung.`)
      await loadCourses()
    } catch (err) {
      const message = (err as Error).message
      setError(message)
      if (!isAdmin) setFailed({ title, message })
    } finally {
      setCreating(false)
    }
  }

  async function sendRequest(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    setCreating(true)
    setError(null)
    try {
      await api('/manage/course-requests', {
        method: 'POST',
        body: JSON.stringify({
          title: String(data.get('title')).trim(),
          note: String(data.get('note')).trim(),
        }),
      })
      setFailed(null)
      setNotice('Đã gửi yêu cầu. Admin duyệt xong, khóa học sẽ hiện trong danh sách của bạn.')
      await loadRequests()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setCreating(false)
    }
  }

  async function decide(r: CourseRequest, approve: boolean) {
    let adminNote = ''
    if (!approve) {
      const reason = window.prompt(`Lý do từ chối yêu cầu "${r.title}" (không bắt buộc):`)
      if (reason === null) return
      adminNote = reason
    }
    setError(null)
    setNotice(null)
    setBusy(r.id)
    try {
      await api(`/manage/course-requests/${r.id}/${approve ? 'approve' : 'reject'}`, {
        method: 'POST',
        body: JSON.stringify(approve ? {} : { adminNote }),
      })
      await Promise.all([loadRequests(), approve ? loadCourses() : null])
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  async function setPublished(c: ManageCourseRow) {
    setError(null)
    setBusy(c.id)
    try {
      const updated = await api<ManageCourseRow>(`/manage/courses/${c.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ published: !c.published }),
      })
      setCourses((list) => list?.map((x) => (x.id === c.id ? { ...x, published: updated.published } : x)) ?? null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  async function remove(c: ManageCourseRow) {
    if (!window.confirm(`Xóa khóa học "${c.title}"? Học viên sẽ mất quyền truy cập và không khôi phục được.`)) return
    setError(null)
    setBusy(c.id)
    try {
      await api(`/manage/courses/${c.id}`, { method: 'DELETE' })
      setCourses((list) => list?.filter((x) => x.id !== c.id) ?? null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  async function rejectDelete(c: ManageCourseRow) {
    setError(null)
    setBusy(c.id)
    try {
      await api(`/manage/courses/${c.id}/delete-request`, { method: 'DELETE' })
      setCourses((list) => list?.map((x) => (x.id === c.id ? { ...x, deleteRequestedAt: null } : x)) ?? null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const deleteRequests = courses?.filter((c) => c.deleteRequestedAt).length ?? 0

  return (
    <section className="stack">
      <div className="page-head">
        <h1>
          <TitleIcon icon={Library} color="#ff7f50" />
          Quản lý khóa học
        </h1>
        <Link to="/manage/paths" className="button secondary" style={{ '--ic': '#14b8a6' } as CSSProperties}>
          <Map size={18} aria-hidden="true" /> Quản lý lộ trình <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>

      <form className="card inline-form" onSubmit={onCreate}>
        <input name="title" aria-label="Tên khóa học mới" placeholder="Tên khóa học mới" required maxLength={200} />
        {isAdmin && (
          <InstructorCombo instructors={instructors} label={instructorLabel} />
        )}
        <button type="submit" className="ok" disabled={creating}><Plus size={18} aria-hidden="true" /> Tạo khóa học</button>
      </form>
      {isAdmin && instructors.length === 0 && (
        <p className="muted">Chưa có giảng viên nào đang hoạt động để giao khóa học.</p>
      )}

      {error && (
        <p className="error" role="alert" ref={scrollToError}>
          {error}
        </p>
      )}
      {notice && <p className="notice">{notice}</p>}

      {failed && (
        <form className="card stack" onSubmit={sendRequest}>
          <strong>Không tạo được khóa học? Gửi yêu cầu để admin tạo hộ.</strong>
          <label>
            Tên khóa học
            <input name="title" defaultValue={failed.title} required maxLength={200} />
          </label>
          <label>
            Lỗi gặp phải / ghi chú cho admin
            <textarea name="note" defaultValue={failed.message} maxLength={2000} rows={3} />
          </label>
          <div className="row">
            <button type="submit" className="ok" disabled={creating}><Send size={18} aria-hidden="true" /> Gửi yêu cầu cho admin</button>
            <button type="button" className="secondary" onClick={() => setFailed(null)}>
              Bỏ qua
            </button>
          </div>
        </form>
      )}

      {requests.length > 0 && (
        <div className="card table-wrap">
          <h2>
            {isAdmin ? 'Yêu cầu tạo khóa' : 'Yêu cầu đã gửi'}
            {isAdmin && ` (${requests.filter((r) => r.status === 'PENDING').length} chờ duyệt)`}
          </h2>
          <table>
            <thead>
              <tr>
                <th>Khóa xin tạo</th>
                {isAdmin && <th>Giảng viên</th>}
                <th>Ghi chú</th>
                <th>Trạng thái</th>
                {isAdmin && <th>Thao tác</th>}
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r.id}>
                  <td>
                    {r.course && !isAdmin ? <Link to={`/manage/courses/${r.course.id}`}>{r.title}</Link> : r.title}
                  </td>
                  {isAdmin && <td>{r.instructor.fullName}</td>}
                  <td>
                    {r.note}
                    {r.adminNote && <div className="muted">Admin: {r.adminNote}</div>}
                  </td>
                  <td>
                    <span className={REQUEST_STATUS[r.status].cls}>{REQUEST_STATUS[r.status].label}</span>
                  </td>
                  {isAdmin && (
                    <td>
                      {r.status === 'PENDING' && (
                        <div className="row">
                          <button type="button" className="ok" disabled={busy === r.id} aria-label={`Duyệt ${r.title}`} onClick={() => void decide(r, true)}><Check size={18} aria-hidden="true" /> Duyệt</button>
                          <button type="button" className="danger" disabled={busy === r.id} aria-label={`Từ chối ${r.title}`} onClick={() => void decide(r, false)}><Ban size={18} aria-hidden="true" /> Từ chối</button>
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!courses && !error && <p className="muted">Đang tải...</p>}
      {courses?.length === 0 && <p className="muted">{isAdmin ? 'Chưa có khóa học nào.' : 'Bạn chưa có khóa học nào.'}</p>}

      {isAdmin && deleteRequests > 0 && (
        <p className="notice">Có {deleteRequests} khóa học giảng viên xin xóa, đang chờ duyệt.</p>
      )}
      {courses && courses.length > 0 && (
        <div className="card table-wrap">
          <table>
            <thead>
              <tr>
                <th>Khóa học</th>
                {isAdmin && <th>Thao tác</th>}
                {isAdmin && <th>Giảng viên</th>}
                <th>Số chương</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {courses.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link to={isAdmin ? `/courses/${c.slug}` : `/manage/courses/${c.id}`}>{c.title}</Link>
                  </td>
                  {isAdmin && (
                    <td>
                      <div className="row">
                        <button type="button" className="secondary" disabled={busy === c.id} aria-label={`${c.published ? <><EyeOff size={18} aria-hidden="true" /> Ẩn</> : <><Rocket size={18} aria-hidden="true" /> Công bố</>} ${c.title}`} onClick={() => void setPublished(c)}>
                          {c.published ? <><EyeOff size={18} aria-hidden="true" /> Ẩn</> : <><Rocket size={18} aria-hidden="true" /> Công bố</>}
                        </button>
                        <button type="button" className="danger" disabled={busy === c.id} aria-label={`${c.deleteRequestedAt ? 'Duyệt xóa' : 'Xóa'} ${c.title}`} onClick={() => void remove(c)}><Trash size={16} aria-hidden="true" />
                          {c.deleteRequestedAt ? 'Duyệt xóa' : 'Xóa'}
                        </button>
                        {c.deleteRequestedAt && (
                          <button type="button" className="secondary" disabled={busy === c.id} aria-label={`Từ chối xóa ${c.title}`} onClick={() => void rejectDelete(c)}><Ban size={18} aria-hidden="true" /> Từ chối xóa</button>
                        )}
                      </div>
                    </td>
                  )}
                  {isAdmin && <td>{c.instructor.fullName}</td>}
                  <td>{c._count.chapters}</td>
                  <td>
                    <span className={c.published ? 'badge ok' : 'badge'}>
                      {c.published ? 'Đã công bố' : 'Bản nháp'}
                    </span>
                    {c.deleteRequestedAt && <span className="badge wrong">Chờ duyệt xóa</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
