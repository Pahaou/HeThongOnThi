import { createContext, useContext } from 'react'
import type { User } from '../lib/api'

export interface AuthState {
  user: User | null
  loading: boolean
  login: (email: string, password: string, remember: boolean) => Promise<void>
  /** credential: ID token Google Identity Services trả về */
  loginWithGoogle: (credential: string, remember: boolean) => Promise<void>
  /** Luôn tạo tài khoản học viên; tài khoản giảng viên do admin cấp */
  register: (email: string, password: string, fullName: string) => Promise<void>
  logout: () => Promise<void>
  /** Cập nhật người dùng đang đăng nhập sau khi sửa thông tin cá nhân */
  updateUser: (user: User) => void
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth phải dùng bên trong AuthProvider')
  return ctx
}
