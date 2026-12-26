import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react'
import { Clock } from 'lucide-react'
import { Component, lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router'
import { BannerSlider } from '../components/BannerSlider'
import { Mascot } from '../components/Mascot'
import type { SceneColors } from '../landing/HeroScene'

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

// Bảng màu cảnh 3D của bản thiết kế
const SCENE_COLORS: SceneColors = {
  sky: '#fde9cf',
  sun: '#ffc46b',
  water: '#38bdf8',
  dolphin: '#38a3d9',
  belly: '#e8f6fd',
  ink: '#0b2540',
  coral: '#e8604c',
  sand: '#f4e4c1',
  depth: ['#7dd3fc', '#0ea5e9', '#0369a1', '#062a4a'],
}

/** Ảnh tĩnh cá heo nhảy: hiện khi đang tải cảnh 3D, máy không có WebGL hoặc cảnh lỗi. */
function Poster() {
  return <Mascot size={220} pose="jump" className="hero-poster" />
}

/** Ba lớp sóng trôi, tô màu của phần bên dưới để hai section nối liền */
function Waves({ fill }: { fill: string }) {
  return (
    <div className="ocean-waves" aria-hidden="true">
      {['w1', 'w2', 'w3'].map((w) => (
        <svg key={w} className={w} viewBox="0 0 2400 90" preserveAspectRatio="none">
          <path d="M0 40 Q150 6 300 40 T600 40 T900 40 T1200 40 T1500 40 T1800 40 T2100 40 T2400 40 V90 H0 Z" fill={fill} />
        </svg>
      ))}
    </div>
  )
}

/** Ba chặng: học → ôn → thi, mỗi chặng một tư thế cá heo; nội dung theo tính năng thật */
const STAGES = [
  { zone: 'Thư viện Ngọc Trai', title: '1. Học', pose: 'read', text: 'Bài học theo chương, có cá heo AI giải thích khi bạn vướng.' },
  { zone: 'Trường Huấn luyện', title: '2. Ôn', pose: 'swim', text: 'Luyện theo chủ đề, sổ câu sai tự ghi lại chỗ hay nhầm, AI soạn bộ câu theo điểm yếu.' },
  { zone: 'Đấu trường', title: '3. Thi', pose: 'jump', text: 'Thi thử như thật, có điểm và lời giải ngay khi nộp bài, AI nhận xét và gợi ý ôn tiếp.' },
] as const

const SAMPLE_OPTIONS = ['(2; +∞)', '(−∞; +∞)', '(−∞; 2)', '(0; 4)']

// Bong bóng nổi ở phần lời mời: vị trí, cỡ, thời gian cố định
const BUBBLES = Array.from({ length: 10 }, (_, i) => ({
  left: `${(i * 37) % 100}%`,
  size: 8 + ((i * 7) % 18),
  duration: `${9 + ((i * 5) % 8)}s`,
  delay: `${-((i * 3) % 9)}s`,
}))

export function LandingPage() {
  const reduced = !!useReducedMotion()
  const heroRef = useRef<HTMLElement>(null)
  const [active, setActive] = useState(true)
  const [env] = useState(() => ({ webgl: hasWebGL(), mobile: window.matchMedia('(max-width: 768px)').matches }))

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

  // Cuộn hết 60% màn hình thì camera lặn tới đáy
  const { scrollY } = useScroll()
  const dive = useTransform(scrollY, (y) => y / (window.innerHeight * 0.6))

  // Vào trang một lần: tiêu đề đi trước và xa hơn, phụ đề và nút theo sau (bước không đều)
  const enter = (delay: number, distance: number) =>
    reduced
      ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.2, delay } }
      : { initial: { opacity: 0, y: distance }, animate: { opacity: 1, y: 0 }, transition: { ...SPRING, delay } }

  return (
    <div className="landing">
      {/* Hero dính 150svh: bình minh trên biển 3D, cuộn thì lặn xuống; thẻ chào nổi bên trái */}
      <section className="landing-hero" ref={heroRef} aria-labelledby="hero-title">
        <div className="landing-hero-sticky">
          {env.webgl ? (
            <SceneBoundary fallback={<Poster />}>
              <Suspense fallback={<Poster />}>
                <HeroScene active={active} mobile={env.mobile} reducedMotion={reduced} scroll={dive} colors={SCENE_COLORS} />
              </Suspense>
            </SceneBoundary>
          ) : (
            <Poster />
          )}
          <div className="landing-hero-inner">
            <div className="card landing-hero-card">
              <motion.p className="zone-tag" {...enter(0, 12)}>Cổng Vương quốc</motion.p>
              <motion.h1 id="hero-title" {...enter(0.04, 28)}>Chào mừng đến Vương quốc Cá Heo</motion.h1>
              <motion.p {...enter(0.1, 16)}>Học, ôn và thi cùng cá heo AI – lặn càng sâu, kiến thức càng vững</motion.p>
              <motion.div className="landing-actions" {...enter(0.15, 12)}>
                <Link className="button" to="/courses">Khám phá khóa học</Link>
                <Link className="button coral" to="/register">Đăng ký miễn phí</Link>
              </motion.div>
            </div>
          </div>
        </div>
      </section>

      <section className="landing-arena" aria-labelledby="arena-title">
        <div className="landing-arena-grid">
          <div>
            <p className="arena-tag">Đấu trường Thủy Cung</p>
            <h2 id="arena-title">Phòng thi chỉ có câu hỏi và đồng hồ</h2>
            <p>
              Không bong bóng, không cá bơi, không âm thanh. Khi vào làm bài, mọi thứ lặng xuống để bạn tập trung; mỗi lựa chọn được
              lưu ngay, thi trên điện thoại cũng được giám sát như trên máy tính.
            </p>
            <Link className="button pearl" to="/exams">Xem các kỳ thi</Link>
          </div>
          {/* Mẫu câu hỏi chỉ để xem */}
          <div className="card arena-sample" aria-hidden="true">
            <div className="arena-sample-top">
              <span>Câu 3 / 40</span>
              <b>
                <Clock size={16} /> 38:12
              </b>
            </div>
            <p>Hàm số y = x² − 4x + 5 nghịch biến trên khoảng nào?</p>
            <ul>
              {SAMPLE_OPTIONS.map((o, i) => (
                <li key={o} className="exam-option" aria-checked={i === 2}>
                  <b>{'ABCD'[i]}</b>
                  {o}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <Waves fill="var(--background)" />
      </section>

      <section className="landing-steps" aria-labelledby="steps-title">
        <h2 id="steps-title">Ba chặng bơi tới đích</h2>
        <div className="landing-steps-track">
          <svg viewBox="0 0 900 40" preserveAspectRatio="none" aria-hidden="true">
            <path
              d="M0 20 Q75 0 150 20 T300 20 T450 20 T600 20 T750 20 T900 20"
              fill="none"
              stroke="var(--input)"
              strokeWidth="3"
              strokeDasharray="2 9"
              strokeLinecap="round"
            />
          </svg>
          <ol>
            {STAGES.map((st) => (
              <li key={st.title} className="card-pearl landing-step">
                <Mascot size={96} pose={st.pose} />
                <p className="zone-tag">{st.zone}</p>
                <h3>{st.title}</h3>
                <p>{st.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <div className="landing-banners">
        <BannerSlider />
      </div>

      <section className="landing-cta" aria-labelledby="cta-title">
        <div className="ocean-bubbles" aria-hidden="true">
          {BUBBLES.map((b, i) => (
            <span
              key={i}
              style={{ left: b.left, width: b.size, height: b.size, animationDuration: b.duration, animationDelay: b.delay } as CSSProperties}
            />
          ))}
        </div>
        <div className="landing-cta-inner">
          <Mascot size={150} pose="jump" crown />
          <div className="card">
            <h2 id="cta-title">Sẵn sàng lặn xuống chưa?</h2>
            <p>Tạo tài khoản miễn phí và bắt đầu hải trình đầu tiên hôm nay.</p>
            <Link className="button" to="/register">Đăng ký miễn phí</Link>
          </div>
        </div>
      </section>
    </div>
  )
}
