/**
 * Cảnh 3D của hero trang giới thiệu. Chỉ được nạp qua React.lazy (three nằm trong chunk riêng).
 * Phiếu trả lời kính mờ tô dần từng câu, 3 thẻ câu hỏi phía sau, vòng đồng hồ kim loại, bụi sáng.
 */
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Edges, Environment, Lightformer, MeshTransmissionMaterial, PerformanceMonitor, RoundedBox } from '@react-three/drei'
import type { MotionValue } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { particleCount, sceneDpr } from './scene-budget'

const ROWS = 6
const CHOICES = [1, 3, 0, 2, 1, 3] // đáp án được tô ở mỗi dòng (A=0..D=3)
const TILT = (15 * Math.PI) / 180
const PARALLAX = (6 * Math.PI) / 180

interface Props {
  active: boolean
  mobile: boolean
  reducedMotion: boolean
  /** Tiến độ cuộn ra khỏi hero, 0..1 */
  scroll: MotionValue<number>
  colors: { primary: string; ai: string }
}

export default function HeroScene({ active, mobile, reducedMotion, scroll, colors }: Props) {
  // 0: đủ hiệu ứng · 1: hạ dpr · 2: bỏ hạt · 3: kính đơn giản
  const [degrade, setDegrade] = useState(0)
  // Vài khung đầu sau khi vẽ lại (cuộn về hero, quay lại tab) chậm giả: không tính là máy yếu
  const activeSince = useRef(performance.now())
  useEffect(() => {
    if (active) activeSince.current = performance.now()
  }, [active])
  const [lo, hi] = sceneDpr(mobile)
  const nav = navigator as Navigator & { deviceMemory?: number }
  const particles =
    degrade >= 2
      ? 0
      : particleCount({ reducedMotion, mobile, cores: nav.hardwareConcurrency, memoryGb: nav.deviceMemory })

  return (
    <Canvas
      dpr={degrade >= 1 ? [lo, lo] : [lo, hi]}
      frameloop={active ? 'always' : 'never'}
      camera={{ fov: 35, position: [0, 1.1, 6.4] }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
    >
      <PerformanceMonitor
        onDecline={() => {
          if (performance.now() - activeSince.current > 1000) setDegrade((d) => Math.min(d + 1, 3))
        }}
      />
      <directionalLight position={[-4, 5, 4]} intensity={1.6} />
      <pointLight position={[1.5, 0.5, -2.5]} intensity={18} distance={8} color={colors.ai} />
      <Environment resolution={64} frames={1} environmentIntensity={0.35}>
        <Lightformer form="rect" intensity={2} position={[-3, 3, 2]} scale={[4, 2, 1]} />
        <Lightformer form="ring" intensity={1.5} color={colors.ai} position={[3, 1, -3]} scale={2} />
      </Environment>
      <Rig scroll={scroll} parallax={!reducedMotion}>
        <AnswerSheet colors={colors} simple={degrade >= 3} animate={!reducedMotion} />
        <QuestionCards simple={degrade >= 3} />
        <ClockRing spin={!reducedMotion} />
      </Rig>
      {particles > 0 && <Dust count={particles} colors={colors} />}
    </Canvas>
  )
}

/** Nhóm vật thể: nghiêng theo chuột (±6°, đuổi mềm) và camera lùi theo cuộn. */
function Rig({ scroll, parallax, children }: { scroll: MotionValue<number>; parallax: boolean; children: React.ReactNode }) {
  const group = useRef<THREE.Group>(null)
  const pointer = useRef({ x: 0, y: 0 })
  const { camera } = useThree()

  useEffect(() => {
    if (!parallax) return
    // Ghi vào ref, không setState mỗi lần di chuột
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
    const k = 1 - Math.exp(-dt * 6) // đuổi theo mục tiêu, không giật khi khung hình dài
    g.rotation.y += (pointer.current.x * PARALLAX - g.rotation.y) * k
    g.rotation.x += (pointer.current.y * PARALLAX * 0.6 - g.rotation.x) * k
    camera.position.z = 6.4 + (parallax ? scroll.get() * 1.6 : 0) // reduced motion: không lùi theo cuộn
    camera.lookAt(0.9, 0, 0)
  })

  return (
    <group ref={group} position={[0.9, 0, 0]}>
      {children}
    </group>
  )
}

function AnswerSheet({ colors, simple, animate }: { colors: { primary: string; ai: string }; simple: boolean; animate: boolean }) {
  const bubbles = useRef<THREE.Mesh[]>([])
  const lit = useMemo(() => new THREE.Color(colors.primary), [colors.primary])
  const idle = useMemo(() => new THREE.Color('#ffffff'), [])

  useFrame(({ clock }) => {
    // Tô lần lượt từng dòng rồi lặp lại; reduced motion: tô sẵn cả phiếu
    const filled = animate ? Math.floor(clock.elapsedTime / 0.7) % (ROWS + 2) : ROWS
    bubbles.current.forEach((m, i) => {
      if (!m) return
      const row = Math.floor(i / 4)
      const on = row < filled && CHOICES[row] === i % 4
      const mat = m.material as THREE.MeshStandardMaterial
      mat.emissive.copy(on ? lit : idle)
      mat.emissiveIntensity = on ? 1.4 : 0.04
      mat.opacity = on ? 1 : 0.35
    })
  })

  return (
    <group rotation={[0, 0, -TILT]}>
      <RoundedBox args={[1.9, 2.6, 0.06]} radius={0.06} smoothness={4}>
        {simple ? (
          <meshPhysicalMaterial transmission={0.9} roughness={0.3} thickness={0.2} transparent opacity={0.85} />
        ) : (
          <MeshTransmissionMaterial roughness={0.3} thickness={0.25} chromaticAberration={0.03} backside={false} />
        )}
        <Edges color="#ffffff" threshold={20} />
      </RoundedBox>
      {Array.from({ length: ROWS * 4 }, (_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            if (m) bubbles.current[i] = m
          }}
          position={[-0.45 + (i % 4) * 0.3, 0.95 - Math.floor(i / 4) * 0.36, 0.04]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <cylinderGeometry args={[0.09, 0.09, 0.012, 24]} />
          <meshStandardMaterial color="#ffffff" transparent />
        </mesh>
      ))}
    </group>
  )
}

