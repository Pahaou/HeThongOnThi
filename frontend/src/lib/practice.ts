import type { Difficulty, QuestionType } from './questions'

export type PracticeMode = 'TOPIC' | 'MOCK' | 'WEAKNESS' | 'PERSONAL' | 'ADAPTIVE' | 'CHAPTER_CHECK' | 'FINAL_TEST'

export const MODE_LABEL: Record<PracticeMode, string> = {
  TOPIC: 'Ôn tập',
  WEAKNESS: 'Ôn tập',
  PERSONAL: 'Ôn tập',
  MOCK: 'Thi thử',
  ADAPTIVE: 'Kiểm tra năng lực',
  CHAPTER_CHECK: 'Kiểm tra chương',
  FINAL_TEST: 'Test cuối khóa',
}

export interface PracticeOptions {
  topics: { id: string; name: string; counts: Record<Difficulty, number> }[]
  blueprints: { id: string; title: string; durationSec: number; totalQuestions: number }[]
}

export interface AttemptQuestion {
  questionId: string
  position: number
  type: QuestionType
  difficulty: Difficulty
  topic: { id: string; name: string }
  /** Câu cá nhân do AI tạo, chưa ai kiểm duyệt */
  personal?: boolean
  content: string
  options: { id: string; content: string }[]
  selectedOptionIds: string[]
  answered: boolean
  // Chỉ có khi câu đã được chấm
  isCorrect?: boolean
  /** Không có khi kiểm tra chương chưa đúng hết: chỉ biết câu nào sai */
  correctOptionIds?: string[]
}

export interface Attempt {
  id: string
  mode: PracticeMode
  title: string
  course: { id: string; slug: string; title: string }
  /** Chỉ có với kiểm tra chương; null nếu chương đã bị xóa */
  chapter: { id: string; title: string } | null
  startedAt: string
  deadlineAt: string | null
  submittedAt: string | null
  serverNow: string
  totalCount: number
  correctCount: number | null
  score: number | null
  questions: AttemptQuestion[]
}

export interface TopicAnswerResult {
  isCorrect: boolean
  correctOptionIds: string[]
}

export interface AttemptSummary {
  id: string
  mode: PracticeMode
  title: string
  startedAt: string
  submittedAt: string | null
  totalCount: number
  correctCount: number
  score: number | null
}

export interface BlueprintRule {
  topicId: string
  difficulty: Difficulty
  count: number
}

export interface ManageBlueprint {
  id: string
  title: string
  durationSec: number
  published: boolean
  totalQuestions: number
  ready: boolean
  rules: { topic: { id: string; name: string }; difficulty: Difficulty; count: number; available: number }[]
}

/** "mm:ss" hoặc "h:mm:ss" */
export function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })
}

// ---------- Thống kê và sổ tay câu sai ----------

export type MasteryLevel = 'NOT_ENOUGH' | 'WEAK' | 'FAIR' | 'STRONG'

export const LEVEL_LABEL: Record<MasteryLevel, { icon: string; text: string }> = {
  STRONG: { icon: '▲', text: 'Mạnh' },
  FAIR: { icon: '●', text: 'Khá' },
  WEAK: { icon: '▼', text: 'Yếu' },
  NOT_ENOUGH: { icon: '…', text: 'Chưa đủ dữ liệu' },
}

export interface StatBucket {
  answered: number
  correct: number
  accuracy: number | null
  level: MasteryLevel
}

export interface CourseStats {
  total: StatBucket
  byTopic: (StatBucket & { id: string; name: string })[]
  byDifficulty: (StatBucket & { difficulty: Difficulty })[]
  mockScores: { id: string; title: string; submittedAt: string; score: number }[]
}

export interface WrongItem {
  question: {
    id: string
    type: QuestionType
    difficulty: Difficulty
    content: string
    topic: { id: string; name: string }
    options: { id: string; content: string; isCorrect: boolean }[]
  }
  wrongCount: number
  answered: number
  lastWrongAt: string
  resolved: boolean
}

export interface WrongList {
  unresolvedCount: number
  resolvedCount: number
  items: WrongItem[]
}

/** Kết quả kiểm tra năng lực (điểm dự đoán trên ngân hàng câu hỏi của khóa, thang 10) */
export interface AdaptiveResult {
  attemptId: string
  predicted: number
  low: number
  high: number
  weakTopics: { topicId: string; name: string; pointsLost: number }[]
}

export interface AdaptiveLatest {
  latest: (AdaptiveResult & { submittedAt: string }) | null
  bestScore: number | null
  inProgressId: string | null
  nextAllowedAt: string | null
}

/** Điểm kiểu Việt Nam: 7,4 */
export const formatScore = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 1 })
