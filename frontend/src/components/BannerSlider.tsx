import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { API_BASE } from '../lib/api'
import { useSite, type Banner } from '../site/site-context'

const INTERVAL_MS = 5000

/** Banner trượt do admin đặt ở trang Giao diện; không có banner thì không hiện gì */
export function BannerSlider() {
  const { banners } = useSite().site
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  const count = banners.length
  const current = Math.min(index, Math.max(count - 1, 0))

  useEffect(() => {
    // Người dùng chọn giảm chuyển động thì không tự trượt
    if (count < 2 || paused || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const t = setInterval(() => setIndex((i) => (i + 1) % count), INTERVAL_MS)
    return () => clearInterval(t)
  }, [count, paused])

  if (count === 0) return null
  const go = (i: number) => setIndex((i + count) % count)

  return (
    <section
      className="banner-slider"
      aria-roledescription="carousel"
      aria-label="Banner"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="banner-track" style={{ transform: `translateX(-${current * 100}%)` }}>
        {banners.map((b, i) => (
          <div key={b.image} className="banner-slide" aria-hidden={i !== current}>
            <BannerImage banner={b} label={`Banner ${i + 1}/${count}`} tabbable={i === current} />
          </div>
        ))}
      </div>
      {count > 1 && (
        <>
          <button type="button" className="banner-nav prev" aria-label="Banner trước" onClick={() => go(current - 1)}>
            <ChevronLeft size={22} />
          </button>
          <button type="button" className="banner-nav next" aria-label="Banner sau" onClick={() => go(current + 1)}>
            <ChevronRight size={22} />
          </button>
          <div className="banner-dots">
            {banners.map((b, i) => (
              <button
                key={b.image}
                type="button"
                aria-label={`Xem banner ${i + 1}`}
                aria-current={i === current}
                onClick={() => setIndex(i)}
              />
            ))}
          </div>
        </>
      )}
    </section>
  )
}

function BannerImage({ banner, label, tabbable }: { banner: Banner; label: string; tabbable: boolean }) {
  const img = <img src={API_BASE + banner.imageUrl} alt={label} />
  if (!banner.link) return img
  const tab = tabbable ? undefined : -1
  // Link nội bộ đi bằng router, link ngoài mở tab mới
  return banner.link.startsWith('/') ? (
    <Link to={banner.link} tabIndex={tab}>
      {img}
    </Link>
  ) : (
    <a href={banner.link} target="_blank" rel="noopener noreferrer" tabIndex={tab}>
      {img}
    </a>
  )
}
