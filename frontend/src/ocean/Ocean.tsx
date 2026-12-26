/** Đại dương: một lớp nền duy nhất nằm ngoài router, đổi trang chỉ đổi độ sâu. */
import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { isExamTake, isWorking } from '../lib/routes'
import { createSea } from './sea'
import { useEffectsOn } from './settings'

const DolphinCanvas = lazy(() => import('./DolphinCanvas'))

/** 0 = sát mặt nước, 1 = đáy sâu */
function depthOf(path: string) {
  if (path === '/') return 0
  if (path === '/courses') return 0.35
  if (path.startsWith('/paths')) return 0.6
  if (/^\/courses\/[^/]+$/.test(path)) return 0.85
  return 0.3
}

/** Tải cảnh 3D lỗi hoặc máy không có WebGL: bỏ cá heo, giao diện vẫn chạy */
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? null : this.props.children
  }
}

export function Ocean() {
  const { pathname } = useLocation()
  const on = useEffectsOn()
  const exam = isExamTake(pathname)
  const calm = isWorking(pathname)
  const depth = depthOf(pathname)
  const canvas = useRef<HTMLCanvasElement>(null)
  const sea = useRef<ReturnType<typeof createSea> | null>(null)
  const [later, setLater] = useState(false)
  const [cheer, setCheer] = useState('')

  useEffect(() => {
    sea.current = createSea(canvas.current!, { still: !on, calm, depth })
    // cảnh 3D tải sau, để giao diện hiện trước
    const timer = window.setTimeout(() => setLater(true), 400)
    return () => {
      window.clearTimeout(timer)
      sea.current?.destroy()
      sea.current = null
    }
    // chỉ tạo một lần; thay đổi sau đó đi qua update()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    sea.current?.update({ still: !on, calm, depth })
    document.documentElement.classList.toggle('no-effects', !on)
  }, [on, calm, depth])

  useEffect(() => {
    let timer = 0
    const answer = (e: Event) => {
      setCheer((e as CustomEvent<boolean>).detail ? 'Giỏi quá! Đúng rồi 🎉' : 'Chưa đúng, không sao. Thử tiếp nhé!')
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setCheer(''), 2600)
    }
    // Nút bấm tỏa bong bóng; card khóa học nghiêng theo chuột
    const press = (e: PointerEvent) => {
      const button = (e.target as Element).closest('button, .button')
      if (button && !exam)
        window.dispatchEvent(new CustomEvent('hton:bubbles', { detail: { x: e.clientX, y: e.clientY, n: 5 } }))
    }
    let tilted: HTMLElement | null = null
    const tilt = (e: PointerEvent) => {
      const card = e.pointerType === 'mouse' ? (e.target as Element).closest<HTMLElement>('.course-card') : null
      if (tilted && tilted !== card) tilted.style.transform = ''
      tilted = card
      if (!card || document.documentElement.classList.contains('no-effects')) return
      const r = card.getBoundingClientRect()
      const x = (e.clientX - r.left) / r.width - 0.5
      const y = (e.clientY - r.top) / r.height - 0.5
      card.style.transform = `perspective(700px) rotateX(${-y * 6}deg) rotateY(${x * 7}deg) translateY(-4px)`
    }
    window.addEventListener('hton:answer', answer)
    window.addEventListener('pointerdown', press, { passive: true })
    window.addEventListener('pointermove', tilt, { passive: true })
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('hton:answer', answer)
      window.removeEventListener('pointerdown', press)
      window.removeEventListener('pointermove', tilt)
    }
  }, [exam])

  return (
    <>
      <div className="ocean" aria-hidden="true">
        <div className="ocean-water" style={{ transform: `translateY(${-depth * 66.6}%)` }} />
        <div className="ocean-rays" style={{ opacity: calm ? 0.25 : 1 - depth * 0.7 }} />
        <div className="ocean-haze" style={{ opacity: depth }} />
        <canvas ref={canvas} className="ocean-life" />
        {later && !exam && (
          <Boundary>
            <Suspense fallback={null}>
              <div className="ocean-dolphin">
                <DolphinCanvas still={!on} calm={calm} />
              </div>
            </Suspense>
          </Boundary>
        )}
      </div>
      <p className={cheer ? 'ocean-cheer show' : 'ocean-cheer'} role="status">
        {cheer}
      </p>
    </>
  )
}