function QuestionCards({ simple }: { simple: boolean }) {
  const cards: [number, number, number][] = [
    [-1.25, 0.55, -0.9],
    [1.3, 0.85, -1.5],
    [-0.4, -0.95, -2.1],
  ]
  return (
    <>
      {cards.map((p, i) => (
        <RoundedBox key={i} args={[1.3, 0.8, 0.04]} radius={0.05} position={p} rotation={[0, 0.25 - i * 0.2, 0.08 * (i - 1)]}>
          <meshPhysicalMaterial
            transmission={simple ? 0.8 : 0.95}
            roughness={0.35}
            thickness={0.1}
            transparent
            opacity={0.55}
          />
          <Edges color="#ffffff" threshold={20} />
        </RoundedBox>
      ))}
    </>
  )
}

function ClockRing({ spin }: { spin: boolean }) {
  const ring = useRef<THREE.Mesh>(null)
  useFrame((_, dt) => {
    if (spin && ring.current) ring.current.rotation.z -= dt * 0.12
  })
  return (
    <mesh ref={ring} position={[0.25, 0.15, -0.6]}>
      <torusGeometry args={[1.85, 0.035, 16, 120]} />
      <meshStandardMaterial metalness={0.9} roughness={0.4} color="#d9dde5" />
    </mesh>
  )
}

/** Bụi sáng: một lần vẽ bằng points, không tạo mesh cho từng hạt. */
function Dust({ count, colors }: { count: number; colors: { primary: string; ai: string } }) {
  const points = useRef<THREE.Points>(null)
  const geometry = useMemo(() => {
    const pos = new Float32Array(count * 3)
    const col = new Float32Array(count * 3)
    const a = new THREE.Color(colors.primary)
    const b = new THREE.Color(colors.ai)
    for (let i = 0; i < count; i++) {
      const r = 2.2 + Math.random() * 2.2
      const t = Math.random() * Math.PI * 2
      const y = (Math.random() - 0.5) * 3.2
      pos.set([0.9 + Math.cos(t) * r, y, Math.sin(t) * r - 1], i * 3)
      ;(i % 2 ? a : b).toArray(col, i * 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    return g
  }, [count, colors.primary, colors.ai])

  useEffect(() => () => geometry.dispose(), [geometry])
  useFrame((_, dt) => {
    if (points.current) points.current.rotation.y += dt * 0.02
  })

  return (
    <points ref={points} geometry={geometry}>
      <pointsMaterial size={0.025} vertexColors transparent opacity={0.8} depthWrite={false} />
    </points>
  )
}
