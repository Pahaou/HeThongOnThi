import { SeaState } from '../../components/SeaState'
import { Eyebrow } from '../../components/Eyebrow'
import { MaintenanceNotice } from '../../components/Maintenance'
import { SystemError } from '../../components/SystemError'
import { useEffect, useState, type CSSProperties } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../../auth/auth-context'
import { api } from '../../lib/api'
import { scrollToError } from '../../lib/scroll-to-error'
import { isApproved, reviewBadge, type CourseRevision, type ManageCourseRow } from '../../lib/courses'
import { isCourseContent, type DraftRow } from '../../lib/draft-saver'
import { listDrafts, removeDraft } from '../../lib/drafts'
import { formatDateTime, useMaintenance } from '../../lib/incidents'
import { ArrowRight, Ban, Check, Eye, EyeOff, Lock, LockOpen, Map, Pencil, Plus, Rocket, Trash } from 'lucide-react'
import { askConfirm } from '../../lib/dialog'
import { askReason, decideDelete, reviewCourse } from '../../lib/reviews'

const draftTitle = (d: DraftRow) => (isCourseContent(d.content) && d.content.title.trim()) || 'Chưa đặt tên'

export function ManageCoursesPage() {
  const { user } = useAuth()
  const [courses, setCourses] = useState<ManageCourseRow[] | null>(null)
  const [error, setError] = useState<unknown>(null)
  // Admin không tạo hay soạn nội dung: chỉ duyệt, ẩn/hiện, khóa/mở khóa và duyệt xóa (ADR-009, ADR-010)
  const isAdmin = user?.role === 'ADMIN'
  // id đang xử lý, để chặn bấm lặp
  const [busy, setBusy] = useState<string | null>(null)
  const [drafts, setDrafts] = useState<DraftRow[]>([])
  const { maintenance } = useMaintenance(!isAdmin)
  const instructorId = isAdmin ? null : user?.id

  const load = () => api<ManageCourseRow[]>('/manage/courses').then(setCourses)
  useEffect(() => {
    void load().catch(setError)
    if (instructorId) {
      void listDrafts(instructorId).then(({ drafts, error }) => {
        setDrafts(drafts.filter((d) => !d.courseId))
        if (error) setError(error)
      })
    }
  }, [instructorId])

  async function run(c: { id: string }, action: () => Promise<void>) {
    setError(null)
    setBusy(c.id)
    try {
      await action()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(null)
    }
  }

  const patchRow = (id: string, patch: Partial<ManageCourseRow>) =>
    setCourses((list) => list?.map((x) => (x.id === id ? { ...x, ...patch } : x)) ?? null)

  const setPublished = (c: ManageCourseRow) =>
    run(c, async () => {
      const { published, reviewStatus } = await api<ManageCourseRow>(`/manage/courses/${c.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ published: !c.published }),
      })
      patchRow(c.id, { published, reviewStatus })
    })

  const toggleLock = (c: ManageCourseRow) =>
    run(c, async () => {
      const reason = c.lockedAt ? '' : await askReason(`Lý do khóa "${c.title}" (giảng viên sẽ thấy):`)
      if (reason === null) return
      const { lockedAt, lockReason, published, reviewStatus } = await api<ManageCourseRow>(`/manage/courses/${c.id}/lock`, {
        method: c.lockedAt ? 'DELETE' : 'PUT',
        ...(!c.lockedAt && { body: JSON.stringify({ reason }) }),
      })
      patchRow(c.id, { lockedAt, lockReason, published, reviewStatus })
    })

  const settleDelete = (c: ManageCourseRow, approve: boolean) =>
    run(c, async () => {
      if (await decideDelete(c.title, c.id, approve)) await load()
    })

  // Thứ đang chờ duyệt của một dòng: bản sửa, hoặc chính khóa chưa đăng
  const pendingOf = (c: ManageCourseRow): CourseRevision | undefined =>
    [...c.revisions, c].find((x) => x.reviewStatus === 'PENDING')

  const review = (c: ManageCourseRow, target: CourseRevision, approve: boolean) =>
    run(c, async () => {
      try {
        await reviewCourse(c.title, c.id, target, approve)
      } finally {
        await load()
      }
    })

  async function dropDraft(d: DraftRow) {
    if (!instructorId || !(await askConfirm(`Xóa bản nháp "${draftTitle(d)}"? Không khôi phục được.`))) return
    await run(d, async () => {
      await removeDraft(instructorId, d.id)
      setDrafts((list) => list.filter((x) => x.id !== d.id))
    })
  }

  // Admin thấy việc chờ duyệt trước
  const rows = isAdmin && courses ? [...courses].sort((a, b) => +!!pendingOf(b) - +!!pendingOf(a)) : courses
  const reviews = courses?.filter(pendingOf).length ?? 0
  const deleteRequests = courses?.filter((c) => c.deleteRequestedAt).length ?? 0

  return (
    <section className="stack">
      <div className="page-head">
        <h1>
          <Eyebrow>Hải đăng điều hành</Eyebrow>
          Quản lý khóa học
        </h1>
        <Link to="/manage/paths" className="button secondary" style={{ '--ic': '#14b8a6' } as CSSProperties}>
          <Map size={18} aria-hidden="true" /> Quản lý lộ trình <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>

      {maintenance && <MaintenanceNotice maintenance={maintenance} />}
      {!isAdmin && (
        <div>
          <Link to="/manage/courses/new" className="button">
            <Plus size={18} aria-hidden="true" /> Tạo khóa học mới
          </Link>
        </div>
      )}

      {!!error && (
        <div ref={scrollToError}>
          <SystemError error={error} feature="COURSE_EDIT" />
        </div>
      )}

      {drafts.length > 0 && (
        <div className="card table-wrap">
          <h2>Bản nháp chưa tạo khóa ({drafts.length})</h2>
          <table>
            <thead>
              <tr>
                <th>Tên</th>
                <th>Sửa lần cuối</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {drafts.map((d) => (
                <tr key={d.id}>
                  <td>
                    {draftTitle(d)} {d.localOnly && <span className="badge warn">Chỉ có trên trình duyệt này</span>}
                  </td>
                  <td>{formatDateTime(d.updatedAt)}</td>
                  <td>
                    <div className="row">
                      <Link className="button secondary" to={`/manage/courses/new?draft=${d.id}`}>
                        <Pencil size={16} aria-hidden="true" /> Soạn tiếp
                      </Link>
                      <button type="button" className="danger" disabled={busy === d.id} aria-label={`Xóa nháp ${draftTitle(d)}`} onClick={() => void dropDraft(d)}>
                        <Trash size={16} aria-hidden="true" /> Xóa
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!courses && !error && <SeaState />}
      {courses?.length === 0 && <p className="muted">{isAdmin ? 'Chưa có khóa học nào.' : 'Bạn chưa có khóa học nào.'}</p>}

      {isAdmin && reviews > 0 && <p className="notice">Có {reviews} khóa học đang chờ duyệt đăng.</p>}
      {isAdmin && deleteRequests > 0 && (
        <p className="notice">Có {deleteRequests} khóa học giảng viên xin xóa, đang chờ duyệt.</p>
      )}
      {rows && rows.length > 0 && (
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
              {rows.map((c) => {
                const pending = pendingOf(c)
                const badge = reviewBadge(c)
                return (
                <tr key={c.id}>
                  <td>
                    <Link to={isAdmin ? `/courses/${c.slug}` : `/manage/courses/${c.id}`}>{c.title}</Link>
                  </td>
                  {isAdmin && (
                    <td>
                      <div className="row">
                        {pending && (
                          <>
                            <Link className="button secondary" to={`/courses/${pending.slug}`} aria-label={`Xem bản chờ duyệt của ${c.title}`}><Eye size={16} aria-hidden="true" /> Xem bản chờ duyệt</Link>
                            <button type="button" className="ok" disabled={busy === c.id} aria-label={`Duyệt ${c.title}`} onClick={() => void review(c, pending, true)}><Check size={16} aria-hidden="true" /> Duyệt</button>
                            <button type="button" className="danger" disabled={busy === c.id} aria-label={`Từ chối ${c.title}`} onClick={() => void review(c, pending, false)}><Ban size={16} aria-hidden="true" /> Từ chối</button>
                          </>
                        )}
                        {isApproved(c) && (
                          <button type="button" className="secondary" disabled={busy === c.id || !!c.lockedAt} aria-label={`${c.published ? 'Ẩn' : 'Hiện'} ${c.title}`} onClick={() => void setPublished(c)}>
                            {c.published ? <><EyeOff size={18} aria-hidden="true" /> Ẩn</> : <><Rocket size={18} aria-hidden="true" /> Hiện</>}
                          </button>
                        )}
                        <button type="button" className={c.lockedAt ? 'secondary' : 'danger'} disabled={busy === c.id} aria-label={`${c.lockedAt ? 'Mở khóa' : 'Khóa'} ${c.title}`} onClick={() => void toggleLock(c)}>
                          {c.lockedAt ? <><LockOpen size={16} aria-hidden="true" /> Mở khóa</> : <><Lock size={16} aria-hidden="true" /> Khóa</>}
                        </button>
                        {c.deleteRequestedAt && (
                          <button type="button" className="danger" disabled={busy === c.id} aria-label={`Duyệt xóa ${c.title}`} onClick={() => void settleDelete(c, true)}><Trash size={16} aria-hidden="true" /> Duyệt xóa</button>
                        )}
                        {c.deleteRequestedAt && (
                          <button type="button" className="secondary" disabled={busy === c.id} aria-label={`Từ chối xóa ${c.title}`} onClick={() => void settleDelete(c, false)}><Ban size={18} aria-hidden="true" /> Từ chối xóa</button>
                        )}
                      </div>
                    </td>
                  )}
                  {isAdmin && <td>{c.instructor.fullName}</td>}
                  <td>{c._count.chapters}</td>
                  <td>
                    <span className={badge.className} title={c.lockReason || c.rejectReason || undefined}>{badge.text}</span>
                    {c.revisions.map((r) => (
                      <span key={r.id} className="badge warn" title={r.rejectReason || undefined}>
                        Bản sửa: {reviewBadge({ ...r, published: false, lockedAt: null }).text}
                      </span>
                    ))}
                    {c.deleteRequestedAt && <span className="badge wrong">Chờ duyệt xóa</span>}
                  </td>
                </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
