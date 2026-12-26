import { useEffect, useRef, useState } from 'react'
import { api } from '../../lib/api'

interface GoogleId {
  initialize(options: { client_id: string; callback: (r: { credential: string }) => void }): void
  renderButton(el: HTMLElement, options: Record<string, unknown>): void
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } }
  }
}

let script: Promise<void> | null = null
function loadScript(): Promise<void> {
  script ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => {
      script = null
      reject(new Error('Không tải được nút đăng nhập Google'))
    }
    document.head.appendChild(s)
  })
  return script
}

/**
 * Nút do Google vẽ (Google Identity Services không cho nút tự vẽ gọi luồng này).
 * Server chưa đặt GOOGLE_CLIENT_ID thì không hiện gì, kể cả dòng "hoặc".
 */
export function GoogleButton({ onCredential }: { onCredential: (credential: string) => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [clientId, setClientId] = useState<string | null>(null)
  // Callback của Google giữ hàm đầu tiên; ref để luôn gọi bản mới nhất
  const handler = useRef(onCredential)
  useEffect(() => {
    handler.current = onCredential
  })

  useEffect(() => {
    api<{ clientId: string | null }>('/auth/google')
      .then((r) => setClientId(r.clientId))
      .catch(() => setClientId(null))
  }, [])

  useEffect(() => {
    if (!clientId) return
    let cancelled = false
    loadScript()
      .then(() => {
        const el = box.current
        if (cancelled || !el || !window.google) return
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (r) => handler.current(r.credential),
        })
        window.google.accounts.id.renderButton(el, {
          theme: 'outline',
          size: 'large',
          text: 'signin_with',
          shape: 'pill',
          locale: 'vi',
          width: Math.min(400, el.offsetWidth),
        })
      })
      .catch(() => setClientId(null))
    return () => {
      cancelled = true
    }
  }, [clientId])

  if (!clientId) return null
  return (
    <>
      <div className="login-divider">
        <span>hoặc</span>
      </div>
      <div ref={box} className="login-google" />
    </>
  )
}
