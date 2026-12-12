import { subjectOf } from '../lib/subjects'

/** Ảnh bìa khóa học: nền chuyển màu theo môn, biểu tượng môn chìm lớn phía sau và một huy hiệu nhỏ. */
export function CourseCover({ slug }: { slug: string }) {
  const { color, icon: Icon, label } = subjectOf(slug)
  return (
    <div className="course-cover" style={{ '--c': color } as React.CSSProperties} aria-hidden="true">
      <Icon className="cover-watermark" strokeWidth={1.25} />
      <span className="cover-tag">
        <span className="cover-badge">
          <Icon strokeWidth={2} />
        </span>
        {label}
      </span>
    </div>
  )
}
