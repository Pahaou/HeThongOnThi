export type QuestionType = 'SINGLE' | 'MULTIPLE' | 'TRUE_FALSE'
export type Difficulty = 'EASY' | 'MEDIUM' | 'HARD'
export type QuestionStatus = 'DRAFT' | 'ACTIVE' | 'ARCHIVED'
export type QuestionSource = 'MANUAL' | 'IMPORT' | 'AI'

export const TYPE_LABEL: Record<QuestionType, string> = {
  SINGLE: 'Một đáp án',
  MULTIPLE: 'Nhiều đáp án',
  TRUE_FALSE: 'Đúng/Sai',
}

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  EASY: 'Dễ',
  MEDIUM: 'Trung bình',
  HARD: 'Khó',
}

export const SOURCE_LABEL: Record<QuestionSource, string> = {
  MANUAL: 'Nhập tay',
  IMPORT: 'Excel',
  AI: 'AI',
}

export const MAX_OPTIONS = 8

export interface Topic {
  id: string
  name: string
  questionCount: number
}

export interface QuestionOption {
  id?: string
  content: string
  isCorrect: boolean
}

export type ReviewFlag = 'WRONG_KEY' | 'MULTIPLE_CORRECT' | 'AMBIGUOUS' | 'DOUBLE_NEGATIVE' | 'DUPLICATE'

export const REVIEW_FLAG_LABEL: Record<ReviewFlag, string> = {
  WRONG_KEY: 'Nghi sai đáp án',
  MULTIPLE_CORRECT: 'Nhiều đáp án cùng đúng',
  AMBIGUOUS: 'Câu mơ hồ',
  DOUBLE_NEGATIVE: 'Phủ định kép',
  DUPLICATE: 'Trùng ý',
}

export interface Question {
  id: string
  type: QuestionType
  difficulty: Difficulty
  status: QuestionStatus
  source: QuestionSource
  content: string
  explanation: string
  /** Đoạn tài liệu làm căn cứ (câu AI sinh) */
  sourceExcerpt: string | null
  /** Giải thích AI đề xuất cho câu còn thiếu, chờ giảng viên dùng hoặc bỏ */
  suggestedExplanation: string | null
  /** Học viên đề xuất câu này từ bộ câu cá nhân */
  proposedBy: { fullName: string } | null
  /** Cờ cảnh báo AI rà soát (chỉ là cảnh báo) */
  aiReview: { flags: ReviewFlag[]; note: string; model: string } | null
  topic: { id: string; name: string }
  lesson: { id: string; title: string } | null
  options: Required<QuestionOption>[]
}

export interface QuestionList {
  total: number
  page: number
  pageSize: number
  items: Question[]
}

export interface QuestionInput {
  topicId: string
  lessonId: string | null
  type: QuestionType
  difficulty: Difficulty
  content: string
  explanation: string
  options: QuestionOption[]
}

export interface ImportResult {
  created: number
  createdTopics: string[]
  errors: { row: number; message: string }[]
}

export const LETTERS = 'ABCDEFGH'
