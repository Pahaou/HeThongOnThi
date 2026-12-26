import { createContext, useContext } from 'react'
import type { User } from '../lib/api'

export interface SocialLogin {
  provider: 'google' | 'facebook'
  /** ID token của Google hoặc access token của Facebook */
  credential: string
  remember: boolean
  role?: string
  password?: string
  code?: string
}

export interface AuthState {
  user: User | null
  loading: boolean
  login: (email: string, password: string, remember: boolean) => Promise<void>
  loginWithSocial: (request: SocialLogin) => Promise<void>
  /** false: tài khoản giảng viên đã tạo nhưng còn chờ admin duyệt */
  register: (email: string, password: string, fullName: string, role: string) => Promise<boolean>
  logout: () => Promise<void>
  /** Cập nhật người dùng đang đăng nhập sau khi sửa thông tin cá nhân */
  updateUser: (user: User) => void
  /** Vừa đăng nhập hoặc đăng ký xong (không tính khôi phục phiên khi tải lại trang) */
  welcome: boolean
  dismissWelcome: () => void
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth phải dùng bên trong AuthProvider')
  return ctx
}
