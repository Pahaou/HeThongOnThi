import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  api,
  refreshSession,
  setAccessToken,
  setSessionExpiredHandler,
  type AuthResponse,
  type User,
} from '../lib/api'
import { disablePush } from '../lib/push'
import { AuthContext, type AuthState, type SocialLogin } from './auth-context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [welcome, setWelcome] = useState(false)

  useEffect(() => {
    setSessionExpiredHandler(() => setUser(null))
    // Thử khôi phục phiên từ cookie refresh token khi tải trang
    refreshSession()
      .then((data) => setUser(data.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false))
    return () => setSessionExpiredHandler(null)
  }, [])

  const applyAuth = useCallback((data: AuthResponse) => {
    setAccessToken(data.accessToken)
    setUser(data.user)
    setWelcome(data.user.role !== 'ADMIN')
  }, [])
  const dismissWelcome = useCallback(() => setWelcome(false), [])

  const login = useCallback(
    async (email: string, password: string, remember: boolean) => {
      applyAuth(
        await api<AuthResponse>('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password, remember }),
        }),
      )
    },
    [applyAuth],
  )

  const loginWithSocial = useCallback(
    async ({ provider, ...request }: SocialLogin) => {
      applyAuth(
        await api<AuthResponse>(`/auth/${provider}`, {
          method: 'POST',
          body: JSON.stringify(request),
        }),
      )
    },
    [applyAuth],
  )

  const register = useCallback(
    async (email: string, password: string, fullName: string, role: string) => {
      const data = await api<AuthResponse | { pending: true }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, password, fullName, role }),
      })
      if ('pending' in data) return false
      applyAuth(data)
      return true
    },
    [applyAuth],
  )

  const logout = useCallback(async () => {
    // Lỗi mạng cũng không được chặn đăng xuất
    await disablePush().catch(() => {})
    try {
      await api<void>('/auth/logout', { method: 'POST' })
    } finally {
      setAccessToken(null)
      setUser(null)
      setWelcome(false)
    }
  }, [])

  const value = useMemo<AuthState>(
    () => ({ user, loading, login, loginWithSocial, register, logout, updateUser: setUser, welcome, dismissWelcome }),
    [user, loading, login, loginWithSocial, register, logout, welcome, dismissWelcome],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
