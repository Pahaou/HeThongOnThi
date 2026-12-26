import type { CourseLevel, LessonType } from './courses.ts'

export interface LessonInput {
  type: LessonType
  title: string
  videoUrl: string
  content: string
  importantNote: string
  durationSec: number
}

export interface DraftChapter {
  title: string
  lessons: LessonInput[]
}

export interface CourseDraftContent {
  title: string
  description: string
  level: CourseLevel | null
  chapters: DraftChapter[]
}

export type DraftContent = CourseDraftContent | { lesson: LessonInput }

export interface DraftMeta {
  id: string
  /** Có khi đang sửa bài của khóa đã tạo */
  courseId?: string | null
  lessonKey?: string | null
}

export interface DraftRow extends DraftMeta {
  content: DraftContent
  version: number
  updatedAt: string
  /** Chỉ nằm trên trình duyệt này, server chưa có */
  localOnly?: boolean
}

export type DraftStatus =
  | 'idle'
  | 'saving'
  | 'saved'
  /** Server không lưu được, bản mới nhất đang giữ trên trình duyệt */
  | 'local'
  /** Cả server lẫn trình duyệt đều không lưu được */
  | 'lost'
  /** Bản trên server đã đổi ở tab hoặc máy khác */
  | 'conflict'

export const emptyLesson = (): LessonInput => ({
  type: 'READING',
  title: '',
  videoUrl: '',
  content: '',
  importantNote: '',
  durationSec: 0,
})

export const isCourseContent = (c: DraftContent): c is CourseDraftContent => !('lesson' in c)

const isHttpUrl = (s: string) => /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(s)

export function lessonErrors(l: LessonInput): { title?: string; videoUrl?: string } {
  return {
    ...(!l.title.trim() && { title: 'Nhập tiêu đề mục' }),
    ...(l.type === 'VIDEO' && !isHttpUrl(l.videoUrl.trim()) && {
      videoUrl: 'Nhập link video bắt đầu bằng http:// hoặc https://',
    }),
  }
}

// ---------- Bản giữ tạm trên trình duyệt ----------

const PREFIX = 'hton-draft:'
const localKey = (userId: string, id: string) => `${PREFIX}${userId}:${id}`

export function readLocal(userId: string, id: string): DraftRow | null {
  try {
    const raw = localStorage.getItem(localKey(userId, id))
    return raw ? { ...(JSON.parse(raw) as DraftRow), localOnly: true } : null
  } catch {
    return null
  }
}

function writeLocal(userId: string, row: DraftRow): boolean {
  try {
    localStorage.setItem(localKey(userId, row.id), JSON.stringify(row))
    return true
  } catch {
    return false
  }
}

export function clearLocal(userId: string, id: string) {
  try {
    localStorage.removeItem(localKey(userId, id))
  } catch {
    // trình duyệt chặn localStorage thì cũng không có gì để xóa
  }
}

export function listLocal(userId: string): DraftRow[] {
  try {
    const start = localKey(userId, '')
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(start))
      .flatMap((k) => readLocal(userId, k.slice(start.length)) ?? [])
  } catch {
    return []
  }
}

// ---------- Tự lưu ----------

/** Gọi server, tách ra để thử được mà không cần mạng */
export interface DraftTransport {
  put: (meta: DraftMeta, version: number, content: DraftContent) => Promise<{ version: number }>
  get: (id: string) => Promise<{ version: number }>
  remove: (id: string) => Promise<unknown>
}

const DELAY_MS = 1200
const RETRY_MS = 15_000

export class DraftSaver {
  status: DraftStatus = 'idle'
  error: unknown = null
  private content: DraftContent | null = null
  private timer: ReturnType<typeof setTimeout> | undefined
  private running: Promise<boolean> | null = null
  private closed = false
  private readonly userId: string
  private readonly meta: DraftMeta
  private version: number
  private readonly onStatus: (status: DraftStatus, error: unknown) => void
  private readonly server: DraftTransport

  constructor(
    userId: string,
    meta: DraftMeta,
    version: number,
    onStatus: (status: DraftStatus, error: unknown) => void,
    server: DraftTransport,
  ) {
    this.userId = userId
    this.meta = meta
    this.version = version
    this.onStatus = onStatus
    this.server = server
  }

  /** Ghi ngay vào trình duyệt, rồi gửi server sau khi ngừng gõ một chút. */
  change(content: DraftContent) {
    if (this.closed) return
    this.content = content
    const kept = this.keepLocal()
    if (this.status === 'conflict') return
    if (this.status === 'local' || this.status === 'lost') this.set(kept ? 'local' : 'lost', this.error)
    this.schedule(DELAY_MS)
  }

  /** Đẩy bản mới nhất lên server ngay; true khi server đã có đủ. */
  flush(): Promise<boolean> {
    clearTimeout(this.timer)
    this.running ??= this.push().finally(() => {
      this.running = null
    })
    return this.running
  }

  /** Khi xung đột: giữ bản đang mở, ghi đè bản trên server. */
  async overwrite() {
    try {
      const { version } = await this.server.get(this.meta.id)
      this.version = version
    } catch (e) {
      // Bản trên server đã bị xóa: tạo lại từ bản đang mở
      if (!((e as { status?: number }).status === 404)) return this.set('conflict', e)
      this.version = 0
    }
    this.set('saving', null)
    await this.flush()
  }

  /** Bỏ nháp hoặc nội dung đã lưu chính thức: ngừng tự lưu và xóa cả hai nơi. */
  async discard() {
    this.closed = true
    clearTimeout(this.timer)
    await this.running
    clearLocal(this.userId, this.meta.id)
    await this.server.remove(this.meta.id).catch(() => {})
  }

  /** Khóa đã tạo xong từ nháp: server tự xóa nháp, chỉ dọn trình duyệt. */
  finish() {
    this.closed = true
    clearTimeout(this.timer)
    clearLocal(this.userId, this.meta.id)
  }

  /** Rời trang: gửi nốt phần chưa lưu, không hẹn giờ thử lại nữa. */
  leave() {
    if (!this.closed && this.content && this.status !== 'conflict') void this.flush()
    this.closed = true
    clearTimeout(this.timer)
  }

  private async push(): Promise<boolean> {
    while (this.content) {
      const sent = this.content
      // Đang báo lỗi thì giữ nguyên tới khi lưu được, kẻo khung báo lỗi đang gõ dở bị đóng mỗi lần thử lại
      if (this.status !== 'local' && this.status !== 'lost') this.set('saving', null)
      try {
        const res = await this.server.put(this.meta, this.version, sent)
        this.version = res.version
      } catch (e) {
        if ((e as { code?: string }).code === 'DRAFT_CONFLICT') {
          this.set('conflict', e)
          return false
        }
        this.set(this.keepLocal() ? 'local' : 'lost', e)
        this.schedule(RETRY_MS)
        return false
      }
      // Gõ thêm trong lúc gửi thì gửi tiếp vòng nữa
      if (this.content === sent) this.content = null
      else this.keepLocal()
    }
    clearLocal(this.userId, this.meta.id)
    this.set('saved', null)
    return true
  }

  private keepLocal(): boolean {
    return (
      !!this.content &&
      writeLocal(this.userId, {
        ...this.meta,
        content: this.content,
        version: this.version,
        updatedAt: new Date().toISOString(),
      })
    )
  }

  private schedule(ms: number) {
    clearTimeout(this.timer)
    if (!this.closed) this.timer = setTimeout(() => void this.flush(), ms)
  }

  private set(status: DraftStatus, error: unknown) {
    this.status = status
    this.error = error
    this.onStatus(status, error)
  }
}
