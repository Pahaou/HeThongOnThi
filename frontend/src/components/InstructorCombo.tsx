import { useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { initials, type User } from '../lib/api'

// Ô gõ có gợi ý thay <datalist> (danh sách của datalist không tô được màu).
// Input không điều khiển (name="instructor") để FormData và form.reset() của trang cha vẫn chạy như cũ.
export function InstructorCombo({ instructors, label }: { instructors: User[]; label: (u: User) => string }) {
  const ref = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const needle = q.trim().toLowerCase()
  const list = instructors.filter((u) => label(u).toLowerCase().includes(needle))
  const current = open ? list[active] : undefined

  const pick = (u: User) => {
    if (ref.current) ref.current.value = label(u)
    setQ(label(u))
    setOpen(false)
  }

  return (
    <div className="combo">
      <input
        ref={ref}
        name="instructor"
        role="combobox"
        aria-label="Giảng viên phụ trách"
        aria-expanded={open && list.length > 0}
        aria-controls="instructor-list"
        aria-autocomplete="list"
        aria-activedescendant={current ? `instructor-${current.id}` : undefined}
        placeholder="Gõ tên hoặc email giảng viên"
        required
        autoComplete="off"
        onFocus={(e) => {
          setQ(e.currentTarget.value)
          setActive(0)
          setOpen(true)
        }}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          setQ(e.target.value)
          setActive(0)
          setOpen(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setOpen(true)
            setActive((i) => Math.min(i + 1, list.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setActive((i) => Math.max(i - 1, 0))
          } else if (e.key === 'Enter' && current) {
            // Enter khi đang mở danh sách thì chọn, không gửi form
            e.preventDefault()
            pick(current)
          } else if (e.key === 'Escape') {
            setOpen(false)
          }
        }}
      />
      <ChevronDown className="combo-chevron" size={20} strokeWidth={2.5} aria-hidden="true" />
      {open && list.length > 0 && (
        <ul id="instructor-list" role="listbox" className="combo-list">
          {list.map((u, i) => (
            <li
              key={u.id}
              id={`instructor-${u.id}`}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'active' : undefined}
              // mousedown + preventDefault: chọn trước khi input mất focus đóng danh sách
              onMouseDown={(e) => {
                e.preventDefault()
                pick(u)
              }}
              onMouseEnter={() => setActive(i)}
            >
              <span className="avatar role-instructor" aria-hidden="true">
                {initials(u.fullName)}
              </span>
              <span className="combo-text">
                <strong>{u.fullName}</strong>
                <span className="muted small">{u.email}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
