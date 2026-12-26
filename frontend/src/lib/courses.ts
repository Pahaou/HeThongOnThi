export type LessonType = 'VIDEO' | 'READING'

/** Cấp học; null = khóa khác (CNTT, ngoại ngữ...) */
export type CourseLevel = 'THCS' | 'THPT'

/** Các mục cấp học theo thứ tự hiển thị (trang Khóa học, menu, chân trang); null = khóa khác */
export const LEVEL_SECTIONS: { level: CourseLevel | null; title: string; color: string }[] = [
  { level: 'THPT', title: 'Trung học phổ thông', color: '#1565c0' },
  { level: 'THCS', title: 'Trung học cơ sở', color: '#2e7d32' },
  { level: null, title: 'Khóa học khác', color: '#e65c00' },
]

/** Lớp học viên khai (thông tin cá nhân), nhóm theo cấp */
export const GRADE_GROUPS = [
  { title: 'Trung học cơ sở', grades: [6, 7, 8, 9] },
  { title: 'Trung học phổ thông', grades: [10, 11, 12] },
]

/** id của mục cấp học trên trang Khóa học, dùng làm #anchor */
export const levelAnchor = (level: CourseLevel | null) => `level-${level ?? 'khac'}`

export interface InstructorRef {
  id: string
  fullName: string
}

export interface CourseSummary {
  id: string
  slug: string
  title: string
  description: string
  thumbnailUrl: string | null
  published: boolean
  level: CourseLevel | null
  /** VND, 0 là miễn phí */
  price: number
  instructor: InstructorRef
  lessonCount: number
  /** Câu hỏi đang dùng trong ngân hàng chung của khóa */
  questionCount: number
  totalDurationSec: number
}

export interface CourseList {
  total: number
  page: number
  pageSize: number
  items: CourseSummary[]
}

export interface OutlineLesson {
  id: string
  title: string
  type: LessonType
  durationSec: number
  position: number
}

export interface OutlineChapter {
  id: string
  title: string
  position: number
  lessons: OutlineLesson[]
}

export interface EnrollmentSummary {
  enrolledAt: string
  lastLessonId: string | null
  completedLessonIds: string[]
  completedChapterIds: string[]
  totalLessons: number
  progressPercent: number
  /** Lần đầu nộp bài test cuối khóa */
  completedAt: string | null
  finalTest: { unlocked: boolean; questionCount: number; bestScore: number | null }
}

export interface CourseDetail {
  id: string
  slug: string
  title: string
  description: string
  thumbnailUrl: string | null
  published: boolean
  price: number
  instructor: InstructorRef
  chapters: OutlineChapter[]
  canManage: boolean
  canView: boolean
  enrollment: EnrollmentSummary | null
}

export interface LessonProgress {
  positionSec: number
  completed: boolean
}

export interface MyCourse {
  id: string
  slug: string
  title: string
  thumbnailUrl: string | null
  instructor: InstructorRef
  enrolledAt: string
  lastLessonId: string | null
  completedAt: string | null
  completedLessons: number
  totalLessons: number
  progressPercent: number
}

export interface AttachmentInfo {
  id: string
  fileName: string
  mimeType: string
  size: number
}

export interface LessonDetail {
  id: string
  title: string
  type: LessonType
  videoUrl: string | null
  content: string
  importantNote: string
  durationSec: number
  attachments: AttachmentInfo[]
  chapter: { id: string; title: string; course: { id: string; slug: string; title: string } }
  progress: LessonProgress | null
  /** Số câu hỏi ôn tập gắn với bài này */
  reviewCount: number
  /** Chương đủ câu hỏi để mở bài kiểm tra chương */
  chapterCheckReady: boolean
}

// Dữ liệu cho trang soạn khóa học
export interface ManageLesson {
  id: string
  title: string
  type: LessonType
  videoUrl: string | null
  content: string
  importantNote: string
  durationSec: number
  position: number
  attachments: AttachmentInfo[]
}

/** Mỗi chương cần đúng chừng này câu kiểm tra (khớp CHAPTER_CHECK_COUNT ở server) */
export const CHAPTER_CHECK_COUNT = 10

/** Câu cố định của bài kiểm tra chương */
export interface FixedQuestion {
  id: string
  content: string
  options: { content: string; isCorrect: boolean }[]
}

export interface ManageChapter {
  id: string
  title: string
  position: number
  fixedQuestions: { question: FixedQuestion }[]
  lessons: ManageLesson[]
}

export type ReviewStatus = 'DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED'

interface Reviewed {
  published: boolean
  reviewStatus: ReviewStatus
  lockedAt: string | null
}

