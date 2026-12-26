import { SeaState } from '../components/SeaState'
import { Eyebrow } from '../components/Eyebrow'
import { UserPlus } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { api, ROLE_LABEL, type User } from '../lib/api'
import { scrollToError } from '../lib/scroll-to-error'
import { formatDateTime } from '../lib/practice'
import { inactiveYears } from '../lib/user-activity'
import { askConfirm } from '../lib/dialog'

const FILTERS = [
  { value: 'all', label: 'Tất cả' },
  { value: 'pending', label: 'Chờ duyệt' },
  { value: 'active', label: 'Đang hoạt động' },
  { value: 'disabled', label: 'Đã ngưng' },
  { value: 'idle1', label: 'Không hoạt động trên 1 năm' },
  { value: 'idle2', label: 'Không hoạt động trên 2 năm' },
  { value: 'idle3', label: 'Không hoạt động trên 3 năm' },
] as const
type Filter = (typeof FILTERS)[number]['value']

function matches(u: User, filter: Filter, now: Date): boolean {
  if (filter === 'all') return true
  if (filter === 'pending') return u.status === 'PENDING'
  if (filter === 'active') return u.status === 'ACTIVE'
  if (filter === 'disabled') return u.status === 'DISABLED'
  // "trên N năm" nghĩa là đã trọn N năm không hoạt động (cùng cách tính với inactiveYears)
  return inactiveYears(u, now) >= Number(filter.slice(4))
}

export function AdminUsersPage() {
  const [users, setUsers] = useState<User[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')
  const [busy, setBusy] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    api<User[]>('/users')
      .then(setUsers)
      .catch((err: Error) => setError(err.message))
  }, [])

  const shown = useMemo(() => {
    const now = new Date()
    // sort ổn định: người chờ duyệt lên đầu, còn lại giữ thứ tự server
    return (users ?? [])
      .filter((u) => matches(u, filter, now))
      .sort((a, b) => Number(b.status === 'PENDING') - Number(a.status === 'PENDING'))
  }, [users, filter])

  async function setActive(u: User, active: boolean) {
    if (!active && !await askConfirm(`Ngưng tài khoản ${u.email}? Người này sẽ bị đăng xuất và không đăng nhập được.`)) return
    setError(null)
    setBusy(u.id)
    try {
      const updated = await api<User>(`/users/${u.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ active }),
      })
      setUsers((list) => list?.map((x) => (x.id === u.id ? updated : x)) ?? null)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  async function resetPassword(u: User) {
    if (!await askConfirm(`Đặt lại mật khẩu của ${u.email}? Mật khẩu cũ hết hiệu lực và người này bị đăng xuất khỏi mọi thiết bị.`)) return
    setError(null)
    setNotice(null)
    setBusy(u.id)
    try {
      const { password } = await api<{ password: string }>(`/users/${u.id}/reset-password`, { method: 'POST' })
      setNotice(`Mật khẩu tạm của ${u.email}: ${password} – chỉ hiện một lần, hãy chép gửi ngay và nhắc người dùng đổi ở Thông tin cá nhân.`)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  // Ngoài giảng viên tự đăng ký chờ duyệt, admin cấp được tài khoản dùng ngay rồi gửi email + mật khẩu
  async function createInstructor(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const formEl = e.currentTarget
    const form = new FormData(formEl)
    setError(null)
    setNotice(null)
    setCreating(true)
    try {
      const created = await api<User>('/users', {
        method: 'POST',
        body: JSON.stringify({
          fullName: String(form.get('fullName')),
          email: String(form.get('email')),
          password: String(form.get('password')),
        }),
      })
      setUsers((list) => (list ? [created, ...list] : list))
      setNotice(`Đã cấp tài khoản giảng viên ${created.email}. Hãy gửi email và mật khẩu cho giảng viên.`)
      formEl.reset()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setCreating(false)
    }
  }

  return (
    <section className="card">
      <h1>
          <Eyebrow>Hải đăng điều hành</Eyebrow>
          Người dùng
        </h1>
      <h2>Cấp tài khoản giảng viên</h2>
      <form className="row" onSubmit={(e) => void createInstructor(e)}>
        <label className="grow">
          Họ và tên
          <input name="fullName" autoComplete="off" required maxLength={100} />
        </label>
        <label className="grow">
          Email
          <input name="email" type="email" autoComplete="off" autoCapitalize="none" spellCheck={false} required maxLength={254} />
        </label>
        <label className="grow">
          Mật khẩu (tối thiểu 8 ký tự)
          {/* Ô hiện chữ để admin chép gửi giảng viên: tắt tự viết hoa/sửa chính tả, kẻo mật khẩu lưu khác cái admin thấy mình gõ */}
          <input
            name="password"
            type="text"
            autoComplete="new-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
            minLength={8}
            maxLength={72}
          />
        </label>
        <button type="submit" disabled={creating} aria-busy={creating}>
          <UserPlus size={18} aria-hidden="true" />
          {creating ? 'Đang tạo...' : 'Cấp tài khoản'}
        </button>
      </form>
      {notice && (
        <p className="notice" role="status" ref={scrollToError}>
          {notice}
        </p>
      )}
      {error && (
        <p className="error" role="alert" ref={scrollToError}>
          {error}
        </p>
      )}
      {!users && !error && <SeaState />}
      {users && (
        <>
          <label className="user-filter">
            Lọc
            <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
              {FILTERS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Họ tên</th>
                  <th>Trạng thái</th>
                  <th>Email</th>
                  <th>Vai trò</th>
                  <th>Hoạt động cuối</th>
                  <th>Mật khẩu</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((u) => (
                  <tr key={u.id}>
                    <td>{u.fullName}</td>
                    <td>
                      {u.role !== 'ADMIN' && (
                        <span className="user-status">
                          <button
                            type="button"
                            role="switch"
                            className="switch"
                            aria-checked={u.status === 'ACTIVE'}
                            aria-label={`Tài khoản ${u.email} hoạt động`}
                            disabled={busy === u.id}
                            onClick={() => void setActive(u, u.status !== 'ACTIVE')}
                          />
                          {u.status === 'PENDING' && <span className="badge warn">Chờ duyệt</span>}
                          {u.status === 'DISABLED' && <span className="muted">Đã ngưng</span>}
                        </span>
                      )}
                    </td>
                    <td>{u.email}</td>
                    <td>{ROLE_LABEL[u.role]}</td>
                    <td>{u.lastActiveAt ? formatDateTime(u.lastActiveAt) : 'Chưa đăng nhập'}</td>
                    <td>
                      {u.role !== 'ADMIN' && (
                        <button
                          type="button"
                          className="secondary small"
                          aria-label={`Đặt lại mật khẩu ${u.email}`}
                          disabled={busy === u.id}
                          onClick={() => void resetPassword(u)}
                        >
                          Đặt lại mật khẩu
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  )
}
