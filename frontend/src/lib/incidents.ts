import { useCallback, useEffect, useState } from 'react'
import { api } from './api'

export type IncidentFeature = 'COURSE_CREATE' | 'COURSE_EDIT' | 'DRAFT_SAVE' | 'ATTACHMENT_UPLOAD'
export type IncidentStatus = 'NEW' | 'IN_PROGRESS' | 'RESOLVED'

export const FEATURE_LABEL: Record<IncidentFeature, string> = {
  COURSE_CREATE: 'Tạo khóa học',
  COURSE_EDIT: 'Soạn khóa học',
  DRAFT_SAVE: 'Lưu nháp',
  ATTACHMENT_UPLOAD: 'Tài liệu đính kèm',
}

export interface Incident {
  id: string
  feature: IncidentFeature
  errorCode: string
  status: IncidentStatus
  createdAt: string
  resolvedAt: string | null
  /** Số giảng viên bị ảnh hưởng, mỗi người tính một lần */
  affected: number
  reports: {
    id: string
    message: string
    hasImage: boolean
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

export interface AppNotification {
  id: string
  title: string
  body: string
  link: string | null
  readAt: string | null
  createdAt: string
}

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' })

const POLL_MS = 60_000

/** Gọi lại API mỗi phút và khi quay lại tab. Lỗi thì giữ dữ liệu đang có. */
export function usePolled<T>(path: string | null) {
  const [state, setState] = useState<{ path: string; data: T } | null>(null)
  const refresh = useCallback(async () => {
    if (!path) return
    const data = await api<T>(path)
    setState({ path, data })
  }, [path])
  useEffect(() => {
    const quiet = () => void refresh().catch(() => {})
    quiet()
    const timer = setInterval(quiet, POLL_MS)
    window.addEventListener('focus', quiet)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', quiet)
    }
  }, [refresh])
  return { data: state && state.path === path ? state.data : null, refresh }
}

/** Trạng thái bảo trì chức năng tạo khóa học. */
export function useMaintenance(enabled = true) {
  const { data, refresh } = usePolled<{ maintenance: Maintenance | null }>(
    enabled ? '/maintenance/course-create' : null,
  )
  return { maintenance: data?.maintenance ?? null, refresh }
}
