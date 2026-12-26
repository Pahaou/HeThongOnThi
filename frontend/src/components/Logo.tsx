import { API_BASE } from '../lib/api'
import { useSite } from '../site/site-context'
import { Mascot } from './Mascot'

/** Biểu tượng QuizAce: cá heo đội vương miện trong vòng phao có gợn sóng. Trang trí; tên nằm ở aria-label của liên kết. */
function LogoMark({ size = 44, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 40 40" width={size} height={size} aria-hidden="true" focusable="false">
      <circle cx="20" cy="20" r="18.5" fill="var(--dolphin-belly)" stroke="var(--primary)" strokeWidth="2" />
      <path d="M3 27 Q9 22 15 27 T27 27 T39 27" fill="none" stroke="var(--water-1)" strokeWidth="2.5" strokeLinecap="round" />
      <svg x="4.5" y="3" width="31" height="31" viewBox="0 0 31 31" overflow="visible">
        <Mascot size={31} crown />
      </svg>
    </svg>
  )
}

/** Logo đầy đủ: biểu tượng + chữ "Quiz" xanh đêm, "Ace" xanh biển */
export function Logo({ size = 44 }: { size?: number }) {
  return (
    <span className="logo">
      <LogoMark size={size} className="logo-mark" />
      <span className="logo-word">
        Quiz<span className="logo-ace">Ace</span>
      </span>
    </span>
  )
}

/** Logo đang dùng: ảnh admin tải lên ở trang Giao diện (hiện cao hơn vì ảnh thường gồm cả hình và chữ), chưa có thì logo QuizAce mặc định. */
export function SiteLogo({ size = 44, slogan = false }: { size?: number; slogan?: boolean }) {
  const { site } = useSite()
  return (
    <>
      {site.logoUrl ? <img className="logo-img" src={API_BASE + site.logoUrl} alt="" style={{ height: Math.round(size * 1.3) }} /> : <Logo size={size} />}
      {slogan && site.slogan && <span className="logo-slogan">{site.slogan}</span>}
    </>
  )
}
