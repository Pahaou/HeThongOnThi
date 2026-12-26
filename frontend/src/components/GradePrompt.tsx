import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router'
import { GraduationCap } from 'lucide-react'
import { useAuth } from '../auth/auth-context'
import { api, type User } from '../lib/api'
import { GRADE_GROUPS } from '../lib/courses'
import { isAuthPage, isExamTake } from '../lib/routes'

// "Để sau": không hỏi lại trong phiên trình duyệt này
const LATER_KEY = 'grade-prompt-later'

/** Học viên chưa khai lớp: hỏi một lần sau khi đăng nhập (sửa lại ở trang Thông tin cá nhân). */
export function GradePrompt() {
  const { user, updateUser, welcome } = useAuth()
  const { pathname } = useLocation()
  const ref = useRef<HTMLDialogElement>(null)
  const [later, setLater] = useState(() => sessionStorage.getItem(LATER_KEY) === '1')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const show =
    user?.role === 'STUDENT' &&
    user.grade === null &&
    !later &&
    // đợi đóng popup chào mừng rồi mới hỏi
    !welcome &&
    !isAuthPage(pathname) &&
    !isExamTake(pathname)

  useEffect(() => {
    const d = ref.current
    if (show && d && !d.open) d.showModal()
    if (!show && d?.open) d.close()
  }, [show])

  function postpone() {
    sessionStorage.setItem(LATER_KEY, '1')
    setLater(true)
  }

  async function choose(grade: number) {
    setSaving(true)
    setError(null)
    try {
      updateUser(await api<User>('/auth/me', { method: 'PATCH', body: JSON.stringify({ grade }) }))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSaving(false)
    }
  }

  if (!show) return null
  return (
    <dialog
      ref={ref}
      className="confirm-dialog ask-dialog grade-prompt"
      aria-labelledby="grade-prompt-title"
      onCancel={(e) => {
        e.preventDefault()
        postpone()
      }}
    >
      <span className="ask-dialog-icon" aria-hidden="true">
        <GraduationCap size={34} />
      </span>
      <h2 id="grade-prompt-title">Bạn đang học lớp mấy?</h2>
      <p className="muted">Để QuizAce gợi ý khóa học hợp với bạn. Bạn có thể đổi lại trong Thông tin cá nhân.</p>
      {GRADE_GROUPS.map((g) => (
        <fieldset key={g.title} className="grade-group" disabled={saving}>
          <legend>{g.title}</legend>
          {g.grades.map((n) => (
            <button key={n} type="button" className="secondary" onClick={() => void choose(n)}>
              Lớp {n}
            </button>
          ))}
        </fieldset>
      ))}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button type="button" className="link" onClick={postpone}>
        Để sau
      </button>
    </dialog>
  )
}
