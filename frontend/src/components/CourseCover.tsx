import { filledBubbles, subjectOf } from '../lib/subjects'

/** Ảnh bìa khóa học: nền màu môn, lưới ô tô như phiếu trắc nghiệm, sticker biểu tượng môn, sóng ở mép dưới. */
export function CourseCover({ slug }: { slug: string }) {
  const { color, icon: Icon } = subjectOf(slug)
  const filled = filledBubbles(slug)
  return (
    <div className="course-cover" style={{ '--c': color } as React.CSSProperties} aria-hidden="true">
      <svg className="course-cover-sheet" viewBox="0 0 120 96">
        {filled.map((on, i) => (
          <circle key={i} cx={18 + (i % 4) * 28} cy={14 + Math.floor(i / 4) * 17} r="6.5" className={on ? 'on' : undefined} />
        ))}
      </svg>
      <span className="cover-bubbles">
        <i />
        <i />
        <i />
      </span>
      <span className="cover-sticker">
        <Icon className="course-cover-icon" strokeWidth={2.4} />
      </span>
      <svg className="cover-wave" viewBox="0 0 400 40" preserveAspectRatio="none">
        <path d="M0 22 C60 6 120 34 200 20 C280 6 340 32 400 18 V40 H0 Z" />
      </svg>
    </div>
  )
}
