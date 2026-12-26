import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { useAuth } from '../../auth/auth-context'
import { api } from '../../lib/api'
import { ACTIVITY_EVENT, StreakContext, type Streak } from '../../lib/streak'
import { StreakPopup } from './StreakPopup'

export function StreakProvider({ children }: { children: ReactNode }) {
  const { user, welcome } = useAuth()
  const studentId = user?.role === 'STUDENT' ? user.id : null
  const [state, setState] = useState<{ owner: string; streak: Streak } | null>(null)
  const [celebrate, setCelebrate] = useState<number | null>(null)
  const { pathname } = useLocation()
  // Đổi tài khoản thì không hiện số của người trước
  const streak = state && state.owner === studentId ? state.streak : null
  const studied = useRef(false)
  studied.current = !!streak?.studiedToday

  useEffect(() => {
    if (!studentId) return
    let cancelled = false
    const load = async () => {
      const next = await api<Streak>('/streak')
      if (cancelled) return
      setState({ owner: studentId, streak: next })
      if (!next.studiedToday) return
      // Server chỉ trả show=true một lần mỗi ngày, kể cả nhiều tab hay nhiều máy
      const { show } = await api<{ show: boolean }>('/streak/celebrated', { method: 'POST' })
      if (show && !cancelled) setCelebrate(next.current)
    }
    const refresh = () => void load().catch(() => {})
    // Đã thắp rồi thì bỏ qua (video lưu tiến độ liên tục)
    const onActivity = () => !studied.current && refresh()
    refresh()
    window.addEventListener(ACTIVITY_EVENT, onActivity)
    window.addEventListener('focus', refresh)
    return () => {
      cancelled = true
      window.removeEventListener(ACTIVITY_EVENT, onActivity)
      window.removeEventListener('focus', refresh)
    }
  }, [studentId, pathname])

  return (
    <StreakContext.Provider
      value={{ streak, setStreak: (s) => studentId && setState({ owner: studentId, streak: s }) }}
    >
      {children}
      {celebrate !== null && !welcome && <StreakPopup days={celebrate} onClose={() => setCelebrate(null)} />}
    </StreakContext.Provider>
  )
}
