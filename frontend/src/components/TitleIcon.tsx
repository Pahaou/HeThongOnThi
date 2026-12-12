import type { CSSProperties } from 'react'
import type { LucideIcon } from 'lucide-react'

// Ô icon màu đứng trước tiêu đề trang (trang trí, trình đọc màn hình bỏ qua)
export function TitleIcon({ icon: Icon, color }: { icon: LucideIcon; color: string }) {
  return (
    <span className="title-icon" style={{ '--c': color } as CSSProperties} aria-hidden="true">
      <Icon size={28} strokeWidth={2.5} />
    </span>
  )
}
