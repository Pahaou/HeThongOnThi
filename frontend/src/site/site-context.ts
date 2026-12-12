import { createContext, useContext } from 'react'

export interface Banner {
  image: string
  imageUrl: string
  link: string | null
}

/** Cấu hình giao diện do admin chỉnh (logo, khẩu hiệu, banner trang chủ) */
export interface SiteSettings {
  logo: string | null
  logoUrl: string | null
  slogan: string
  banners: Banner[]
}

export const EMPTY_SITE: SiteSettings = { logo: null, logoUrl: null, slogan: '', banners: [] }

export const SiteContext = createContext<{
  site: SiteSettings
  setSite: (s: SiteSettings) => void
} | null>(null)

export function useSite() {
  const ctx = useContext(SiteContext)
  if (!ctx) throw new Error('useSite phải dùng bên trong SiteProvider')
  return ctx
}
