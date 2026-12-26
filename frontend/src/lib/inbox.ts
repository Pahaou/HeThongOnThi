import type { Role } from './api'

export type ConversationKind = 'PUBLISH_REVIEW' | 'DELETE_REVIEW' | 'BUG' | 'OTHER'
export type ConversationStatus = 'OPEN' | 'CLOSED'

export const KIND_LABEL: Record<ConversationKind, string> = {
  PUBLISH_REVIEW: 'Duyệt đăng',
  DELETE_REVIEW: 'Duyệt xóa',
  BUG: 'Báo lỗi',
  OTHER: 'Khác',
}

export const STATUS_LABEL: Record<ConversationStatus, string> = { OPEN: 'Đang mở', CLOSED: 'Đã xong' }

interface Person {
  fullName: string
  email: string
  role: Role
}

export interface ConversationRow {
  id: string
  kind: ConversationKind
  status: ConversationStatus
  subject: string
  lastMessageAt: string
  unread: number
  user: Person
  lastMessage?: { body: string; fromAdmin: boolean }
}

export interface ConversationList {
  total: number
  pageSize: number
  items: ConversationRow[]
}

export interface Conversation {
  id: string
  kind: ConversationKind
  status: ConversationStatus
  subject: string
  user: Person
  course: {
    id: string
    slug: string
    title: string
    deleteRequestedAt: string | null
    /** Bản đang chờ duyệt: chính khóa này hoặc bản sửa */
    pending: { id: string; slug: string; updatedAt: string } | null
  } | null
  messages: { id: string; fromAdmin: boolean; body: string; hasImage: boolean; createdAt: string }[]
}
