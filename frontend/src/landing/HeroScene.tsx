/**
 * Cảnh 3D của hero trang giới thiệu (chỉ nạp qua React.lazy, three nằm trong chunk riêng).
 * Bàn học nhìn từ trên xuống: phiếu trả lời in mực đỏ, bút chì 2B lần lượt tô từng câu,
 * đồng hồ bấm giờ, chồng sách màu môn. Chất liệu nhám kiểu đất sét, nền sáng như app.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, Environment, Lightformer, PerformanceMonitor } from '@react-three/drei'
import type { MotionValue } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { sceneDpr } from './scene-budget'

export interface SceneColors {
  primary: string
  graphite: string
  books: [string, string, string]
}

interface Props {
  active: boolean
  mobile: boolean
  reducedMotion: boolean
  /** Tiến độ cuộn ra khỏi hero, 0..1 */
  scroll: MotionValue<number>
  colors: SceneColors
}

// Phiếu: ảnh 512×720 px in lên mặt giấy rộng SHEET_W đơn vị
const TEX_W = 512
const TEX_H = 720
const SHEET_W = 1.9
const SHEET_H = (SHEET_W * TEX_H) / TEX_W
const ROWS = 10
const CHOICES = [1, 3, 0, 2, 1, 2, 0, 3, 1, 0] // đáp án được tô ở mỗi câu (A=0..D=3)
const bubblePx = (row: number, col: number) => [150 + col * 90, 150 + row * 54] as const
const toSheet = (px: number, py: number) => [(px / TEX_W - 0.5) * SHEET_W, (py / TEX_H - 0.5) * SHEET_H] as const
const STEP = 1.1 // giây cho mỗi câu: di chuyển, tô, nhấc bút
const PAUSE = 1.6 // dừng khi tô xong cả phiếu rồi làm lại

