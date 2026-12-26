import { useEffect, useState } from 'react'
import { api } from '../../lib/api'

const STATE_KEY = 'facebook-login'

/** Kết quả Facebook gắn vào địa chỉ khi quay về /login; đọc xong xóa ngay để token không nằm lại trên thanh địa chỉ. */
export function takeFacebookResult(): { credential: string; remember: boolean } | { error: string } | null {
  const saved = sessionStorage.getItem(STATE_KEY)
  if (!saved) return null
  const token = new URLSearchParams(location.hash.slice(1))
  const query = new URLSearchParams(location.search)
  const state = token.get('state') ?? query.get('state')
  // Bấm nút Back khi đang ở Facebook: không có kết quả gì để đọc
  if (!state) return null
  sessionStorage.removeItem(STATE_KEY)
  history.replaceState(history.state, '', location.pathname)
  const { state: expected, remember } = JSON.parse(saved) as { state: string; remember: boolean }
  const credential = token.get('access_token')
  // state sai: đường dẫn không do phiên này mở, có thể là người khác gài tài khoản của họ
  if (state !== expected) return { error: 'Phiên đăng nhập Facebook không hợp lệ. Hãy thử lại.' }
  return credential ? { credential, remember } : { error: 'Bạn chưa hoàn tất đăng nhập Facebook.' }
}

/** Chuyển sang trang Facebook để người dùng tự đăng nhập, xong Facebook đưa về /login. */
export function FacebookButton({ remember, onError }: { remember: () => boolean; onError: (message: string) => void }) {
  const [appId, setAppId] = useState<string | null>(null)
  useEffect(() => {
    api<{ clientId: string | null }>('/auth/facebook')
      .then((r) => setAppId(r.clientId))
      .catch(() => setAppId(null))
  }, [])

  // Bản chạy thử vẫn hiện nút để xem giao diện; bản thật chưa cấu hình thì ẩn như nút Google
  if (!appId && !import.meta.env.DEV) return null

  function open() {
    if (!appId) return onError('Chưa cấu hình Facebook. Hãy điền FACEBOOK_APP_ID và FACEBOOK_APP_SECRET trong backend/.env.')
    const state = crypto.randomUUID()
    sessionStorage.setItem(STATE_KEY, JSON.stringify({ state, remember: remember() }))
    location.assign(
      `https://www.facebook.com/v27.0/dialog/oauth?${new URLSearchParams({
        client_id: appId,
        redirect_uri: `${location.origin}/login`,
        response_type: 'token',
        scope: 'public_profile,email',
        state,
      })}`,
    )
  }

  return (
    <button type="button" className="facebook-button" onClick={open}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path
          fill="#fff"
          d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12Z"
        />
      </svg>
      Đăng nhập bằng Facebook
    </button>
  )
}
