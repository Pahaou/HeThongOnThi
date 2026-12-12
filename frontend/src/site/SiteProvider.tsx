import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { api } from '../lib/api'
import { EMPTY_SITE, SiteContext, type SiteSettings } from './site-context'

export function SiteProvider({ children }: { children: ReactNode }) {
  const [site, setSite] = useState<SiteSettings>(EMPTY_SITE)
  useEffect(() => {
    // Lỗi mạng thì cứ dùng logo mặc định, không chặn trang
    api<SiteSettings>('/site').then(setSite, () => undefined)
  }, [])
  const value = useMemo(() => ({ site, setSite }), [site])
  return <SiteContext.Provider value={value}>{children}</SiteContext.Provider>
}
