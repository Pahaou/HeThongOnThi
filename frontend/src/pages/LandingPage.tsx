import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react'
import { BookOpen, ClipboardCheck, Library, LogIn, Timer, UserPlus } from 'lucide-react'
import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { BannerSlider } from '../components/BannerSlider'
import { ExamPreview } from '../landing/ExamPreview'

// three/R3F chỉ nằm trong chunk này, các trang khác không phải tải
const HeroScene = lazy(() => import('../landing/HeroScene'))

const SPRING = { type: 'spring', duration: 0.5, bounce: 0.2 } as const

function hasWebGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    gl?.getExtension('WEBGL_lose_context')?.loseContext() // trả context ngay, mỗi trang có giới hạn số context
    return !!gl
  } catch {
    return false
  }
}

/** Tải chunk 3D lỗi (mất mạng, bản cũ sau khi deploy) hoặc tạo context lỗi: hiện ảnh tĩnh thay vì làm sập trang. */
class SceneBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function cssColor(name: string, fallback: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
}

/** Ảnh tĩnh của phiếu và bút chì: hiện khi đang tải cảnh 3D, máy không có WebGL hoặc cảnh lỗi. */
function Poster() {
  return (
    <svg className="hero-poster" viewBox="0 0 400 400" aria-hidden="true">
      <g transform="rotate(-8 200 200)">
        <rect x="110" y="50" width="190" height="280" rx="6" className="poster-sheet" />
        <rect x="130" y="72" width="150" height="10" rx="3" className="poster-ink" />
        {Array.from({ length: 28 }, (_, i) => (
          <circle
            key={i}
            cx={150 + (i % 4) * 36}
            cy={110 + Math.floor(i / 4) * 31}
            r="10"
            className={[1, 7, 8, 14, 17, 23, 26].includes(i) ? 'poster-dot on' : 'poster-dot'}
          />
        ))}
      </g>
      <g transform="rotate(38 300 250)">
        <rect x="290" y="110" width="22" height="190" rx="3" className="poster-pencil" />
        <polygon points="290,300 312,300 301,326" className="poster-wood" />
      </g>
    </svg>
  )
}

