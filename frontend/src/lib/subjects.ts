import {
  Atom,
  BookOpen,
  Code2,
  Dna,
  FlaskConical,
  Globe2,
  Landmark,
  Languages,
  Network,
  Scale,
  type LucideIcon,
} from 'lucide-react'

export interface Subject {
  /** Biến CSS màu môn (định nghĩa trong index.css, chữ trắng trên màu đạt AA) */
  color: string
  icon: LucideIcon
}

const BY_SLUG: Record<string, Subject> = {
  'lich-su-thpt': { color: 'var(--subject-history)', icon: Landmark },
  'dia-ly-thpt': { color: 'var(--subject-geography)', icon: Globe2 },
  'giao-duc-cong-dan-thpt': { color: 'var(--subject-civics)', icon: Scale },
  'tieng-anh-thpt': { color: 'var(--subject-english)', icon: Languages },
  'sinh-hoc-thpt': { color: 'var(--subject-biology)', icon: Dna },
  'vat-ly-thpt': { color: 'var(--subject-physics)', icon: Atom },
  'hoa-hoc-thpt': { color: 'var(--subject-chemistry)', icon: FlaskConical },
  'nhap-mon-khoa-hoc-may-tinh': { color: 'var(--subject-cs)', icon: Code2 },
  'he-thong-may-tinh-mang-bao-mat': { color: 'var(--subject-network)', icon: Network },
}

const FALLBACK = [
  'var(--subject-civics)',
  'var(--subject-cs)',
  'var(--subject-chemistry)',
  'var(--subject-history)',
  'var(--subject-english)',
]

/** Màu và biểu tượng của khóa: theo môn nếu biết, không thì chọn ổn định theo slug. */
export function subjectOf(slug: string): Subject {
  const known = BY_SLUG[slug]
  if (known) return known
  let h = 0
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return { color: FALLBACK[h % FALLBACK.length], icon: BookOpen }
}

/** Ô nào trong lưới 5×4 của ảnh bìa được tô: cố định theo slug để mỗi khóa có "phiếu" riêng. */
export function filledBubbles(slug: string): boolean[] {
  let h = 2166136261
  for (const ch of slug) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0
  // Mỗi hàng tô đúng một ô, như một câu trắc nghiệm đã chọn
  return Array.from({ length: 20 }, (_, i) => (h >>> ((Math.floor(i / 4) * 2) % 30)) % 4 === i % 4)
}

/** Màu biển cho lộ trình, chọn ổn định theo slug */
const PATH_COLORS = ['#0ea5e9', '#14b8a6', '#8b5cf6', '#ff7f50', '#3b82f6']
export function pathColor(slug: string): string {
  let h = 0
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return PATH_COLORS[h % PATH_COLORS.length]
}