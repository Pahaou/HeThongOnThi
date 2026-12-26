/**
 * Cảnh 3D trang chủ theo bản thiết kế Vương quốc Cá Heo (chỉ nạp qua React.lazy, three nằm trong chunk riêng):
 * trời bình minh, mặt trời, mặt biển gợn, cá heo nhảy vòng cung bắn vòng sóng, bên dưới bong bóng, đàn cá
 * và đáy cát. Cuộn trang thì camera lặn xuống.
 */
import { Canvas, useFrame } from '@react-three/fiber'
import type { MotionValue } from 'motion/react'
import { useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { sceneDpr } from './scene-budget'

export interface SceneColors {
  sky: string
  sun: string
  water: string
  dolphin: string
  belly: string
  ink: string
  coral: string
  sand: string
  depth: [string, string, string, string]
}

interface Props {
  active: boolean
  mobile: boolean
  reducedMotion: boolean
  /** 0 = mặt nước, 1 = đã lặn sâu */
  scroll: MotionValue<number>
  colors: SceneColors
}

const CYCLE = 4.6
const LEAP = 0.45
const X = 2.2
const H = 1.7
const DIVE = 5

export default function HeroScene({ active, mobile, reducedMotion, scroll, colors }: Props) {
  const [ready, setReady] = useState(false)
  return (
    <div aria-hidden="true" className="landing-hero-scene" data-scene-ready={ready || undefined}>
      <Canvas
        dpr={sceneDpr(mobile)}
        frameloop={reducedMotion ? 'demand' : active ? 'always' : 'never'}
        camera={{ fov: 40, position: [0, 1.5, 7.2], near: 0.1, far: 60 }}
        gl={{ antialias: !mobile, powerPreference: 'high-performance' }}
        onCreated={() => setReady(true)}
      >
        <fog attach="fog" args={[colors.sky, 10, 34]} />
        <hemisphereLight args={[colors.sky, colors.depth[3], 1.5]} />
        <directionalLight color={colors.sun} intensity={2.4} position={[-6, 4, -6]} />
        <directionalLight color="#ffffff" intensity={0.9} position={[4, 6, 6]} />
        <mesh position={[-5.5, 2.1, -20]}>
          <circleGeometry args={[2.1, 40]} />
          <meshBasicMaterial color={colors.sun} fog={false} />
        </mesh>
        <Rig scroll={scroll} colors={colors} mobile={mobile} still={reducedMotion} />
        <Water color={colors.water} mobile={mobile} still={reducedMotion} />
        <Dolphin colors={colors} still={reducedMotion} />
        <Deep colors={colors} mobile={mobile} still={reducedMotion} />
      </Canvas>
    </div>
  )
}

/** Camera lặn theo cuộn (làm mượt), nền và sương đổi màu từ trời xuống các tầng sâu */
function Rig({ scroll, colors, mobile, still }: { scroll: MotionValue<number>; colors: SceneColors; mobile: boolean; still: boolean }) {
  const stops = useMemo(() => [colors.sky, ...colors.depth].map((c) => new THREE.Color(c)), [colors])
  const bg = useMemo(() => new THREE.Color(colors.sky), [colors.sky])
  const depth = useRef(0)
  useFrame(({ camera, scene }, dt) => {
    const target = still ? 0 : THREE.MathUtils.clamp(scroll.get(), 0, 1)
    depth.current += (target - depth.current) * (1 - Math.exp(-6 * Math.min(dt, 0.05)))
    const u = depth.current
    camera.position.set(0, 1.5 - u * DIVE, mobile ? 9.5 : 7.2)
    camera.lookAt(0, 0.5 - u * 4.4, 0)
    const f = u * (stops.length - 1)
    const i = Math.min(Math.floor(f), stops.length - 2)
    bg.copy(stops[i]).lerp(stops[i + 1], f - i)
    scene.background = bg
    scene.fog?.color.copy(bg)
  })
  return null
}

function Water({ color, mobile, still }: { color: string; mobile: boolean; still: boolean }) {
  const ref = useRef<THREE.Mesh>(null)
  const drawn = useRef(false)
  const seg = mobile ? 28 : 56
  useFrame(({ clock }) => {
    const mesh = ref.current
    if (!mesh || (still && drawn.current)) return
    drawn.current = true
    const t = still ? 0 : clock.elapsedTime
    const pos = mesh.geometry.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      pos.setZ(i, Math.sin(pos.getX(i) * 0.7 + t * 0.9) * 0.11 + Math.cos(pos.getY(i) * 0.9 + t * 1.2) * 0.07)
    }
    pos.needsUpdate = true
    mesh.geometry.computeVertexNormals()
  })
  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[44, 36, seg, seg]} />
      <meshStandardMaterial color={color} roughness={0.4} metalness={0.05} transparent opacity={0.86} side={THREE.DoubleSide} flatShading />
    </mesh>
  )
}