export function LandingPage() {
  const reduced = !!useReducedMotion()
  const heroRef = useRef<HTMLElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(true)
  const [env] = useState(() => ({
    webgl: hasWebGL(),
    mobile: window.matchMedia('(max-width: 768px)').matches,
    colors: {
      primary: cssColor('--primary', '#cc3339'),
      graphite: '#2b3040', // phiếu luôn là giấy trắng: vết chì luôn đậm, kể cả chế độ tối
      books: [cssColor('--subject-civics', '#2563eb'), cssColor('--subject-geography', '#047857'), cssColor('--subject-history', '#c2410c')] as [string, string, string],
    },
  }))

  // Dừng vẽ khi hero khuất hoặc tab bị ẩn
  useEffect(() => {
    const hero = heroRef.current
    if (!hero) return
    let visible = true
    const update = () => setActive(visible && document.visibilityState === 'visible')
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      update()
    })
    io.observe(hero)
    document.addEventListener('visibilitychange', update)
    return () => {
      io.disconnect()
      document.removeEventListener('visibilitychange', update)
    }
  }, [])

  const { scrollYProgress: heroOut } = useScroll({ target: heroRef, offset: ['start start', 'end start'] })
  const sceneOpacity = useTransform(heroOut, [0, 0.8], [1, 0])
  const { scrollYProgress: previewIn } = useScroll({ target: previewRef, offset: ['start end', 'start 0.45'] })
  const previewY = useTransform(previewIn, [0, 1], [24, 0])
  const previewOpacity = useTransform(previewIn, [0, 1], [0, 1])

  // Vào trang một lần: tiêu đề đi trước và xa hơn, phụ đề và nút theo sau (bước không đều)
  const enter = (delay: number, distance: number) =>
    reduced
      ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.2, delay } }
      : { initial: { opacity: 0, y: distance }, animate: { opacity: 1, y: 0 }, transition: { ...SPRING, delay } }

  return (
    <div className="landing">
      <div className="landing-wrap">
        <BannerSlider />
      </div>
      <section className="landing-hero" ref={heroRef}>
        <div className="landing-wrap landing-hero-grid">
          <div className="landing-hero-copy">
            <motion.h1 {...enter(0, 28)}>Học, ôn và thi trắc nghiệm trực tuyến cho học sinh THPT và sinh viên CNTT</motion.h1>
            <motion.p className="landing-lead" {...enter(0.08, 16)}>
              Ôn theo chương, thi thử có giờ, thi chính thức có giám sát. Rớt mạng giữa giờ thi, bài làm vẫn được lưu trên máy và
              tự gửi khi có mạng lại.
            </motion.p>
            <motion.div className="landing-actions" {...enter(0.13, 12)}>
              <Link className="button ok" to="/register"><UserPlus size={18} aria-hidden="true" /> Đăng ký miễn phí</Link>
              <Link className="button secondary" to="/login"><LogIn size={18} aria-hidden="true" /> Đăng nhập</Link>
            </motion.div>
          </div>
          <motion.div className="landing-hero-visual" style={reduced ? undefined : { opacity: sceneOpacity }}>
            {env.webgl ? (
              <SceneBoundary fallback={<Poster />}>
                <Suspense fallback={<Poster />}>
                  <HeroScene
                    active={active}
                    mobile={env.mobile}
                    reducedMotion={reduced}
                    scroll={heroOut}
                    colors={env.colors}
                  />
                </Suspense>
              </SceneBoundary>
            ) : (
              <Poster />
            )}
          </motion.div>
        </div>
      </section>

      <section className="landing-section">
        <div className="landing-wrap landing-split">
          <div>
            <h2>Phòng thi chỉ có câu hỏi và đồng hồ</h2>
            <p>
              Chọn đáp án bằng phím A–H, chuyển câu bằng mũi tên, đánh dấu câu cần xem lại. Đồng hồ đổi màu khi còn năm phút. Mỗi
              lựa chọn được lưu ngay, kể cả khi mất mạng.
            </p>
          </div>
          {/* Đo cuộn trên khung đứng yên; chỉ phần bên trong trượt, để phép đo không đuổi theo chính nó */}
          <div ref={previewRef}>
            <motion.div style={reduced ? undefined : { y: previewY, opacity: previewOpacity }}>
              <ExamPreview />
            </motion.div>
          </div>
        </div>
      </section>

      <section className="landing-section landing-steps-section">
        <div className="landing-wrap">
          <h2>Học trước, ôn sau, rồi mới thi</h2>
          <ol className="landing-steps">
            <li>
              <BookOpen size={28} aria-hidden="true" />
              <h3>Học theo chương</h3>
              <p>Mỗi chương có bài đọc. Đánh dấu bài đã học để theo dõi tiến độ.</p>
            </li>
            <li>
              <ClipboardCheck size={28} aria-hidden="true" />
              <h3>Ôn theo chủ đề</h3>
              <p>Đề ôn chọn câu theo chủ đề và độ khó. Nộp xong xem đúng sai từng câu và lời giải.</p>
            </li>
            <li>
              <Timer size={28} aria-hidden="true" />
              <h3>Thi có lịch</h3>
              <p>Kỳ thi mở theo giờ, đề cố định cho mỗi thí sinh, chấm tự động sau khi nộp.</p>
            </li>
          </ol>
        </div>
      </section>

      <section className="landing-section landing-close">
        <div className="landing-wrap">
          <h2>Chọn một khóa học và bắt đầu ôn</h2>
          <Link className="button" to="/courses"><Library size={18} aria-hidden="true" /> Xem thư viện khóa học</Link>
        </div>
      </section>
    </div>
  )
}
