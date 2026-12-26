import { SeaState } from '../../components/SeaState'
import { Eyebrow } from '../../components/Eyebrow'
import { useEffect, useState, type FormEvent, type CSSProperties } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '../../auth/auth-context'
import { api } from '../../lib/api'
import { scrollToError } from '../../lib/scroll-to-error'
import type { ManagePathRow } from '../../lib/courses'
import { ArrowRight, EyeOff, Library, Plus, Rocket, Trash } from 'lucide-react'
import { askConfirm } from '../../lib/dialog'

export function ManagePathsPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [paths, setPaths] = useState<ManagePathRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  // Admin chỉ xem, ẩn/hiện và xóa; id lộ trình đang xử lý để chặn bấm lặp
  const isAdmin = user?.role === 'ADMIN'
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    api<ManagePathRow[]>('/manage/paths')
      .then(setPaths)
      .catch((e: Error) => setError(e.message))
  }, [])

  async function onCreate(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const title = String(new FormData(e.currentTarget).get('title')).trim()
    if (!title) return
    setCreating(true)
    setError(null)
    try {
      const path = await api<{ id: string }>('/manage/paths', {
        method: 'POST',
        body: JSON.stringify({ title }),
      })
      navigate(`/manage/paths/${path.id}`)
    } catch (err) {
      setError((err as Error).message)
      setCreating(false)
    }
  }

  async function setPublished(p: ManagePathRow) {
    setError(null)
    setBusy(p.id)
    try {
      const updated = await api<ManagePathRow>(`/manage/paths/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ published: !p.published }),
      })
      setPaths((list) => list?.map((x) => (x.id === p.id ? { ...x, published: updated.published } : x)) ?? null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  async function remove(p: ManagePathRow) {
    if (!await askConfirm(`Xóa lộ trình "${p.title}"? Các khóa học trong lộ trình vẫn giữ nguyên.`)) return
    setError(null)
    setBusy(p.id)
    try {
      await api(`/manage/paths/${p.id}`, { method: 'DELETE' })
      setPaths((list) => list?.filter((x) => x.id !== p.id) ?? null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="stack">
      <div className="page-head">
        <h1>
          <Eyebrow>Hải trình</Eyebrow>
          Quản lý lộ trình
        </h1>
        <Link to="/manage" className="button secondary" style={{ '--ic': '#ff7f50' } as CSSProperties}>
          <Library size={18} aria-hidden="true" /> Quản lý khóa học <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>

      {!isAdmin && (
        <form className="card inline-form" onSubmit={onCreate}>
          <input name="title" placeholder="Tên lộ trình mới, vd. Frontend cơ bản" required maxLength={200} />
          <button type="submit" className="ok" disabled={creating}><Plus size={18} aria-hidden="true" /> Tạo lộ trình</button>
        </form>
      )}

      {error && (
        <p className="error" role="alert" ref={scrollToError}>
          {error}
        </p>
      )}
      {!paths && !error && <SeaState />}
      {paths?.length === 0 && <p className="muted">{isAdmin ? 'Chưa có lộ trình nào.' : 'Bạn chưa có lộ trình nào.'}</p>}

      {paths && paths.length > 0 && (
        <div className="card table-wrap">
          <table>
            <thead>
              <tr>
                <th>Lộ trình</th>
                {isAdmin && <th>Thao tác</th>}
                {isAdmin && <th>Người tạo</th>}
                <th>Số khóa</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {paths.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link to={isAdmin ? `/paths/${p.slug}` : `/manage/paths/${p.id}`}>{p.title}</Link>
                  </td>
                  {isAdmin && (
                    <td>
                      <div className="row">
                        <button type="button" className="secondary" disabled={busy === p.id} aria-label={`${p.published ? <><EyeOff size={18} aria-hidden="true" /> Ẩn</> : <><Rocket size={18} aria-hidden="true" /> Công bố</>} ${p.title}`} onClick={() => void setPublished(p)}>
                          {p.published ? <><EyeOff size={18} aria-hidden="true" /> Ẩn</> : <><Rocket size={18} aria-hidden="true" /> Công bố</>}
                        </button>
                        <button type="button" className="danger" disabled={busy === p.id} aria-label={`Xóa ${p.title}`} onClick={() => void remove(p)}><Trash size={16} aria-hidden="true" /> Xóa</button>
                      </div>
                    </td>
                  )}
                  {isAdmin && <td>{p.createdBy.fullName}</td>}
                  <td>{p._count.courses}</td>
                  <td>
                    <span className={p.published ? 'badge ok' : 'badge'}>
                      {p.published ? 'Đã công bố' : 'Bản nháp'}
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