/** Đã được duyệt đăng (có thể đang bị ẩn hoặc khóa): nội dung chỉ sửa qua bản sửa. */
export const isApproved = (c: Pick<Reviewed, 'published' | 'reviewStatus'>) =>
  c.published || c.reviewStatus === 'APPROVED'

export function reviewBadge(c: Reviewed): { text: string; className: string } {
  if (c.lockedAt) return { text: 'Bị khóa', className: 'badge wrong' }
  if (c.published) return { text: 'Đã đăng', className: 'badge ok' }
  if (c.reviewStatus === 'APPROVED') return { text: 'Đang ẩn', className: 'badge' }
  if (c.reviewStatus === 'PENDING') return { text: 'Chờ duyệt', className: 'badge warn' }
  if (c.reviewStatus === 'REJECTED') return { text: 'Bị từ chối', className: 'badge wrong' }
  return { text: 'Nháp', className: 'badge' }
}

/** Bản sửa đang mở của khóa đã đăng; mỗi khóa có nhiều nhất một. */
export interface CourseRevision {
  id: string
  slug: string
  reviewStatus: ReviewStatus
  rejectReason: string
  updatedAt: string
}

export interface ManageCourse {
  id: string
  slug: string
  title: string
  description: string
  thumbnailUrl: string | null
  published: boolean
  level: CourseLevel | null
  price: number
  deleteRequestedAt: string | null
  lockedAt: string | null
  lockReason: string
  reviewStatus: ReviewStatus
  rejectReason: string
  /** Có giá trị: đây là bản sửa của khóa có id này */
  revisionOfId: string | null
  revisions: CourseRevision[]
  instructor: InstructorRef
  chapters: ManageChapter[]
}

export interface ManageCourseRow {
  id: string
  slug: string
  title: string
  published: boolean
  /** Giảng viên đã xin xóa, chờ admin duyệt */
  deleteRequestedAt: string | null
  /** Admin khóa vì vi phạm */
  lockedAt: string | null
  lockReason: string
  reviewStatus: ReviewStatus
  rejectReason: string
  revisions: CourseRevision[]
  updatedAt: string
  instructor: InstructorRef
  _count: { chapters: number }
}

export const formatPrice = (vnd: number) => `${vnd.toLocaleString('vi-VN')}đ`

export function formatDuration(totalSec: number): string {
  if (totalSec <= 0) return ''
  const h = Math.floor(totalSec / 3600)
  const m = Math.round((totalSec % 3600) / 60)
  return h > 0 ? `${h} giờ ${m} phút` : `${m} phút`
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** Lấy id video YouTube từ các dạng link phổ biến, không phải YouTube thì trả null. */
export function youtubeId(url: string): string | null {
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^www\.|^m\./, '')
    if (host === 'youtu.be') return u.pathname.slice(1) || null
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (u.pathname === '/watch') return u.searchParams.get('v')
      const m = u.pathname.match(/^\/(embed|shorts|live)\/([\w-]+)/)
      if (m) return m[2]
    }
  } catch {
    // URL không hợp lệ
  }
  return null
}

// ---------- Lộ trình học ----------

export interface PathSummary {
  id: string
  slug: string
  title: string
  description: string
  createdBy: InstructorRef
  courseCount: number
}

export interface PathCourse {
  id: string
  slug: string
  title: string
  description: string
  thumbnailUrl: string | null
  published: boolean
  instructor: InstructorRef
  totalLessons: number
  enrolled: boolean
  completedLessons: number
  progressPercent: number
  unlockRule: UnlockRule | null
  /** Khóa mềm: chỉ ẩn nút vào học trên trang lộ trình */
  locked: boolean
  /** Điểm dự đoán cao nhất của người xem ở khóa liền trước */
  prevBestScore: number | null
}

/** Mở khi điểm dự đoán trên ngân hàng câu hỏi của khóa liền trước đạt minScore */
export interface UnlockRule {
  type: 'ADAPTIVE_SCORE'
  minScore: number
}

export interface PathDetail {
  id: string
  slug: string
  title: string
  description: string
  published: boolean
  createdBy: InstructorRef
  canManage: boolean
  courses: PathCourse[]
  totalLessons: number
  completedLessons: number
  progressPercent: number | null
}

export interface ManagePathRow {
  id: string
  slug: string
  title: string
  published: boolean
  createdBy: InstructorRef
  _count: { courses: number }
}

export interface ManagePath {
  id: string
  slug: string
  title: string
  description: string
  published: boolean
  courses: {
    position: number
    unlockRule: UnlockRule | null
    course: { id: string; slug: string; title: string; published: boolean; instructor: InstructorRef }
  }[]
}
