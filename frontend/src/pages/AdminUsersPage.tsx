import { TitleIcon } from '../components/TitleIcon'
import { Users } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { api, ROLE_LABEL, type User } from '../lib/api'
import { scrollToError } from '../lib/scroll-to-error'
import { formatDateTime } from '../lib/practice'
import { inactiveYears } from '../lib/user-activity'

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
    if (!active && !window.confirm(`Ngưng tài khoản ${u.email}? Người này sẽ bị đăng xuất và không đăng nhập được.`)) return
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

  return (
    <section className="card">
      <h1>
          <TitleIcon icon={Users} color="#0ea5e9" />
          Người dùng
        </h1>
      {error && (
        <p className="error" role="alert" ref={scrollToError}>
          {error}
        </p>
      )}
      {!users && !error && <p className="muted">Đang tải...</p>}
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
