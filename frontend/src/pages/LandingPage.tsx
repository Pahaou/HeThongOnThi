import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react'
import { Library, LogIn, UserPlus } from 'lucide-react'
import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { BannerSlider } from '../components/BannerSlider'
import { Mascot } from '../components/Mascot'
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

/** Ảnh tĩnh cá heo nhảy: hiện khi đang tải cảnh 3D, máy không có WebGL hoặc cảnh lỗi. */
function Poster() {
  return <Mascot size={220} pose="jump" className="hero-poster" />
}

/** Ba chặng: học → ôn → thi, mỗi chặng một tư thế cá heo; nội dung theo tính năng thật */
const STAGES = [
  { zone: 'Thư viện ngọc trai', title: '1. Học', pose: 'read', text: 'Bài học theo chương, có cá heo AI giải thích khi bạn vướng.' },
  { zone: 'Trường huấn luyện', title: '2. Ôn', pose: 'swim', text: 'Luyện theo chủ đề, kiểm tra năng lực thích ứng, sổ câu sai và bộ câu AI soạn theo điểm yếu.' },
  { zone: 'Đấu trường', title: '3. Thi', pose: 'jump', text: 'Thi thử và thi chính thức có giờ, chấm điểm ngay, AI nhận xét và lập kế hoạch ôn tiếp.' },
] as const

export function LandingPage() {
  const reduced = !!useReducedMotion()
  const heroRef = useRef<HTMLElement>(null)
  const previewRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState(true)
  const [env] = useState(() => ({
    webgl: hasWebGL(),
    mobile: window.matchMedia('(max-width: 768px)').matches,
    colors: {
      water: '#5fb4c4',
      dolphin: cssColor('--dolphin', '#38a3d9'),
      belly: cssColor('--dolphin-belly', '#e8f6fd'),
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
      {/* Hero tràn viền: trời cát phía trên, biển 3D phía dưới, thẻ chào nổi bên trái */}
      <section className="landing-hero" ref={heroRef}>
        <motion.div className="landing-hero-visual" style={reduced ? undefined : { opacity: sceneOpacity }}>
          {env.webgl ? (
            <SceneBoundary fallback={<Poster />}>
              <Suspense fallback={<Poster />}>
                <HeroScene active={active} mobile={env.mobile} reducedMotion={reduced} scroll={heroOut} colors={env.colors} />
              </Suspense>
            </SceneBoundary>
          ) : (
            <Poster />
          )}
        </motion.div>
        <div className="landing-wrap">
          <div className="landing-hero-card">
            <motion.span className="eyebrow" {...enter(0, 12)}>Cổng vương quốc</motion.span>
            <motion.h1 {...enter(0.04, 28)}>Chào mừng đến Vương quốc Cá Heo</motion.h1>
            <motion.p className="landing-lead" {...enter(0.1, 16)}>
              Học, ôn và thi cùng cá heo AI – lặn càng sâu, kiến thức càng vững.
            </motion.p>
            <motion.div className="landing-actions" {...enter(0.15, 12)}>
              <Link className="button" to="/courses"><Library size={18} aria-hidden="true" /> Khám phá khóa học</Link>
              <Link className="button coral-outline" to="/register"><UserPlus size={18} aria-hidden="true" /> Đăng ký miễn phí</Link>
            </motion.div>
          </div>
        </div>
      </section>

      <div className="landing-wrap landing-banners">
        <BannerSlider />
      </div>

      <section className="landing-section landing-arena">
        <div className="landing-wrap landing-split">
          <div>
            <span className="eyebrow">Đấu trường thủy cung</span>
            <h2>Phòng thi chỉ có câu hỏi và đồng hồ</h2>
            <p>
              Không bong bóng, không cá bơi, không âm thanh. Chọn đáp án bằng phím A–H, đánh dấu câu cần xem lại; mỗi lựa chọn được
              lưu ngay, kể cả khi mất mạng. Thi trên điện thoại cũng được giám sát như trên máy tính.
            </p>
            <Link className="button light" to="/exams"><LogIn size={18} aria-hidden="true" /> Xem các kỳ thi</Link>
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
          <h2>Ba chặng bơi tới đích</h2>
          <ol className="landing-steps">
            {STAGES.map((st) => (
              <li key={st.title} className="card">
                <Mascot size={96} pose={st.pose} />
                <span className="eyebrow">{st.zone}</span>
                <h3>{st.title}</h3>
                <p>{st.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="landing-close">
        <Mascot size={150} pose="jump" crown />
        <div className="card landing-close-card">
          <h2>Sẵn sàng lặn xuống chưa?</h2>
          <p>Tạo tài khoản miễn phí và bắt đầu hải trình đầu tiên hôm nay.</p>
          <Link className="button" to="/register"><UserPlus size={18} aria-hidden="true" /> Đăng ký miễn phí</Link>
        </div>
      </section>
    </div>
  )
}
