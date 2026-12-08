import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../../auth/auth-context'
import { api } from '../../lib/api'
import { scrollToError } from '../../lib/scroll-to-error'
import type { ManageCourseRow } from '../../lib/courses'
import { ArrowRight } from 'lucide-react'

export function ManageCoursesPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [courses, setCourses] = useState<ManageCourseRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  // Admin chỉ xem, ẩn/hiện và xóa; id khóa đang xử lý để chặn bấm lặp
  const isAdmin = user?.role === 'ADMIN'
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    api<ManageCourseRow[]>('/manage/courses')
      .then(setCourses)
      .catch((e: Error) => setError(e.message))
  }, [])

  async function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const title = String(new FormData(e.currentTarget).get('title')).trim()
    if (!title) return
    setCreating(true)
    setError(null)
    try {
      const course = await api<{ id: string }>('/manage/courses', {
        method: 'POST',
        body: JSON.stringify({ title }),
      })
      navigate(`/manage/courses/${course.id}`)
    } catch (err) {
      setError((err as Error).message)
      setCreating(false)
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

  return (
    <section className="stack">
      <div className="page-head">
        <h1>Quản lý khóa học</h1>
        <Link to="/manage/paths">Quản lý lộ trình <ArrowRight size={16} /></Link>
      </div>

      {!isAdmin && (
        <form className="card inline-form" onSubmit={onCreate}>
          <input name="title" placeholder="Tên khóa học mới" required maxLength={200} />
          <button type="submit" disabled={creating}>
            Tạo khóa học
          </button>
        </form>
      )}

      {error && (
        <p className="error" role="alert" ref={scrollToError}>
          {error}
        </p>
      )}
      {!courses && !error && <p className="muted">Đang tải...</p>}
      {courses?.length === 0 && <p className="muted">{isAdmin ? 'Chưa có khóa học nào.' : 'Bạn chưa có khóa học nào.'}</p>}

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
                        <button type="button" className="secondary" disabled={busy === c.id} aria-label={`${c.published ? 'Ẩn' : 'Công bố'} ${c.title}`} onClick={() => void setPublished(c)}>
                          {c.published ? 'Ẩn' : 'Công bố'}
                        </button>
                        <button type="button" className="danger" disabled={busy === c.id} aria-label={`Xóa ${c.title}`} onClick={() => void remove(c)}>
                          Xóa
                        </button>
                      </div>
                    </td>
                  )}
                  {isAdmin && <td>{c.instructor.fullName}</td>}
                  <td>{c._count.chapters}</td>
                  <td>
                    <span className={c.published ? 'badge ok' : 'badge'}>
                      {c.published ? 'Đã công bố' : 'Bản nháp'}
                    </span>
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
