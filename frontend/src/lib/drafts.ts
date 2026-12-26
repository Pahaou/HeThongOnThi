import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from './api'
import {
  clearLocal,
  DraftSaver,
  listLocal,
  type DraftContent,
  type DraftMeta,
  type DraftRow,
  type DraftStatus,
  type DraftTransport,
} from './draft-saver'
import { newUuid } from './uuid'

const url = (id: string) => `/manage/course-drafts/${id}`
/** Một id cho cả lần mở trang: server luôn nhận bản ghi tiếp theo từ chính tab này */
const editorId = newUuid()

const transport: DraftTransport = {
  put: (meta, version, content) =>
    api(url(meta.id), {
      method: 'PUT',
      body: JSON.stringify({
        version,
        editorId,
        courseId: meta.courseId ?? undefined,
        lessonKey: meta.lessonKey ?? undefined,
        content,
      }),
    }),
  get: (id) => api(url(id)),
  remove: (id) => api(url(id), { method: 'DELETE' }),
}

/** Bản trên trình duyệt chỉ còn khi chưa lên được server, nên luôn mới hơn bản server cùng id. */
export async function listDrafts(userId: string): Promise<{ drafts: DraftRow[]; error: unknown }> {
  let server: DraftRow[] = []
  let error: unknown = null
  try {
    server = await api<DraftRow[]>('/manage/course-drafts')
  } catch (e) {
    error = e
  }
  const local = listLocal(userId)
  const drafts = [...local, ...server.filter((s) => !local.some((l) => l.id === s.id))]
  return { drafts: drafts.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), error }
}

export async function removeDraft(userId: string, id: string) {
  await api<void>(url(id), { method: 'DELETE' })
  clearLocal(userId, id)
}

/** Tự lưu nháp cho một form soạn. meta và version chỉ đọc lúc mở form. */
export function useDraftSaver(userId: string, meta: DraftMeta, version: number) {
  const [state, setState] = useState<{ status: DraftStatus; error: unknown }>({ status: 'idle', error: null })
  const init = useRef({ userId, meta, version })
  const ref = useRef<DraftSaver | null>(null)

  useEffect(() => {
    const { userId, meta, version } = init.current
    const saver = new DraftSaver(userId, meta, version, (status, error) => setState({ status, error }), transport)
    ref.current = saver
    const flush = () => void saver.flush()
    window.addEventListener('online', flush)
    return () => {
      window.removeEventListener('online', flush)
      saver.leave()
    }
  }, [])

  const change = useCallback((content: DraftContent) => ref.current?.change(content), [])
  return { ...state, change, saver: ref }
}
