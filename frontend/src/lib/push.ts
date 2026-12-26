import { api } from './api'

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** Vì sao chưa bật được trên thiết bị này; null là bật được. */
export function pushProblem(): string | null {
  if (!supported()) {
    return /iPhone|iPad/.test(navigator.userAgent)
      ? 'Trên iPhone, iPad: bấm Chia sẻ, chọn "Thêm vào Màn hình chính", rồi mở QuizAce từ biểu tượng đó để bật.'
      : 'Trình duyệt này không hỗ trợ thông báo đẩy.'
  }
  return Notification.permission === 'denied' ? 'Bạn đã chặn thông báo. Hãy mở lại quyền trong cài đặt của trình duyệt.' : null
}

// Bản chạy dev không có service worker nên không dùng serviceWorker.ready (sẽ chờ mãi)
async function subscription() {
  if (!supported()) return null
  return (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) ?? null
}

export const pushEnabled = async () => !!(await subscription().catch(() => null))

export async function enablePush(publicKey: string) {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Bạn chưa cho phép thông báo')
  const registration = await navigator.serviceWorker.getRegistration()
  if (!registration) throw new Error('Thông báo đẩy chỉ dùng được ở bản web đã build (npm run build rồi npm run preview)')
  const { endpoint, keys } = (
    await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey })
  ).toJSON()
  await api('/notifications/push', { method: 'POST', body: JSON.stringify({ endpoint, keys }) })
}

/** Gọi cả khi đăng xuất, để người dùng máy sau không nhận thông báo của người trước. */
export async function disablePush() {
  const sub = await subscription()
  if (!sub) return
  await api('/notifications/push', { method: 'DELETE', body: JSON.stringify({ endpoint: sub.endpoint }) })
  await sub.unsubscribe()
}
