import { API_BASE } from '../lib/api'
import { useSite } from '../site/site-context'
import { Mascot } from './Mascot'

/** Biểu tượng QuizAce: cá voi đội mũ tốt nghiệp trong kính lúp (chữ Q). Trang trí; tên nằm ở aria-label của liên kết. */
function LogoMark({ size = 44, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 120 120" width={size} height={size} aria-hidden="true" focusable="false">
      <circle cx="52" cy="56" r="38" fill="none" stroke="#2ec4e6" strokeWidth="10" />
      <path d="M80 84 L104 108" stroke="#2ec4e6" strokeWidth="13" strokeLinecap="round" />
      {/* cá voi đội mũ ngồi trong mắt kính, mũ nhô lên khỏi vòng */}
      <g transform="translate(6 16)">
        <Mascot size={98} cap />
      </g>
    </svg>
  )
}

/** Logo đầy đủ: biểu tượng + chữ "Quiz" xanh đêm, "Ace" cam */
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
