import type { ReactNode } from 'react'
import { API_BASE, type User } from '../lib/api'

const INK = '#0b2540'

/** Mặt chung của cả bộ: hai mắt, má hồng, miệng cười */
function Face({ y = 54, gap = 14 }: { y?: number; gap?: number }) {
  return (
    <>
      {[50 - gap, 50 + gap].map((x) => (
        <g key={x}>
          <circle cx={x} cy={y} r="5.5" fill={INK} />
          <circle cx={x + 1.8} cy={y - 2} r="2" fill="#fff" />
          <ellipse cx={x + (x < 50 ? -6 : 6)} cy={y + 9} rx="4.5" ry="3" fill="#fb7185" opacity=".6" />
        </g>
      ))}
      <path d={`M45 ${y + 7} Q50 ${y + 13} 55 ${y + 7}`} fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
    </>
  )
}

/** [tên, màu nền, hình]; số thứ tự + 1 là mã lưu ở server ("sea:1" … "sea:12") nên không đổi chỗ */
const SEA: [string, string, ReactNode][] = [
  ['Cá heo', '#bae6fd', <>
    <path d="M50 8 Q60 16 58 30 L42 30 Q42 16 50 8Z M16 62 Q4 66 6 80 Q18 80 26 72Z M84 62 Q96 66 94 80 Q82 80 74 72Z" fill="#0284c7" />
    <ellipse cx="50" cy="56" rx="34" ry="32" fill="#0ea5e9" />
    <ellipse cx="50" cy="72" rx="21" ry="15" fill="#e0f2fe" />
    <Face />
  </>],
  ['Cá voi', '#dbeafe', <>
    <path d="M50 26 V16 M50 16 Q44 6 36 10 M50 16 Q56 6 64 10" fill="none" stroke="#38bdf8" strokeWidth="4" strokeLinecap="round" />
    <path d="M12 60 Q12 28 50 28 Q88 28 88 60 Q88 88 50 88 Q12 88 12 60Z" fill="#3b5bdb" />
    <path d="M18 72 Q50 62 82 72 Q74 88 50 88 Q26 88 18 72Z" fill="#dbe4ff" />
    <path d="M38 76 V86 M50 77 V88 M62 76 V86" stroke="#91a7ff" strokeWidth="2.5" strokeLinecap="round" />
    <Face y={52} gap={20} />
  </>],
  ['Bạch tuộc', '#fce7f3', <>
    <path d="M24 60 Q10 74 18 88 M36 66 Q30 82 36 92 M50 68 V93 M64 66 Q70 82 64 92 M76 60 Q90 74 82 88" fill="none" stroke="#d946ef" strokeWidth="11" strokeLinecap="round" />
    <path d="M18 46 Q18 12 50 12 Q82 12 82 46 Q82 72 50 72 Q18 72 18 46Z" fill="#e879f9" />
    <circle cx="34" cy="26" r="4" fill="#f5d0fe" /><circle cx="46" cy="20" r="3" fill="#f5d0fe" /><circle cx="66" cy="26" r="4.5" fill="#f5d0fe" />
    <Face y={46} />
  </>],
  ['Cua', '#ffedd5', <>
    <path d="M24 60 L10 72 M26 70 L14 84 M76 60 L90 72 M74 70 L86 84 M26 50 L16 38 M74 50 L84 38" stroke="#dc2626" strokeWidth="6" strokeLinecap="round" />
    <path d="M16 40 Q2 30 8 14 L16 24 L24 12 Q32 30 16 40Z M84 40 Q98 30 92 14 L84 24 L76 12 Q68 30 84 40Z" fill="#ef4444" />
    <ellipse cx="50" cy="60" rx="32" ry="25" fill="#f87171" />
    <Face y={56} />
  </>],
  ['Rùa biển', '#dcfce7', <>
    <path d="M20 58 Q2 52 6 40 Q20 38 32 48Z M80 58 Q98 52 94 40 Q80 38 68 48Z M30 80 Q18 92 28 94 L40 86Z M70 80 Q82 92 72 94 L60 86Z" fill="#4ade80" />
    <ellipse cx="50" cy="66" rx="32" ry="25" fill="#15803d" />
    <path d="M50 66 L64 74 V86 M50 66 L36 74 V86 M50 66 V52" stroke="#86efac" strokeWidth="3" fill="none" />
    <circle cx="50" cy="37" r="25" fill="#4ade80" />
    <Face y={34} gap={11} />
  </>],
  ['Cá hề', '#cffafe', <>
    <path d="M50 10 Q66 14 64 30 H36 Q34 14 50 10Z M14 50 Q0 58 10 76 L24 68Z M86 50 Q100 58 90 76 L76 68Z" fill="#ea580c" />
    <circle cx="50" cy="56" r="34" fill="#fb923c" />
    <path d="M28 30 Q50 40 72 30 L77 36 Q50 48 23 36Z" fill="#fff" stroke={INK} strokeWidth="2" />
    <path d="M24 78 Q50 70 76 78 L70 84 Q50 78 30 84Z" fill="#fff" stroke={INK} strokeWidth="2" />
    <Face y={54} gap={15} />
  </>],
  ['Cá nóc', '#fef9c3', <>
    <path d="M50 8 L56 22 H44Z M22 18 L34 26 L24 34Z M78 18 L66 26 L76 34Z M4 54 L18 48 V60Z M96 54 L82 48 V60Z M18 88 L24 74 L34 82Z M82 88 L76 74 L66 82Z M50 98 L44 86 H56Z" fill="#ca8a04" />
    <circle cx="50" cy="54" r="35" fill="#facc15" />
    <path d="M18 66 Q50 56 82 66 Q74 89 50 89 Q26 89 18 66Z" fill="#fefce8" />
    <Face y={50} gap={18} />
  </>],
  ['Sứa', '#ede9fe', <>
    <path d="M28 54 Q20 68 28 78 T26 94 M43 56 Q36 70 43 80 T42 96 M57 56 Q64 70 57 80 T58 96 M72 54 Q80 68 72 78 T74 94" fill="none" stroke="#a78bfa" strokeWidth="6" strokeLinecap="round" />
    <path d="M14 52 Q14 12 50 12 Q86 12 86 52 Q80 60 74 54 Q68 62 62 55 Q56 63 50 56 Q44 63 38 55 Q32 62 26 54 Q20 60 14 52Z" fill="#c4b5fd" />
    <path d="M26 32 Q32 20 44 18" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" opacity=".7" />
    <Face y={38} />
  </>],
  ['Sao biển', '#e0f2fe', <>
    <path d="M50 10 L61 36 L90 40 L69 59 L75 88 L50 74 L25 88 L31 59 L10 40 L39 36Z" fill="#fb7185" stroke="#fb7185" strokeWidth="12" strokeLinejoin="round" />
    {[[50, 16], [84, 42], [72, 84], [28, 84], [16, 42]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="3.4" fill="#ffe4e6" />)}
    <Face y={50} gap={11} />
  </>],
  ['Cá mập', '#e2e8f0', <>
    <path d="M50 4 Q64 16 62 32 H38 Q40 14 50 4Z M16 60 Q0 68 4 84 L26 76Z M84 60 Q100 68 96 84 L74 76Z" fill="#475569" />
    <ellipse cx="50" cy="58" rx="34" ry="33" fill="#64748b" />
    <path d="M22 66 Q50 54 78 66 Q72 91 50 91 Q28 91 22 66Z" fill="#f8fafc" />
    <path d="M42 70 L45 76 L48 70Z M52 70 L55 76 L58 70Z" fill="#fff" stroke={INK} strokeWidth="1.4" />
    <Face y={50} gap={17} />
  </>],
  ['Hải cẩu', '#e0e7ff', <>
    <path d="M18 74 Q2 80 8 92 Q24 94 32 84Z M82 74 Q98 80 92 92 Q76 94 68 84Z" fill="#64748b" />
    <path d="M16 58 Q16 16 50 16 Q84 16 84 58 Q84 92 50 92 Q16 92 16 58Z" fill="#94a3b8" />
    <ellipse cx="43" cy="62" rx="10" ry="8" fill="#f1f5f9" /><ellipse cx="57" cy="62" rx="10" ry="8" fill="#f1f5f9" />
    <path d="M22 60 L36 62 M22 68 L36 66 M78 60 L64 62 M78 68 L64 66" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
    <Face y={46} gap={16} />
    <ellipse cx="50" cy="56" rx="5" ry="3.6" fill={INK} />
  </>],
  ['Cá đuối', '#ccfbf1', <>
    <path d="M50 78 Q58 90 50 98" fill="none" stroke="#0f766e" strokeWidth="5" strokeLinecap="round" />
    <path d="M50 14 Q64 14 70 28 Q82 40 97 48 Q82 76 50 84 Q18 76 3 48 Q18 40 30 28 Q36 14 50 14Z" fill="#14b8a6" />
    <circle cx="20" cy="50" r="4" fill="#99f6e4" /><circle cx="80" cy="50" r="4" fill="#99f6e4" /><circle cx="28" cy="62" r="3" fill="#99f6e4" /><circle cx="72" cy="62" r="3" fill="#99f6e4" />
    <Face y={42} gap={13} />
  </>],
]

export const SEA_AVATARS = SEA.map(([name], i) => ({ name, value: `sea:${i + 1}` }))

/** Chỉ để trang trí: tên người dùng luôn ghi bằng chữ ở gần đó */
export function Avatar({ user, large }: { user: Pick<User, 'avatar' | 'role'>; large?: boolean }) {
  const [kind, id] = user.avatar.split(':')
  const sea = SEA[Number(id) - 1]
  return (
    <span className={`avatar role-${user.role.toLowerCase()}${large ? ' lg' : ''}`} aria-hidden="true">
      {kind === 'file' ? (
        <img src={`${API_BASE}/api/site/files/${id}`} alt="" />
      ) : (
        sea && (
          <svg viewBox="-10 -10 120 120">
            <rect x="-10" y="-10" width="120" height="120" fill={sea[1]} />
            {sea[2]}
          </svg>
        )
      )}
    </span>
  )
}