export default function HeroScene({ active, mobile, reducedMotion, scroll, colors }: Props) {
  // 0: đủ · 1: hạ dpr · 2: tắt bóng đổ động
  const [degrade, setDegrade] = useState(0)
  const [lo, hi] = sceneDpr(mobile)
  // Vài khung đầu sau khi vẽ lại chậm giả: không tính là máy yếu
  const activeSince = useRef(performance.now())
  useEffect(() => {
    if (active) activeSince.current = performance.now()
  }, [active])

  return (
    <Canvas
      dpr={degrade >= 1 ? [lo, lo] : [lo, hi]}
      frameloop={active ? 'always' : 'never'}
      camera={{ fov: 34, position: [0, 5, 5.8] }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
    >
      <PerformanceMonitor
        onDecline={() => {
          if (performance.now() - activeSince.current > 1000) setDegrade((d) => Math.min(d + 1, 2))
        }}
      />
      <hemisphereLight args={['#ffffff', '#c9d2e6', 1.1]} />
      <directionalLight position={[-3, 6, 3]} intensity={1.6} />
      <Environment resolution={64} frames={1} environmentIntensity={0.5}>
        <Lightformer form="rect" intensity={2} position={[-3, 4, 2]} scale={[5, 3, 1]} />
        <Lightformer form="rect" intensity={1} position={[4, 2, -2]} scale={[3, 2, 1]} />
      </Environment>
      <Rig scroll={scroll} parallax={!reducedMotion}>
        <AnswerSheet colors={colors} animate={!reducedMotion} />
        <Stopwatch color={colors.primary} spin={!reducedMotion} />
        <Books colors={colors.books} />
      </Rig>
      <ContactShadows
        position={[0, -0.001, 0]}
        opacity={0.35}
        scale={9}
        blur={2.4}
        far={2}
        resolution={512}
        frames={degrade >= 2 || reducedMotion ? 1 : Infinity}
      />
    </Canvas>
  )
}

/** Cả bàn nghiêng nhẹ theo chuột (±6°, đuổi mềm); camera lùi theo cuộn. */
function Rig({ scroll, parallax, children }: { scroll: MotionValue<number>; parallax: boolean; children: React.ReactNode }) {
  const group = useRef<THREE.Group>(null)
  const pointer = useRef({ x: 0, y: 0 })
  const { camera } = useThree()
  const MAX = (6 * Math.PI) / 180

  useEffect(() => {
    if (!parallax) return
    const onMove = (e: PointerEvent) => {
      pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1
      pointer.current.y = (e.clientY / window.innerHeight) * 2 - 1
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => window.removeEventListener('pointermove', onMove)
  }, [parallax])

  useFrame((_, dt) => {
    const g = group.current
    if (!g) return
    const k = 1 - Math.exp(-dt * 6)
    g.rotation.y += (pointer.current.x * MAX - g.rotation.y) * k
    g.rotation.x += (pointer.current.y * MAX * 0.5 - g.rotation.x) * k
    const back = parallax ? scroll.get() * 1.4 : 0 // reduced motion: không lùi theo cuộn
    camera.position.set(0, 5 + back * 0.6, 5.8 + back)
    camera.lookAt(0, 0, 0.15)
  })

  return <group ref={group}>{children}</group>
}

/** Mặt in của phiếu: vẽ bằng canvas, mực đỏ như phiếu thi thật. */
function useSheetTexture(ink: string) {
  return useMemo(() => {
    const c = document.createElement('canvas')
    c.width = TEX_W
    c.height = TEX_H
    const g = c.getContext('2d')!
    g.fillStyle = '#fffdf8'
    g.fillRect(0, 0, TEX_W, TEX_H)
    g.strokeStyle = ink
    g.fillStyle = ink
    g.lineWidth = 3
    g.strokeRect(24, 24, TEX_W - 48, TEX_H - 48)
    g.font = '900 30px Nunito, sans-serif'
    g.textAlign = 'center'
    g.fillText('PHIẾU TRẢ LỜI TRẮC NGHIỆM', TEX_W / 2, 78)
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(40, 104)
    g.lineTo(TEX_W - 40, 104)
    g.stroke()
    g.font = '800 20px Nunito, sans-serif'
    for (let r = 0; r < ROWS; r++) {
      const [, y] = bubblePx(r, 0)
      g.textAlign = 'right'
      g.fillText(String(r + 1), 96, y + 7)
      for (let col = 0; col < 4; col++) {
        const [x] = bubblePx(r, col)
        g.beginPath()
        g.arc(x, y, 17, 0, Math.PI * 2)
        g.stroke()
        g.textAlign = 'center'
        g.font = '700 15px Nunito, sans-serif'
        g.fillText('ABCD'[col], x, y + 5)
        g.font = '800 20px Nunito, sans-serif'
      }
    }
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
    return tex
  }, [ink])
}

function AnswerSheet({ colors, animate }: { colors: SceneColors; animate: boolean }) {
  const texture = useSheetTexture(colors.primary)
  useEffect(() => () => texture.dispose(), [texture])
  const marks = useRef<THREE.Mesh[]>([])
  const pencil = useRef<THREE.Group>(null)
  const targets = useMemo(() => CHOICES.map((col, r) => toSheet(...bubblePx(r, col))), [])

  useFrame(({ clock }) => {
    const cycle = ROWS * STEP + PAUSE
    const t = animate ? clock.elapsedTime % cycle : ROWS * STEP
    const row = Math.min(Math.floor(t / STEP), ROWS - 1)
    const phase = t >= ROWS * STEP ? 1 : (t % STEP) / STEP
    // Ô đã tô: các câu trước, và câu hiện tại khi đã tô được hơn nửa
    const filled = t >= ROWS * STEP ? ROWS : row + (phase > 0.62 ? 1 : 0)
    marks.current.forEach((m, i) => {
      if (m) m.visible = i < filled
    })
    const p = pencil.current
    if (!p) return
    const [tx, tz] = targets[row]
    const [px, pz] = row > 0 ? targets[row - 1] : [tx + 0.5, tz + 0.4]
    let x = tx
    let z = tz
    let lift = 0
    if (phase < 0.45) {
      // Di chuyển tới câu tiếp theo, nhấc bút lên giữa đường
      const e = 1 - (1 - phase / 0.45) ** 3
      x = px + (tx - px) * e
      z = pz + (tz - pz) * e
      lift = Math.sin(e * Math.PI) * 0.12
    } else if (phase < 0.85) {
      // Tô ô: ngòi chì đi vòng nhỏ trong ô
      const a = ((phase - 0.45) / 0.4) * Math.PI * 6
      x = tx + Math.cos(a) * 0.022
      z = tz + Math.sin(a) * 0.016
    } else {
      lift = ((phase - 0.85) / 0.15) * 0.06
    }
    p.position.set(x, 0.012 + lift, z)
  })

  return (
    <group position={[0.15, 0, 0.05]} rotation={[0, -0.12, 0]}>
      {/* Tờ giấy có độ dày, mặt trên in phiếu */}
      <mesh position={[0, 0.004, 0]}>
        <boxGeometry args={[SHEET_W, 0.008, SHEET_H]} />
        <meshStandardMaterial color="#fffdf8" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.0085, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[SHEET_W, SHEET_H]} />
        <meshStandardMaterial map={texture} roughness={0.85} />
      </mesh>
      {targets.map(([x, z], i) => (
        <mesh
          key={i}
          ref={(m) => {
            if (m) marks.current[i] = m
          }}
          position={[x, 0.0095, z]}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={false}
        >
          <circleGeometry args={[(15 / TEX_W) * SHEET_W, 24]} />
          <meshStandardMaterial color={colors.graphite} roughness={0.55} metalness={0.25} />
        </mesh>
      ))}
      <group ref={pencil}>
        <Pencil />
      </group>
    </group>
  )
}

/** Bút chì 2B lục giác, ngòi ở gốc toạ độ, nghiêng về phía người viết. */
function Pencil() {
  return (
    <group rotation={[0.55, 0, -0.5]}>
      <mesh position={[0, 0.03, 0]}>
        <coneGeometry args={[0.012, 0.06, 12]} />
        <meshStandardMaterial color="#2b3040" roughness={0.4} metalness={0.3} />
      </mesh>
      <mesh position={[0, 0.12, 0]}>
        <cylinderGeometry args={[0.045, 0.012, 0.12, 6]} />
        <meshStandardMaterial color="#e8c595" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.88, 0]}>
        <cylinderGeometry args={[0.052, 0.052, 1.4, 6]} />
        <meshStandardMaterial color="#f5b82e" roughness={0.6} />
      </mesh>
      <mesh position={[0, 1.64, 0]}>
        <cylinderGeometry args={[0.055, 0.055, 0.12, 24]} />
        <meshStandardMaterial color="#c8ccd4" roughness={0.35} metalness={0.8} />
      </mesh>
      <mesh position={[0, 1.76, 0]}>
        <cylinderGeometry args={[0.05, 0.05, 0.12, 24]} />
        <meshStandardMaterial color="#f08a9b" roughness={0.75} />
      </mesh>
    </group>
  )
}

