import { ACTIVITY_EVENT } from './streak'
/** Gốc backend; rỗng = cùng origin (web, PWA và app Capacitor trỏ server.url) */
export const API_BASE: string = import.meta.env.VITE_API_URL ?? ''

export type Role = 'STUDENT' | 'INSTRUCTOR' | 'ADMIN'

export const ROLE_LABEL: Record<Role, string> = { STUDENT: 'Học viên', INSTRUCTOR: 'Giảng viên', ADMIN: 'Quản trị' }

// Chữ cái avatar: 2 chữ đầu của 2 từ cuối họ tên ("Nguyễn Văn An" → "VA")
export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()

export type UserStatus = 'PENDING' | 'ACTIVE' | 'DISABLED'

export interface User {
  id: string
  email: string
  fullName: string
  role: Role
  status: UserStatus
  /** Lớp học viên đang học (6–12); null = chưa khai */
  grade: number | null
  /** Chưa có mật khẩu, chỉ đăng nhập được bằng Google */
  googleOnly: boolean
  lastActiveAt: string | null
  createdAt: string
}

export interface AuthResponse {
  accessToken: string
  user: User
}

export class ApiError extends Error {
  readonly status: number
  /** Mã lỗi nghiệp vụ server gửi kèm (vd. SESSION_REPLACED), nếu có */
  readonly code?: string

  constructor(status: number, message: string, code?: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** Mã lỗi hệ thống để báo admin; null nếu là lỗi nhập liệu, hết quyền hay đang bảo trì (không cần báo). */
export function systemErrorCode(error: unknown): string | null {
  if (error instanceof ApiError) {
    if (error.status < 500 || error.code === 'FEATURE_MAINTENANCE') return null
    return error.code ?? `HTTP_${error.status}`
  }
  // fetch ném TypeError khi mất mạng hoặc không tới được server
  return error instanceof TypeError ? 'NETWORK' : 'CLIENT_ERROR'
}

// Access token chỉ nằm trong bộ nhớ, không lưu localStorage để tránh bị XSS đọc.
// Khi tải lại trang, refresh token trong cookie httpOnly sẽ cấp token mới.
let accessToken: string | null = null
let onSessionExpired: (() => void) | null = null

/** Token hiện tại, dùng cho kết nối WebSocket (gửi trong handshake). */
export function getAccessToken(): string | null {
  return accessToken
}

export function setAccessToken(token: string | null) {
  accessToken = token
}

export function setSessionExpiredHandler(handler: (() => void) | null) {
  onSessionExpired = handler
}

async function parseError(res: Response): Promise<ApiError> {
  let message = res.statusText
  let code: string | undefined
  try {
    const body = (await res.json()) as { message?: string | string[]; code?: string }
    if (body.message) {
      message = Array.isArray(body.message) ? body.message.join(', ') : body.message
    }
    code = body.code
  } catch {
    // body không phải JSON
  }
  return new ApiError(res.status, message, code)
}

// Gộp các lần refresh đồng thời thành một request. Backend coi việc dùng lại
// refresh token cũ là bị đánh cắp và thu hồi cả phiên.
let refreshing: Promise<AuthResponse> | null = null

async function doRefresh(): Promise<AuthResponse> {
  const res = await fetch(`${API_BASE}/api/auth/refresh`, { method: 'POST', credentials: 'include' })
  if (!res.ok) throw await parseError(res)
  const data = (await res.json()) as AuthResponse
  accessToken = data.accessToken
  return data
}

export function refreshSession(): Promise<AuthResponse> {
  // Nhiều tab (vd. trình duyệt khôi phục 2 tab) cũng xếp hàng qua Web Locks: tab sau
  // gửi cookie đã xoay vòng thay vì token cũ. Web Locks chỉ có trên HTTPS/localhost.
  refreshing ??= (navigator.locks ? navigator.locks.request('hton-refresh', doRefresh) : doRefresh())
    .finally(() => {
      refreshing = null
    })
  return refreshing
}

async function request(path: string, init: RequestInit, retry: boolean): Promise<Response> {
  const headers = new Headers(init.headers)
  // FormData tự đặt Content-Type kèm boundary, chỉ gắn JSON cho body dạng chuỗi
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`)

  const res = await fetch(`${API_BASE}/api${path}`, { ...init, headers, credentials: 'include' })

  if (res.status === 401 && retry && accessToken) {
    try {
      await refreshSession()
    } catch {
      accessToken = null
      onSessionExpired?.()
      throw await parseError(res)
    }
    return request(path, init, false)
  }
  if (!res.ok) throw await parseError(res)
  // Hoàn thành bài học, nộp bài luyện tập/thi: báo để chuỗi ngày học tải lại
  if (/\/(progress|submit|adaptive\/answer)$/.test(path)) window.dispatchEvent(new Event(ACTIVITY_EVENT))
  return res
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await request(path, init, true)
  if (res.status === 204) return undefined as T
  const data = (await res.json()) as T
  // Vừa chấm một câu: cá heo mừng hoặc động viên
  const { isCorrect } = (data ?? {}) as { isCorrect?: unknown }
  if (init.method && typeof isCorrect === 'boolean') window.dispatchEvent(new CustomEvent('hton:answer', { detail: isCorrect }))
  return data
}

/** Tải file cần đăng nhập: lấy blob rồi kích hoạt lưu file ở trình duyệt. */
export async function downloadFile(path: string, fileName: string): Promise<void> {
  const res = await request(path, {}, true)
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  a.click()
  URL.revokeObjectURL(url)
}

/** Gọi API trả chữ dần (streaming): onChunk nhận từng đoạn ngay khi server gửi. */
export async function apiStream(
  path: string,
  init: RequestInit,
  onChunk: (text: string) => void,
  onResponse?: (res: Response) => void,
): Promise<void> {
  const res = await request(path, init, true)
  onResponse?.(res)
  if (!res.body) return
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  for (;;) {
    const { value, done } = await reader.read()
    if (done) return
    onChunk(value)
  }
}

export interface StreamedQuestion {
  id: string
  content: string
  /** isCorrect chỉ có khi người xem là giảng viên */
  options: { content: string; isCorrect?: boolean }[]
}

/** Gọi API sinh câu hỏi (SSE): onQuestion nhận từng câu ngay khi có; trả về kết quả của sự kiện `done`. */
export async function apiQuestionStream<T>(
  path: string,
  init: RequestInit,
  onQuestion: (question: StreamedQuestion) => void,
): Promise<T> {
  let buffer = ''
  let result: T | undefined
  await apiStream(path, init, (text) => {
    const blocks = (buffer + text).split('\n\n')
    buffer = blocks.pop()!
    for (const block of blocks) {
      const [, event, data] = block.match(/^event: (.+)\ndata: (.+)$/)!
      if (event === 'question') onQuestion(JSON.parse(data) as StreamedQuestion)
      else if (event === 'done') result = JSON.parse(data) as T
      else if (event === 'error') throw new Error((JSON.parse(data) as { message: string }).message)
    }
  })
  if (!result) throw new Error('Mất kết nối khi AI đang soạn câu hỏi')
  return result
}
