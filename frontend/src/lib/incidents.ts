import { useCallback, useEffect, useState } from 'react'
import { api } from './api'

export type IncidentFeature =
  | 'COURSE_CREATE'
  | 'COURSE_EDIT'
  | 'DRAFT_SAVE'
  | 'ATTACHMENT_UPLOAD'
  | 'LESSON'
  | 'PRACTICE'
  | 'EXAM'
  | 'PAYMENT'
export type IncidentStatus = 'NEW' | 'IN_PROGRESS' | 'RESOLVED'

export const FEATURE_LABEL: Record<IncidentFeature, string> = {
  COURSE_CREATE: 'Tạo khóa học',
  COURSE_EDIT: 'Soạn khóa học',
  DRAFT_SAVE: 'Lưu nháp',
  ATTACHMENT_UPLOAD: 'Tài liệu đính kèm',
  LESSON: 'Học bài',
  PRACTICE: 'Luyện tập và kiểm tra',
  EXAM: 'Thi',
  PAYMENT: 'Ghi danh và thanh toán',
}

export interface Incident {
  id: string
  feature: IncidentFeature
  errorCode: string
  status: IncidentStatus
  createdAt: string
  resolvedAt: string | null
  /** Số người bị ảnh hưởng, mỗi người tính một lần */
  affected: number
  reports: {
    id: string
    /** Cuộc trò chuyện riêng với người báo, có mô tả và ảnh */
    conversationId?: string
    reportCount: number
    updatedAt: string
    user: { id: string; fullName: string; email: string }
  }[]
}

export interface Maintenance {
  reason: string
  startedAt: string
  expectedEndAt: string
}

export type NotificationType =
  | 'COURSE'
  | 'INCIDENT'
  | 'MESSAGE'
  | 'STREAK'
  | 'EXAM_RESULT'
  | 'PROGRESS'
  | 'CORAL'
  | 'COURSE_UPDATE'

export interface AppNotification {
  id: string
  type: NotificationType
  title: string
  body: string
  link: string | null
  readAt: string | null
  createdAt: string
}

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })

const POLL_MS = 60_000

/** Phát khi đọc hoặc gửi tin trong hộp thư, để số chưa đọc ở menu tải lại ngay */
export const INBOX_CHANGED = 'hton:inbox'

/** Gọi lại API mỗi phút (hoặc mỗi `every` ms) và khi quay lại tab. Lỗi thì giữ dữ liệu đang có và trả thêm error. */
export function usePolled<T>(path: string | null, every = POLL_MS) {
  const [state, setState] = useState<{ path: string; data: T } | null>(null)
  const [error, setError] = useState<Error | null>(null)
  const refresh = useCallback(async () => {
    if (!path) return
    const data = await api<T>(path)
    setState({ path, data })
    setError(null)
  }, [path])
  useEffect(() => {
    const quiet = () => void refresh().catch(setError)
    quiet()
    const timer = setInterval(quiet, every)
    window.addEventListener('focus', quiet)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', quiet)
    }
  }, [refresh, every])
  return { data: state && state.path === path ? state.data : null, error, refresh }
}

/** Trạng thái bảo trì chức năng tạo khóa học. */
export function useMaintenance(enabled = true) {
  const { data, refresh } = usePolled<{ maintenance: Maintenance | null }>(
    enabled ? '/maintenance/course-create' : null,
  )
  return { maintenance: data?.maintenance ?? null, refresh }
}

/** Tải lại khi có tin vừa đọc hoặc vừa gửi. */
export function useInboxChanged(refresh: () => Promise<void>) {
  useEffect(() => {
    const onChange = () => void refresh().catch(() => {})
    window.addEventListener(INBOX_CHANGED, onChange)
    return () => window.removeEventListener(INBOX_CHANGED, onChange)
  }, [refresh])
}

/** Số tin chưa đọc trong hộp thư của người đang đăng nhập. */
export function useInboxUnread(enabled: boolean) {
  const { data, refresh } = usePolled<{ unread: number }>(enabled ? '/inbox/unread' : null)
  useInboxChanged(refresh)
  return data?.unread ?? 0
}
