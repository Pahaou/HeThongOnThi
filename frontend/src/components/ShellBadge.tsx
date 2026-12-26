import type { ReactNode } from 'react'

/** Vỏ sò vàng chứa một con số (điểm, chuỗi ngày...), theo thiết kế Vương quốc Cá Heo */
export function ShellBadge({ children, color = 'var(--gold)', label }: { children: ReactNode; color?: string; label?: string }) {
  return (
    <span className="shell-badge" role={label ? 'img' : undefined} aria-label={label}>
      <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <path d="M32 58 L24 52 C8 46 3 30 8 18 C12 9 22 5 32 5 C42 5 52 9 56 18 C61 30 56 46 40 52 Z" fill={color} stroke="var(--ink)" strokeWidth="2.5" strokeLinejoin="round" />
        <g fill="none" stroke="var(--ink)" strokeWidth="1.6" strokeLinecap="round" opacity=".45">
          <path d="M32 54 V8 M30 54 L18 10 M34 54 L46 10 M28 54 L9 22 M36 54 L55 22" />
        </g>
      </svg>
      <span className="shell-value" aria-hidden={label ? true : undefined}>{children}</span>
    </span>
  )
}
