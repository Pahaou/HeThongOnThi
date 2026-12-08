import { createContext, useContext } from 'react'
import type { Role, User } from '../lib/api'

export interface AuthState {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  register: (
    email: string,
    password: string,
    fullName: string,
    role: Extract<Role, 'STUDENT' | 'INSTRUCTOR'>,
  ) => Promise<{ pending: boolean }>
  logout: () => Promise<void>
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth phải dùng bên trong AuthProvider')
  return ctx
}
