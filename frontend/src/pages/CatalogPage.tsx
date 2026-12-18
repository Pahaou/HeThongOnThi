import { TitleIcon } from '../components/TitleIcon'
import { useEffect, useState, type CSSProperties, type FormEvent } from 'react'
import { BannerSlider } from '../components/BannerSlider'
import { CourseCover } from '../components/CourseCover'
import { subjectOf } from '../lib/subjects'
import { Link, useLocation, useSearchParams } from 'react-router'
import { api, initials } from '../lib/api'
import { formatPrice, LEVEL_SECTIONS, levelAnchor, type CourseList, type CourseSummary } from '../lib/courses'
import { ArrowRight, BookOpen, ChevronLeft, ChevronRight, CircleHelp, CirclePlay, Search } from 'lucide-react'

// shortcut: lấy tối đa 50 khóa mỗi trang rồi chia mục trên trình duyệt; nhiều hơn thì mỗi mục gọi API riêng theo cấp.
const PAGE_SIZE = 50

export function CatalogPage() {
  const [params, setParams] = useSearchParams()
  const q = params.get('q') ?? ''
  const page = Math.max(1, Number(params.get('page')) || 1)
  const [data, setData] = useState<CourseList | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { hash } = useLocation()

  useEffect(() => {
    const qs = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) })
    if (q) qs.set('q', q)
    let cancelled = false
    api<CourseList>(`/courses?${qs}`)
      .then((d) => !cancelled && setData(d))
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [q, page])

  // Link /courses#level-THCS (menu, chân trang): cuộn tới mục khi danh sách đã hiện
  useEffect(() => {
    if (data && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [data, hash])

  function onSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const value = String(new FormData(e.currentTarget).get('q') ?? '').trim()
    setParams(value ? { q: value } : {})
  }

  const totalPages = data ? Math.ceil(data.total / data.pageSize) : 0

  return (
    <section>
      <BannerSlider />
      <div className="page-head">
        <h1>
          <TitleIcon icon={BookOpen} color="#0ea5e9" />
          Khóa học
        </h1>
        <form className="search" onSubmit={onSearch}>
          <input name="q" type="search" placeholder="Tìm khóa học..." defaultValue={q} key={q} />
          <button type="submit" className="info"><Search size={18} aria-hidden="true" /> Tìm</button>
        </form>
      </div>

      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="muted">Đang tải...</p>}
      {data && data.items.length === 0 && (
        <p className="muted">{q ? `Không có khóa học nào khớp "${q}".` : 'Chưa có khóa học nào.'}</p>
      )}

      {data &&
        LEVEL_SECTIONS.map(({ level, title, color }) => {
          const items = data.items.filter((c) => c.level === level)
          return (
            items.length > 0 && (
              <section key={title} className="level-section" aria-labelledby={levelAnchor(level)}>
                <h2 id={levelAnchor(level)} className="level-title" style={{ '--c': color } as CSSProperties}>
                  {title}
                </h2>
                <div className="course-grid">
                  {items.map((c) => (
                    <CourseCard key={c.id} course={c} />
                  ))}
                </div>
              </section>
            )
          )
        })}

      {totalPages > 1 && (
        <nav className="pager">
          <button
            disabled={page <= 1}
            onClick={() => setParams({ ...(q && { q }), page: String(page - 1) })}
          ><ChevronLeft size={18} aria-hidden="true" /> Trước</button>
          <span>
            Trang {page}/{totalPages}
          </span>
          <button
            disabled={page >= totalPages}
            onClick={() => setParams({ ...(q && { q }), page: String(page + 1) })}
          >Sau <ChevronRight size={18} aria-hidden="true" /></button>
        </nav>
      )}
    </section>
  )
}


function CourseCard({ course: c }: { course: CourseSummary }) {
  return (
    <Link
      to={`/courses/${c.slug}`}
      className="course-card"
      style={{ '--c': subjectOf(c.slug).color } as CSSProperties}
    >
      <div className="thumb">
        {c.thumbnailUrl ? <img src={c.thumbnailUrl} alt="" /> : <CourseCover slug={c.slug} />}
      </div>
      <div className="course-card-body">
        <h3>{c.title}</h3>
        {c.price > 0 && <p className="badge card-price">{formatPrice(c.price)}</p>}
        <p className="muted card-teacher">
          <span className="card-avatar" aria-hidden="true">
            {initials(c.instructor.fullName)}
          </span>
          {c.instructor.fullName}
        </p>
        <div className="card-foot">
          <ul className="card-stats">
            <li>
              <CirclePlay size={17} className="stat-lesson" aria-hidden="true" />
              <b>{c.lessonCount.toLocaleString('vi-VN')}</b> Bài giảng
            </li>
            <li>
              <CircleHelp size={17} className="stat-question" aria-hidden="true" />
              <b>{c.questionCount.toLocaleString('vi-VN')}</b> Câu hỏi
            </li>
          </ul>
          <span className="card-go" aria-hidden="true">
            Vào học <ArrowRight size={15} />
          </span>
        </div>
      </div>
    </Link>
  )
}