/** Cá heo: 45% chu kỳ nhảy vòng cung trên mặt nước, còn lại bơi ngược về dưới nước; vòng sóng lúc lao lên và lúc rơi xuống */
function Dolphin({ colors, still }: { colors: SceneColors; still: boolean }) {
  const body = useRef<THREE.Group>(null)
  const ringUp = useRef<THREE.Mesh>(null)
  const ringDown = useRef<THREE.Mesh>(null)
  useFrame(({ clock }) => {
    const g = body.current
    if (!g) return
    if (still) {
      g.position.set(0, 0.22, 0)
      g.rotation.set(0, 0, 0.12)
      return
    }
    const p = (clock.elapsedTime % CYCLE) / CYCLE
    if (p < LEAP) {
      const e = p / LEAP
      g.position.set(THREE.MathUtils.lerp(-X, X, e), Math.sin(Math.PI * e) * H - 0.35, 0)
      g.rotation.set(0, 0, Math.atan((Math.cos(Math.PI * e) * H * Math.PI) / (X * 2)))
    } else {
      const e = (p - LEAP) / 0.55
      g.position.set(THREE.MathUtils.lerp(X, -X, e), -0.9 - Math.sin(Math.PI * e) * 0.5, -0.6 * Math.sin(Math.PI * e))
      g.rotation.set(0, Math.PI, Math.sin(e * Math.PI * 4) * 0.06)
    }
    const splash = (ring: THREE.Mesh | null, start: number) => {
      if (!ring) return
      const k = (p - start) / 0.3
      ring.visible = k > 0 && k < 1
      if (!ring.visible) return
      ring.scale.setScalar(0.6 + k * 3.2)
      ;(ring.material as THREE.MeshBasicMaterial).opacity = 0.75 * (1 - k)
    }
    splash(ringUp.current, 0.03)
    splash(ringDown.current, 0.42)
  })
  const skin = <meshStandardMaterial color={colors.dolphin} roughness={1} metalness={0} />
  return (
    <>
      <group ref={body}>
        <mesh rotation-z={Math.PI / 2}>
          <capsuleGeometry args={[0.33, 0.95, 8, 18]} />
          {skin}
        </mesh>
        <mesh rotation-z={Math.PI / 2} position={[0.08, -0.09, 0]} scale={[0.92, 0.92, 0.86]}>
          <capsuleGeometry args={[0.31, 0.85, 8, 18]} />
          <meshStandardMaterial color={colors.belly} roughness={1} metalness={0} />
        </mesh>
        {/* mõm, đuôi */}
        <mesh rotation-z={-Math.PI / 2} position={[0.98, -0.04, 0]}>
          <coneGeometry args={[0.13, 0.5, 14]} />
          {skin}
        </mesh>
        <mesh rotation-z={Math.PI / 2} position={[-0.92, 0, 0]}>
          <coneGeometry args={[0.24, 0.7, 14]} />
          {skin}
        </mesh>
        {/* hai thùy đuôi, vây lưng */}
        {[-1, 1].map((s) => (
          <mesh key={s} rotation-x={(s * Math.PI) / 2} rotation-z={0.5} position={[-1.3, 0, s * 0.17]} scale={[1, 1, 0.28]}>
            <coneGeometry args={[0.17, 0.42, 4]} />
            {skin}
          </mesh>
        ))}
        <mesh position={[-0.12, 0.42, 0]} rotation-z={0.55} scale={[1, 1, 0.28]}>
          <coneGeometry args={[0.16, 0.42, 4]} />
          {skin}
        </mesh>
        {/* vây ngực, mắt */}
        {[-1, 1].map((s) => (
          <group key={s}>
            <mesh position={[0.3, -0.22, s * 0.3]} rotation-x={s * 1.1} rotation-z={0.5} scale={[1, 1, 0.3]}>
              <coneGeometry args={[0.1, 0.34, 4]} />
              {skin}
            </mesh>
            <mesh position={[0.66, 0.08, s * 0.25]}>
              <sphereGeometry args={[0.045, 10, 10]} />
              <meshStandardMaterial color={colors.ink} roughness={0.3} />
            </mesh>
          </group>
        ))}
      </group>
      {[ringUp, ringDown].map((ref, i) => (
        <mesh key={i} ref={ref} visible={false} rotation-x={-Math.PI / 2} position={[(i ? 1 : -1) * 1.91, 0.14, 0]}>
          <ringGeometry args={[0.42, 0.5, 40]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.7} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
      ))}
    </>
  )
}

