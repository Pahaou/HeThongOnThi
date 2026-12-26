/**
 * Cảnh 3D của hero trang giới thiệu (chỉ nạp qua React.lazy, three nằm trong chunk riêng).
 * Vương quốc Cá Heo: mặt biển xanh ngọc, cá heo khối bơi vòng và nhấp nhô, vòng gợn sóng lan ra,
 * vài bong bóng và mảnh vỏ trôi. Trời là nền CSS phía sau canvas trong suốt.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { PerformanceMonitor } from '@react-three/drei'
import type { MotionValue } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { sceneDpr } from './scene-budget'

export interface SceneColors {
  water: string
  dolphin: string
  belly: string
}

interface Props {
  active: boolean
  mobile: boolean
  reducedMotion: boolean
  /** Tiến độ cuộn ra khỏi hero, 0..1 */
  scroll: MotionValue<number>
  colors: SceneColors
}

const SWIM_RADIUS = 1.6
const SWIM_SPEED = 0.35 // vòng/giây quy ra rad bên dưới

export default function HeroScene({ active, mobile, reducedMotion, scroll, colors }: Props) {
  // 0: đủ · 1: hạ dpr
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
      camera={{ fov: 40, position: [0, 2.4, 7] }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
    >
      <PerformanceMonitor
        onDecline={() => {
          if (performance.now() - activeSince.current > 1000) setDegrade((d) => Math.min(d + 1, 1))
        }}
      />
      <hemisphereLight args={['#fdf6ec', colors.water, 1.3]} />
      <directionalLight position={[-3, 6, 4]} intensity={1.4} />
      <Rig scroll={scroll} parallax={!reducedMotion}>
        <Water color={colors.water} />
        <Ripple animate={!reducedMotion} />
        <Dolphin colors={colors} animate={!reducedMotion} />
        <Bubbles animate={!reducedMotion} count={mobile ? 8 : 16} />
      </Rig>
    </Canvas>
  )
}

/** Cả cảnh nghiêng nhẹ theo chuột (±5°, đuổi mềm); camera nâng lên theo cuộn. */
function Rig({ scroll, parallax, children }: { scroll: MotionValue<number>; parallax: boolean; children: React.ReactNode }) {
  const group = useRef<THREE.Group>(null)
  const pointer = useRef({ x: 0, y: 0 })
  const { camera } = useThree()
  const MAX = (5 * Math.PI) / 180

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
    const up = parallax ? scroll.get() * 2 : 0 // reduced motion: không đổi góc theo cuộn
    camera.position.set(0, 2.4 + up, 7 - up * 0.5)
    camera.lookAt(0, -0.2, 0)
  })

  return <group ref={group}>{children}</group>
}

/** Mặt biển rộng, mờ dần về chân trời để hòa vào nền trời CSS */
function Water({ color }: { color: string }) {
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={-0.6}>
      <circleGeometry args={[14, 48]} />
      <meshStandardMaterial color={color} roughness={0.35} metalness={0.05} transparent opacity={0.92} />
    </mesh>
  )
}

/** Vòng gợn sóng trắng lan ra rồi tắt, lặp lại */
function Ripple({ animate }: { animate: boolean }) {
  const ref = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    const m = ref.current
    if (!m) return
    const t = animate ? (clock.elapsedTime % 3) / 3 : 0.5
    m.scale.setScalar(0.6 + t * 1.2)
    ;(m.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - t)
  })
  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2} position={[1.8, -0.58, -1.2]}>
      <ringGeometry args={[1.1, 1.35, 64]} />
      <meshBasicMaterial color="#ffffff" transparent opacity={0.5} />
    </mesh>
  )
}

