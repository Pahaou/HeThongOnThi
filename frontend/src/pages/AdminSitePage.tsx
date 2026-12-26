import { ArrowDown, ArrowUp, ImagePlus, Palette, RotateCcw, Save, Trash2 } from 'lucide-react'
import { useEffect, useState, type ChangeEvent } from 'react'
import { Logo } from '../components/Logo'
import { TitleIcon } from '../components/TitleIcon'
import { api, API_BASE } from '../lib/api'
import { scrollToError } from '../lib/scroll-to-error'
import { useSite, type Banner, type SiteSettings } from '../site/site-context'

const MAX_BANNERS = 10

async function uploadImage(file: File): Promise<{ name: string; url: string }> {
  const body = new FormData()
  body.append('file', file)
  return api('/site/images', { method: 'POST', body })
}

/** Admin tự đổi logo, khẩu hiệu và banner trượt ở trang chủ / trang Khóa học */
export function AdminSitePage() {
  const { site, setSite } = useSite()
  const [logo, setLogo] = useState<{ name: string; url: string } | null>(null)
  const [slogan, setSlogan] = useState('')
  const [banners, setBanners] = useState<Banner[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Lấy bản mới nhất từ server, không dùng bản đã nạp lúc mở web (có thể đã cũ)
  useEffect(() => {
    api<SiteSettings>('/site')
      .then((s) => {
        setLogo(s.logo && s.logoUrl ? { name: s.logo, url: s.logoUrl } : null)
        setSlogan(s.slogan)
        setBanners(s.banners)
      })
      .catch((err: Error) => setError(err.message))
  }, [])

  async function run(task: () => Promise<void>) {
    setError(null)
    setNotice(null)
    setBusy(true)
    try {
      await task()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function onLogo(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) void run(async () => setLogo(await uploadImage(file)))
  }

  function onBanners(e: ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])].slice(0, MAX_BANNERS - banners.length)
    e.target.value = ''
    void run(async () => {
      for (const f of files) {
        const img = await uploadImage(f)
        setBanners((list) => [...list, { image: img.name, imageUrl: img.url, link: null }])
      }
    })
  }

  const move = (i: number, d: number) =>
    setBanners((list) => {
      const next = [...list]
      ;[next[i], next[i + d]] = [next[i + d], next[i]]
      return next
    })

  const save = () =>
    run(async () => {
      const saved = await api<SiteSettings>('/site', {
        method: 'PUT',
        body: JSON.stringify({
          ...(logo && { logo: logo.name }),
          slogan,
          banners: banners.map((b) => ({ image: b.image, ...(b.link && { link: b.link }) })),
        }),
      })
      setSite(saved)
      setNotice('Đã lưu. Logo, khẩu hiệu và banner mới đã hiện trên trang.')
    })

  const dirty =
    (logo?.name ?? null) !== site.logo ||
    slogan !== site.slogan ||
    JSON.stringify(banners.map((b) => [b.image, b.link])) !== JSON.stringify(site.banners.map((b) => [b.image, b.link]))

  return (
    <section className="card site-admin">
      <h1>
        <TitleIcon icon={Palette} color="#e65c00" />
        Giao diện
      </h1>

      <h2>Logo</h2>
      <div className="site-logo-row">
        <div className="site-logo-preview">
          {logo ? <img src={API_BASE + logo.url} alt="Logo đang chọn" /> : <Logo size={44} />}
        </div>
        <label className="button">
          <ImagePlus size={18} aria-hidden="true" /> Tải logo lên
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={onLogo} disabled={busy} />
        </label>
        {logo && (
          <button type="button" onClick={() => setLogo(null)} disabled={busy}>
            <RotateCcw size={18} aria-hidden="true" /> Dùng logo mặc định
          </button>
        )}
      </div>
      <p className="muted small">PNG, JPG, WEBP hoặc GIF, tối đa 5 MB. Nên dùng ảnh nền trong suốt, cao khoảng 100px.</p>

      <h2>Khẩu hiệu</h2>
      <label className="site-slogan">
        Hiện cạnh logo ở đầu trang (để trống thì không hiện)
        <input value={slogan} maxLength={120} placeholder="vd. Ôn thi nhàn, kết quả cao" onChange={(e) => setSlogan(e.target.value)} />
      </label>

      <h2>
        Banner trang chủ ({banners.length}/{MAX_BANNERS})
      </h2>
      <p className="muted small">
        Hiện trượt ở đầu trang chủ và trang Khóa học, tự chuyển sau 5 giây. Nên dùng ảnh ngang tỉ lệ 16:5, ví dụ 1920×600.
      </p>
      <ol className="site-banners">
        {banners.map((b, i) => (
          <li key={b.image}>
            <img src={API_BASE + b.imageUrl} alt={`Banner ${i + 1}`} />
            <label className="grow">
              Link khi bấm (không bắt buộc)
              <input
                value={b.link ?? ''}
                maxLength={500}
                placeholder="/courses hoặc https://..."
                onChange={(e) =>
                  setBanners((list) => list.map((x, j) => (j === i ? { ...x, link: e.target.value || null } : x)))
                }
              />
            </label>
            <div className="site-banner-actions">
              <button type="button" aria-label={`Đưa banner ${i + 1} lên`} disabled={i === 0} onClick={() => move(i, -1)}>
                <ArrowUp size={18} />
              </button>
              <button
                type="button"
                aria-label={`Đưa banner ${i + 1} xuống`}
                disabled={i === banners.length - 1}
                onClick={() => move(i, 1)}
              >
                <ArrowDown size={18} />
              </button>
              <button
                type="button"
                className="danger"
                aria-label={`Xóa banner ${i + 1}`}
                onClick={() => setBanners((list) => list.filter((_, j) => j !== i))}
              >
                <Trash2 size={18} />
              </button>
            </div>
          </li>
        ))}
      </ol>
      {banners.length < MAX_BANNERS && (
        <label className="button">
          <ImagePlus size={18} aria-hidden="true" /> Thêm banner
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple hidden onChange={onBanners} disabled={busy} />
        </label>
      )}

      {error && (
        <p className="error" role="alert" ref={scrollToError}>
          {error}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <div className="site-save">
        <button type="button" className="ok" onClick={() => void save()} disabled={busy || !dirty} aria-busy={busy}>
          <Save size={18} aria-hidden="true" /> {busy ? 'Đang xử lý...' : 'Lưu thay đổi'}
        </button>
        {dirty && <span className="muted small">Có thay đổi chưa lưu</span>}
      </div>
    </section>
  )
}
