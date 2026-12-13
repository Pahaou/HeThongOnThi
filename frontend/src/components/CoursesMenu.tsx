import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { ArrowRight, ChevronRight } from 'lucide-react'
import { api } from '../lib/api'
import { LEVEL_SECTIONS, levelAnchor, type CourseLevel, type CourseList, type CourseSummary } from '../lib/courses'
import { subjectName, subjectOf } from '../lib/subjects'

/**
 * Mục "Khóa học" trên thanh menu: rê chuột hoặc Tab vào thì hiện bảng chọn nhanh.
 * Trái là cấp học, phải là các khóa của cấp đó. Màn hẹp chỉ còn link (bảng ẩn bằng CSS).
 */
export function CoursesMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState<CourseLevel | null>('THPT')
  const [courses, setCourses] = useState<CourseSummary[] | null>(null)
  const loading = useRef(false)
  const { pathname, hash } = useLocation()

  useEffect(() => setOpen(false), [pathname, hash])
  useEffect(() => {
    if (!open || loading.current) return
    loading.current = true
    // shortcut: 50 khóa đầu là đủ cho menu; nhiều hơn thì thêm API gom theo cấp
    api<CourseList>('/courses?pageSize=50')
      .then((d) => setCourses(d.items))
      .catch(() => {
        loading.current = false // lỗi mạng: lần mở sau thử lại
      })
  }, [open])

  const items = courses?.filter((c) => c.level === active) ?? []
  const section = LEVEL_SECTIONS.find((s) => s.level === active)!

  return (
    <div
      className="courses-menu"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
      onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
    >
      {children}
      {open && (
        <div className="courses-pop" role="group" aria-label="Chọn nhanh khóa học">
          <ul className="courses-pop-levels">
            {LEVEL_SECTIONS.map((s) => (
              <li key={s.title}>
                <button
                  type="button"
                  className={s.level === active ? 'active' : undefined}
                  style={{ '--c': s.color } as CSSProperties}
                  aria-pressed={s.level === active}
                  onMouseEnter={() => setActive(s.level)}
                  onClick={() => setActive(s.level)}
                >
                  {s.title} <ChevronRight size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <div className="courses-pop-list">
            <p className="courses-pop-head" style={{ '--c': section.color } as CSSProperties}>
              {section.title}
            </p>
            {!courses && <p className="muted">Đang tải...</p>}
            {courses && items.length === 0 && <p className="muted">Chưa có khóa học.</p>}
            <ul>
              {items.map((c) => {
                const { icon: Icon, color } = subjectOf(c.slug)
                return (
                  <li key={c.id}>
                    <Link to={`/courses/${c.slug}`} title={c.title} style={{ '--c': color } as CSSProperties}>
                      <Icon size={20} aria-hidden="true" /> {subjectName(c.slug, c.title)}
                    </Link>
                  </li>
                )
              })}
            </ul>
            <Link className="courses-pop-all" to={`/courses#${levelAnchor(active)}`}>
              Xem tất cả <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </div>
        </div>
      )}
    </div>
  )
}
