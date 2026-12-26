import { useState, type FormEvent } from 'react'
import { KeyRound, Save } from 'lucide-react'
import { useAuth } from '../auth/auth-context'
import { AvatarPicker } from '../components/AvatarPicker'
import { Eyebrow } from '../components/Eyebrow'
import { NotificationSettings } from '../components/NotificationSettings'
import { api, ROLE_LABEL, type User } from '../lib/api'
import { GRADE_GROUPS } from '../lib/courses'

/** Thông tin cá nhân: sửa họ tên, lớp (học viên) và đổi mật khẩu. */
export function ProfilePage() {
  const { user, updateUser } = useAuth()
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pwBusy, setPwBusy] = useState(false)
  const [pwNotice, setPwNotice] = useState<string | null>(null)
  const [pwError, setPwError] = useState<string | null>(null)
  if (!user) return null
  const isStudent = user.role === 'STUDENT'

  async function onSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const grade = form.get('grade')
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const body = { fullName: String(form.get('fullName')), ...(isStudent && grade && { grade: Number(grade) }) }
      updateUser(await api<User>('/auth/me', { method: 'PATCH', body: JSON.stringify(body) }))
      setNotice('Đã lưu thông tin.')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  async function onChangePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const el = e.currentTarget
    const form = new FormData(el)
    setPwError(null)
    setPwNotice(null)
    if (form.get('newPassword') !== form.get('confirm')) return setPwError('Mật khẩu nhập lại không khớp')
    setPwBusy(true)
    try {
      await api<void>('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: form.get('currentPassword'), newPassword: form.get('newPassword') }),
      })
      el.reset()
      setPwNotice('Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.')
    } catch (err) {
      setPwError((err as Error).message)
    } finally {
      setPwBusy(false)
    }
  }

  return (
    <section className="stack profile-page">
      <div className="page-head">
        <h1>
          <Eyebrow>Bến cảng của bạn</Eyebrow>
          Thông tin cá nhân
        </h1>
      </div>

      <form className="card stack" onSubmit={onSave}>
        <div className="profile-head">
          <AvatarPicker />
          <div>
            <strong>{user.fullName}</strong>
            <span className={`role-chip role-${user.role.toLowerCase()}`}>{ROLE_LABEL[user.role]}</span>
          </div>
        </div>
        <label>
          Email (dùng để đăng nhập, không đổi được)
          <input value={user.email} readOnly />
        </label>
        <label>
          Họ và tên
          <input name="fullName" defaultValue={user.fullName} required maxLength={100} />
        </label>
        {isStudent && (
          <label>
            Lớp đang học
            <select name="grade" defaultValue={user.grade ?? ''} required>
              <option value="" disabled>
                Chọn lớp
              </option>
              {GRADE_GROUPS.map((g) => (
                <optgroup key={g.title} label={g.title}>
                  {g.grades.map((n) => (
                    <option key={n} value={n}>
                      Lớp {n}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {notice && <p className="notice">{notice}</p>}
        <div>
          <button type="submit" className="ok" disabled={saving}>
            <Save size={18} aria-hidden="true" /> {saving ? 'Đang lưu...' : 'Lưu thông tin'}
          </button>
        </div>
      </form>

      {user.role !== 'ADMIN' && <NotificationSettings role={user.role} />}

      {user?.googleOnly ? (
        <p className="card muted">
          Bạn đăng nhập bằng Google hoặc Facebook nên tài khoản chưa có mật khẩu. Cần mật khẩu thì nhờ quản trị viên đặt lại.
        </p>
      ) : (
        <form className="card stack" onSubmit={onChangePassword}>
          <h2>
            <KeyRound size={20} aria-hidden="true" /> Đổi mật khẩu
          </h2>
          <label>
            Mật khẩu hiện tại
            <input name="currentPassword" type="password" autoComplete="current-password" required maxLength={72} />
          </label>
          <label>
            Mật khẩu mới (ít nhất 8 ký tự)
            <input name="newPassword" type="password" autoComplete="new-password" required minLength={8} maxLength={72} />
          </label>
          <label>
            Nhập lại mật khẩu mới
            <input name="confirm" type="password" autoComplete="new-password" required minLength={8} maxLength={72} />
          </label>
          {pwError && (
            <p className="error" role="alert">
              {pwError}
            </p>
          )}
          {pwNotice && <p className="notice">{pwNotice}</p>}
          <div>
            <button type="submit" disabled={pwBusy}>
              <KeyRound size={18} aria-hidden="true" /> {pwBusy ? 'Đang đổi...' : 'Đổi mật khẩu'}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
