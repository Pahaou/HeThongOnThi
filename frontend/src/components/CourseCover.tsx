import type { CSSProperties } from 'react'
import { SPECIES, sprite, type Species } from '../ocean/creatures'
import { subjectOf } from '../lib/subjects'

const urls = new Map<Species, string>()
const fishUrl = (s: Species) => urls.get(s) ?? urls.set(s, sprite(s).toDataURL()).get(s)!

/** Ảnh bìa khóa học: màu và biểu tượng theo môn, san hô lắc, mỗi môn một loài cá bơi. */
export function CourseCover({ slug }: { slug: string }) {
  const { color, icon: Icon, label } = subjectOf(slug)
  // cùng môn thì cùng loài cá và kiểu san hô
  const n = [...label].reduce((a, ch) => a + ch.charCodeAt(0), 0)
  return (
    <div className="course-cover" style={{ '--c': color } as CSSProperties} aria-hidden="true">
      <svg className="cover-coral" viewBox="0 0 320 110" preserveAspectRatio="xMidYMax meet" fill="none" stroke="#fff" strokeOpacity=".45" strokeWidth="6" strokeLinecap="round">
        <g>
          {n % 2 ? (
            <path d="M46 110 V66 M46 88 L26 70 M46 80 L68 58 M26 70 V54 M68 58 V42" />
          ) : (
            <path d="M46 110 C30 90 62 78 44 56 C36 44 50 34 46 24 M62 110 C76 94 58 82 70 68" />
          )}
        </g>
        <g>
          {n % 3 === 0 ? (
            <path d="M272 110 L244 66 M272 110 L260 52 M272 110 L278 48 M272 110 L296 58 M272 110 L308 78 M248 74 Q276 56 304 72" />
          ) : n % 3 === 1 ? (
            <path d="M254 110 V74 M270 110 V54 M286 110 V68 M302 110 V86" strokeWidth="12" />
          ) : (
            <path d="M248 110 C248 66 304 66 304 110 M260 108 C262 84 290 84 292 108" />
          )}
        </g>
      </svg>
      <img className="cover-fish" src={fishUrl(SPECIES[n % SPECIES.length])} alt="" style={{ animationDelay: `-${n % 7}s` }} />
      <Icon className="cover-motif" size={28} strokeWidth={2.2} />
      <svg className="cover-wave" viewBox="0 0 320 18" preserveAspectRatio="none">
        <path d="M0 10 Q20 0 40 10 T80 10 T120 10 T160 10 T200 10 T240 10 T280 10 T320 10 V18 H0 Z" fill="var(--card)" />
      </svg>
    </div>
  )
}