function Stopwatch({ color, spin }: { color: string; spin: boolean }) {
  const hand = useRef<THREE.Mesh>(null)
  useFrame((_, dt) => {
    if (spin && hand.current) hand.current.rotation.z -= dt * 1.2
  })
  return (
    <group position={[-1.45, 0.5, -0.7]} rotation={[-0.35, 0.45, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.5, 0.5, 0.2, 48]} />
        <meshStandardMaterial color={color} roughness={0.55} />
      </mesh>
      <mesh position={[0, 0, 0.101]}>
        <circleGeometry args={[0.42, 48]} />
        <meshStandardMaterial color="#fffdf8" roughness={0.8} />
      </mesh>
      <mesh ref={hand} position={[0, 0, 0.106]}>
        <boxGeometry args={[0.025, 0.34, 0.01]} />
        <meshStandardMaterial color="#2b3040" />
      </mesh>
      <mesh position={[0, 0.6, 0]}>
        <cylinderGeometry args={[0.07, 0.07, 0.16, 16]} />
        <meshStandardMaterial color="#c8ccd4" roughness={0.35} metalness={0.8} />
      </mesh>
      <mesh position={[0, 0.7, 0]}>
        <cylinderGeometry args={[0.12, 0.12, 0.06, 24]} />
        <meshStandardMaterial color={color} roughness={0.55} />
      </mesh>
    </group>
  )
}

function Books({ colors }: { colors: [string, string, string] }) {
  const books: { size: [number, number, number]; y: number; rot: number }[] = [
    { size: [1.25, 0.2, 0.92], y: 0.1, rot: 0.05 },
    { size: [1.15, 0.18, 0.86], y: 0.29, rot: -0.12 },
    { size: [1.2, 0.2, 0.9], y: 0.48, rot: 0.08 },
  ]
  return (
    <group position={[1.6, 0, -0.9]} rotation={[0, -0.35, 0]}>
      {books.map((b, i) => (
        <group key={i} position={[0, b.y, 0]} rotation={[0, b.rot, 0]}>
          <mesh>
            <boxGeometry args={b.size} />
            <meshStandardMaterial color={colors[i]} roughness={0.65} />
          </mesh>
          {/* Khối giấy lòi ra ở mép trước, mỏng hơn bìa để thấy bìa trên/dưới */}
          <mesh position={[0.025, 0, 0]}>
            <boxGeometry args={[b.size[0] - 0.04, b.size[1] - 0.05, b.size[2] - 0.04]} />
            <meshStandardMaterial color="#f4efe2" roughness={0.9} />
          </mesh>
        </group>
      ))}
    </group>
  )
}