/** Cá heo dựng từ khối cơ bản: thân con nhộng, mõm, vây lưng, vây ngực, đuôi; bơi vòng và nhấp nhô */
function Dolphin({ colors, animate }: { colors: SceneColors; animate: boolean }) {
  const ref = useRef<THREE.Group>(null)
  const tail = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    const g = ref.current
    if (!g) return
    const t = animate ? clock.elapsedTime * SWIM_SPEED : 0.6
    // Bơi ngược chiều kim đồng hồ quanh tâm, đầu luôn hướng theo đường đi
    g.position.set(Math.cos(t) * SWIM_RADIUS, -0.45 + Math.sin(t * 3) * 0.12, Math.sin(t) * SWIM_RADIUS * 0.6)
    g.rotation.y = -t + Math.PI
    g.rotation.z = Math.sin(t * 3) * 0.08
    if (tail.current) tail.current.rotation.y = animate ? Math.sin(clock.elapsedTime * 6) * 0.35 : 0
  })
  const skin = <meshStandardMaterial color={colors.dolphin} roughness={0.45} />
  return (
    <group ref={ref} scale={0.75}>
      {/* thân nằm dọc trục x, đầu ở +x */}
      <mesh rotation-z={Math.PI / 2}>
        <capsuleGeometry args={[0.42, 1.5, 8, 20]} />
        {skin}
      </mesh>
      <mesh position={[0, -0.18, 0]} rotation-z={Math.PI / 2} scale={[0.9, 1, 0.85]}>
        <capsuleGeometry args={[0.32, 1.2, 6, 16]} />
        <meshStandardMaterial color={colors.belly} roughness={0.5} />
      </mesh>
      <mesh position={[1.35, -0.05, 0]} rotation-z={-Math.PI / 2}>
        <coneGeometry args={[0.18, 0.5, 16]} />
        {skin}
      </mesh>
      <mesh position={[-0.1, 0.55, 0]} rotation-z={0.5}>
        <coneGeometry args={[0.16, 0.6, 4]} />
        {skin}
      </mesh>
      <mesh position={[0.35, -0.35, 0.38]} rotation={[0.9, 0, -0.6]}>
        <coneGeometry args={[0.1, 0.5, 4]} />
        {skin}
      </mesh>
      <group ref={tail} position={[-1.15, 0, 0]}>
        <mesh position={[-0.25, 0, 0.18]} rotation={[Math.PI / 2, 0, 0.9]}>
          <coneGeometry args={[0.14, 0.55, 4]} />
          {skin}
        </mesh>
        <mesh position={[-0.25, 0, -0.18]} rotation={[-Math.PI / 2, 0, 0.9]}>
          <coneGeometry args={[0.14, 0.55, 4]} />
          {skin}
        </mesh>
      </group>
      {/* mắt */}
      <mesh position={[0.95, 0.12, 0.3]}>
        <sphereGeometry args={[0.06, 12, 12]} />
        <meshBasicMaterial color="#0b2540" />
      </mesh>
      <mesh position={[0.95, 0.12, -0.3]}>
        <sphereGeometry args={[0.06, 12, 12]} />
        <meshBasicMaterial color="#0b2540" />
      </mesh>
    </group>
  )
}

/** Bong bóng nổi lên từ dưới mặt nước rồi quay lại đáy */
function Bubbles({ animate, count }: { animate: boolean; count: number }) {
  const ref = useRef<THREE.Group>(null)
  // Vị trí cố định theo chỉ số để mỗi lần vẽ không nhảy lung tung
  const seeds = Array.from({ length: count }, (_, i) => {
    const a = (i * 2.399) % (Math.PI * 2)
    const r = 1 + ((i * 37) % 30) / 10
    return { x: Math.cos(a) * r, z: Math.sin(a) * r * 0.6 - 0.5, phase: (i * 0.618) % 1, s: 0.05 + ((i * 13) % 5) / 100 }
  })
  useFrame(({ clock }) => {
    const g = ref.current
    if (!g) return
    g.children.forEach((c, i) => {
      const p = animate ? (clock.elapsedTime * 0.15 + seeds[i].phase) % 1 : seeds[i].phase
      c.position.y = -0.9 + p * 1.6
      c.scale.setScalar(seeds[i].s * (1 - p * 0.3))
    })
  })
  return (
    <group ref={ref}>
      {seeds.map((s, i) => (
        <mesh key={i} position={[s.x, -1, s.z]}>
          <sphereGeometry args={[1, 10, 10]} />
          <meshStandardMaterial color="#e6f7ff" transparent opacity={0.7} roughness={0.1} />
        </mesh>
      ))}
    </group>
  )
}