/** Dưới nước: bong bóng nổi lên, đàn cá bơi vòng, đáy cát */
function Deep({ colors, mobile, still }: { colors: SceneColors; mobile: boolean; still: boolean }) {
  const bubbles = useRef<THREE.Group>(null)
  const fish = useRef<THREE.Group>(null)
  const nBubbles = mobile ? 6 : 14
  const nFish = mobile ? 5 : 12
  // giả ngẫu nhiên cố định để mỗi lần vẽ như nhau
  const seed = useMemo(() => Array.from({ length: 16 }, (_, i) => (((Math.sin(i * 12.9898) * 43758.5453) % 1) + 1) % 1), [])
  useFrame(({ clock }) => {
    const t = still ? 0 : clock.elapsedTime
    bubbles.current?.children.forEach((b, i) => {
      const r = seed[i] ?? 0.5
      b.position.y = -5.2 + ((t * (0.35 + r * 0.4) + r * 5) % 5)
      b.position.x = (r - 0.5) * 9 + Math.sin(t + i) * 0.12
    })
    fish.current?.children.forEach((f, i) => {
      const r = seed[i] ?? 0.5
      const a = t * (0.18 + r * 0.12) + i * 0.7
      const rad = 3.2 + r * 2.2
      f.position.set(Math.cos(a) * rad, -1.8 - r * 2.4 + Math.sin(t + i) * 0.1, Math.sin(a) * rad * 0.5 - 1.5)
      f.rotation.y = -a
    })
  })
  return (
    <>
      <group ref={bubbles}>
        {Array.from({ length: nBubbles }, (_, i) => (
          <mesh key={i} position={[0, -3, -1 - (seed[i] ?? 0.5) * 3]}>
            <sphereGeometry args={[0.05 + (seed[i] ?? 0.5) * 0.07, 10, 10]} />
            <meshStandardMaterial color="#ffffff" transparent opacity={0.45} roughness={0.2} />
          </mesh>
        ))}
      </group>
      <group ref={fish}>
        {Array.from({ length: nFish }, (_, i) => (
          <group key={i}>
            <mesh rotation-x={Math.PI / 2} scale={[0.6, 1, 1]}>
              <coneGeometry args={[0.09, 0.3, 8]} />
              <meshStandardMaterial color={i % 3 === 0 ? colors.sun : colors.coral} roughness={1} />
            </mesh>
          </group>
        ))}
      </group>
      <mesh rotation-x={-Math.PI / 2} position={[0, -6.4, 0]}>
        <planeGeometry args={[44, 36]} />
        <meshStandardMaterial color={colors.sand} roughness={1} />
      </mesh>
    </>
  )
}
