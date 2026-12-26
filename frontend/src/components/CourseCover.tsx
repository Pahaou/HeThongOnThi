import { subjectOf } from '../lib/subjects'

/** Ảnh bìa khóa học: mặt biển theo màu môn, rong biển và bong bóng mờ, mép dưới gợn sóng (theo thiết kế Vương quốc Cá Heo). */
export function CourseCover({ slug }: { slug: string }) {
  const { color, icon: Icon, label } = subjectOf(slug)
  return (
    <div className="course-cover" style={{ '--c': color } as React.CSSProperties} aria-hidden="true">
      <svg className="cover-sea" viewBox="0 0 320 128" preserveAspectRatio="xMidYMid slice">
        <g fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="6" strokeLinecap="round">
          <path d="M250 128 V84 M250 104 L232 86 M250 98 L270 78 M270 78 V64" />
          <path d="M40 128 C30 104 52 92 40 70" />
          <path d="M64 128 C74 108 56 98 66 84" />
        </g>
        <circle cx="150" cy="40" r="5" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="2" />
        <circle cx="168" cy="22" r="3" fill="none" stroke="#fff" strokeOpacity=".5" strokeWidth="2" />
        <path d="M0 112 Q40 98 80 112 T160 112 T240 112 T320 112 V128 H0 Z" fill="var(--surface)" />
      </svg>
      <span className="cover-tag">
        <span className="cover-badge">
          <Icon strokeWidth={2} />
        </span>
        {label}
      </span>
    </div>
  )
}
