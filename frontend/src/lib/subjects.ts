import {
  Atom,
  BookOpen,
  Calculator,
  Code2,
  Dna,
  FlaskConical,
  Globe2,
  Landmark,
  Languages,
  Network,
  PenLine,
  Scale,
  type LucideIcon,
} from 'lucide-react'

export interface Subject {
  /** Biến CSS màu môn (định nghĩa trong index.css, chữ trắng trên màu đạt AA) */
  color: string
  icon: LucideIcon
  /** Tên môn hiện trên ảnh bìa */
  label: string
}

const BY_SLUG: Record<string, Subject> = {
  'lich-su-thpt': { color: 'var(--subject-history)', icon: Landmark, label: 'Lịch sử' },
  'dia-ly-thpt': { color: 'var(--subject-geography)', icon: Globe2, label: 'Địa lý' },
  'giao-duc-cong-dan-thpt': { color: 'var(--subject-civics)', icon: Scale, label: 'Giáo dục công dân' },
  'tieng-anh-thpt': { color: 'var(--subject-english)', icon: Languages, label: 'Tiếng Anh' },
  'sinh-hoc-thpt': { color: 'var(--subject-biology)', icon: Dna, label: 'Sinh học' },
  'vat-ly-thpt': { color: 'var(--subject-physics)', icon: Atom, label: 'Vật lý' },
  'hoa-hoc-thpt': { color: 'var(--subject-chemistry)', icon: FlaskConical, label: 'Hóa học' },
  'nhap-mon-khoa-hoc-may-tinh': { color: 'var(--subject-cs)', icon: Code2, label: 'Khoa học máy tính' },
  'toan-thcs': { color: 'var(--subject-math)', icon: Calculator, label: 'Toán' },
  'ngu-van-thcs': { color: 'var(--subject-literature)', icon: PenLine, label: 'Ngữ văn' },
  'tieng-anh-thcs': { color: 'var(--subject-english)', icon: Languages, label: 'Tiếng Anh' },
  'tieng-trung': { color: 'var(--subject-history)', icon: Languages, label: 'Tiếng Trung' },
  'nhap-mon-lap-trinh-web': { color: 'var(--subject-cs)', icon: Code2, label: 'Lập trình Web' },
  'javascript-co-ban': { color: 'var(--subject-chemistry)', icon: Code2, label: 'JavaScript' },
  'he-thong-may-tinh-mang-bao-mat': { color: 'var(--subject-network)', icon: Network, label: 'Mạng & bảo mật' },
}

const FALLBACK = [
  'var(--subject-civics)',
  'var(--subject-cs)',
  'var(--subject-chemistry)',
  'var(--subject-history)',
  'var(--subject-english)',
]

/** Tên môn ngắn ("Hóa học") nếu biết môn của khóa, không thì tên khóa đầy đủ */
export const subjectName = (slug: string, title: string) => BY_SLUG[slug]?.label ?? title

/** Màu và biểu tượng của khóa: theo môn nếu biết, không thì chọn ổn định theo slug. */
export function subjectOf(slug: string): Subject {
  const known = BY_SLUG[slug]
  if (known) return known
  let h = 0
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return { color: FALLBACK[h % FALLBACK.length], icon: BookOpen, label: 'Khóa học' }
}

/** Màu biển cho lộ trình, chọn ổn định theo slug */
const PATH_COLORS = ['#0ea5e9', '#14b8a6', '#8b5cf6', '#ff7f50', '#3b82f6']
export function pathColor(slug: string): string {
  let h = 0
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return PATH_COLORS[h % PATH_COLORS.length]
}