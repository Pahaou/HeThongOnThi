/** Cá heo đeo kính bơi trong vùng [data-dolphin-zone]; không có vùng thì bơi ở mép phải. */
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { sceneDpr } from './scene-budget'
import { bodyGeometry, finGeometries, sectionAt } from './dolphin-geometry'

interface Props {
  still: boolean
  calm: boolean
}

export default function DolphinCanvas({ still, calm }: Props) {
  const mobile = window.innerWidth <= 768
  return (
    <Canvas
      orthographic
      dpr={sceneDpr(mobile)}
      frameloop={still ? 'demand' : 'always'}
      camera={{ position: [0, 0, 1000], near: 1, far: 3000, zoom: 1 }}
      gl={{ antialias: true, alpha: true }}
      style={{ pointerEvents: 'none' }}
    >
      <hemisphereLight args={['#f0fbff', '#7fb4d8', 2]} />
      <directionalLight position={[2, 5, 4]} intensity={1.6} />
      <directionalLight position={[-3, 1, -4]} intensity={1.4} color="#8fe3ff" />
      <Dolphin still={still} calm={calm} />
    </Canvas>
  )
}

/** Da ướt: bóng nhẹ, viền sáng, vân nắng chạy trên lưng */
function skin(time: { value: number }) {
  const material = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: '#5f9fc4', side: THREE.DoubleSide })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time
    shader.vertexShader = 'varying vec3 vBody;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBody = position;')
    shader.fragmentShader =
      'uniform float uTime;\nvarying vec3 vBody;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `float rim = pow(1.0 - abs(normal.z), 3.0);
         float c = sin(vBody.x * 13.0 + uTime * 1.6 + sin(vBody.z * 9.0 + uTime)) * sin(vBody.z * 15.0 + vBody.x * 6.0 - uTime * 1.3);
         outgoingLight += vec3(0.3, 0.65, 0.95) * rim * 0.55 + vec3(0.7, 0.95, 1.0) * smoothstep(0.55, 1.0, c) * smoothstep(0.05, 0.3, vBody.y) * 0.22;
         #include <opaque_fragment>`,
      )
  }
  return material
}

const emit = (x: number, y: number, n: number) => window.dispatchEvent(new CustomEvent('hton:bubbles', { detail: { x, y, n } }))

function Dolphin({ still, calm }: Props) {
  const root = useRef<THREE.Group>(null)
  const eyes = useRef<THREE.Group>(null)
  const pupils = useRef<THREE.Group[]>([])
  const lensMaterial = useRef<THREE.MeshBasicMaterial>(null)
  const invalidate = useThree((s) => s.invalidate)
  const time = useMemo(() => ({ value: 0 }), [])
  const material = useMemo(() => skin(time), [time])
  const parts = useMemo(() => [bodyGeometry(), ...finGeometries()].map((g) => ({ g, rest: Float32Array.from(g.getAttribute('position').array) })), [])
  const smile = useMemo(
    () =>
      [1, -1].map((side) => {
        const pts = [0.9, 1.0, 1.12, 1.27, 1.4].map((x, i) => {
          const [ry, rz, cy] = sectionAt(x)
          const drop = [0.05, 0.3, 0.3, 0.22, 0.12][i]
          return new THREE.Vector3(x, cy - ry * drop, side * rz * Math.cos(Math.asin(drop)) * 1.02)
        })
        return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, 0.008, 6)
      }),
    [],
  )
  // cầu kính vòng qua trán
  const bridge = useMemo(() => {
    const [ry, rz] = sectionAt(0.78)
    const pts = [
      new THREE.Vector3(0.8, 0.14, rz + 0.01),
      new THREE.Vector3(0.82, ry + 0.035, 0.1),
      new THREE.Vector3(0.82, ry + 0.045, 0),
      new THREE.Vector3(0.82, ry + 0.035, -0.1),
      new THREE.Vector3(0.8, 0.14, -rz - 0.01),
    ]
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, 0.014, 8)
  }, [])

  const state = useRef({
    x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, placed: false,
    yaw: 0, pitch: 0, phase: 0, retarget: 0, scale: 100,
    flip: -1, shake: -1, hop: -1, nextFlip: 25, blink: 2, bubble: 6,
    mouseX: -1, mouseY: -1, mouseAt: 0, left: 0, top: 0, hover: false, zone: null as Element | null, look: 0, shine: 0,
  })

  useEffect(() => {
    const s = state.current
    const move = (e: PointerEvent) => {
      s.mouseX = e.clientX - s.left
      s.mouseY = e.clientY - s.top
      s.mouseAt = performance.now()
    }
    const down = (e: PointerEvent) => {
      move(e)
      if (still || !s.hover || (e.target as Element).closest('a,button,input,select,textarea,label')) return
      s.flip = 0
      emit(e.clientX, e.clientY, 14)
    }
    const answer = (e: Event) => {
      if ((e as CustomEvent<boolean>).detail) {
        s.hop = 0
        s.flip = 0
        emit(s.x + s.left, s.y + s.top, 18)
      } else s.shake = 0
    }
    const redraw = () => invalidate()
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('pointerdown', down, { passive: true })
    window.addEventListener('hton:answer', answer)
    window.addEventListener('resize', redraw)
    // chế độ đứng yên: vẽ lại khi trang (và vùng cá heo) đổi
    const late = still ? window.setInterval(redraw, 600) : 0
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerdown', down)
      window.removeEventListener('hton:answer', answer)
      window.removeEventListener('resize', redraw)
      window.clearInterval(late)
    }
  }, [still, invalidate])

  useFrame(({ size, gl }, delta) => {
    const g = root.current
    if (!g) return
    const s = state.current
    const dt = still ? 0 : Math.min(delta, 0.05) * (calm ? 0.3 : 1)
    time.value += dt
    const t = time.value

    if (!s.zone?.isConnected) s.zone = document.querySelector('[data-dolphin-zone]')
    // mọi tọa độ tính trong khung biển (cạnh menu), không theo cửa sổ
    const frame = gl.domElement.getBoundingClientRect()
    s.left = frame.left
    s.top = frame.top
    const box = s.zone?.getBoundingClientRect()
    const rect = box && { left: box.left - s.left, top: box.top - s.top, width: box.width, height: box.height }
    const zone =
      rect && rect.width > 120 && rect.top + rect.height > 60 && rect.top < size.height - 60
        ? rect
        : { left: size.width * 0.72, top: size.height * 0.5, width: size.width * 0.26, height: size.height * 0.34 }
    const inZone = zone === rect
    // thân dài ~3 đơn vị, cao ~1,4
    const scale = Math.max(34, Math.min(zone.width / 4, zone.height / 2.1, inZone ? 260 : 70))
    s.scale += (scale - s.scale) * (s.placed ? Math.min(1, dt * 4) : 1)
    const halfW = s.scale * 1.6
    const halfH = s.scale * 0.8
    const minX = zone.left + Math.min(halfW, zone.width / 2)
    const maxX = zone.left + zone.width - Math.min(halfW, zone.width / 2)
    const minY = zone.top + Math.min(halfH, zone.height / 2)
    const maxY = zone.top + zone.height - Math.min(halfH, zone.height / 2)
    const clamp = THREE.MathUtils.clamp
    if (!s.placed) {
      s.x = s.tx = (minX + maxX) / 2
      s.y = s.ty = (minY + maxY) / 2
      s.placed = true
    }

    const curious = s.mouseX >= 0 && performance.now() - s.mouseAt > 2500 && performance.now() - s.mouseAt < 12000
    s.retarget -= dt
    if (curious) {
      // chuột đứng yên: tò mò bơi lại gần, vẫn trong vùng của mình
      s.tx = s.mouseX - Math.sign(s.mouseX - s.x || 1) * halfW * 0.9
      s.ty = s.mouseY
    } else if (s.retarget <= 0) {
      s.retarget = 3 + Math.random() * 4
      s.tx = minX + Math.random() * (maxX - minX)
      s.ty = minY + Math.random() * (maxY - minY)
    }
    s.tx = clamp(s.tx, minX, maxX)
    s.ty = clamp(s.ty, minY, maxY)

    // lái mềm: vận tốc đuổi theo mục tiêu nên quỹ đạo cong, không quay đầu tức thì
    const ease = Math.min(1, dt * 0.9)
    s.vx += ((s.tx - s.x) * 0.55 - s.vx) * ease
    s.vy += ((s.ty - s.y) * 0.55 - s.vy) * ease
    s.x += s.vx * dt
    s.y += s.vy * dt
    s.x += (clamp(s.x, minX, maxX) - s.x) * Math.min(1, dt * 5)
    s.y += (clamp(s.y, minY, maxY) - s.y) * Math.min(1, dt * 5)
    const speed = Math.hypot(s.vx, s.vy) / s.scale

    if (Math.abs(s.vx) > 12) s.look = s.vx < 0 ? Math.PI : 0
    const turn = s.look - s.yaw
    s.yaw += turn * Math.min(1, dt * 2.2)
    const dir = Math.cos(s.yaw) >= 0 ? 1 : -1

    // xen kẽ đập đuôi và lướt
    const kick = 0.35 + 0.65 * Math.max(0, Math.sin(t * 0.55))
    s.phase += dt * (3.2 + Math.min(speed, 2) * 4)
    const amp = 0.24 * (0.45 + Math.min(speed, 1)) * kick

    s.nextFlip -= dt
    if (s.nextFlip < 0) {
      s.nextFlip = 30 + Math.random() * 25
      if (!calm) s.flip = 0
    }
    let spin = 0
    if (s.flip >= 0) {
      s.flip += dt / 1.2
      spin = THREE.MathUtils.smootherstep(Math.min(1, s.flip), 0, 1) * Math.PI * 2
      if (s.flip >= 1) s.flip = -1
    }
    let hop = 0
    if (s.hop >= 0) {
      s.hop += dt / 1.2
      hop = Math.sin(Math.PI * Math.min(1, s.hop)) * s.scale * 0.7
      if (s.hop >= 1) s.hop = -1
    }
    let shake = 0
    if (s.shake >= 0) {
      s.shake += dt / 1.3
      shake = Math.sin(s.shake * Math.PI * 6) * 0.3 * (1 - s.shake)
      if (s.shake >= 1) s.shake = -1
    }

    s.hover = Math.hypot((s.mouseX - s.x) / 1.6, s.mouseY - s.y) < s.scale * 0.75
    const toward = Math.atan2(s.y - s.mouseY, Math.abs(s.mouseX - s.x) + 1)
    const aim = s.mouseX >= 0 && !still ? clamp(toward, -0.3, 0.3) * 0.5 : 0
    const pitch = clamp(Math.atan2(-s.vy, Math.abs(s.vx) + s.scale * 0.6), -0.55, 0.55) + aim + (s.hover ? 0.14 : 0)
    s.pitch += (pitch - s.pitch) * Math.min(1, dt * 4)

    g.position.set(s.x - size.width / 2, size.height / 2 - s.y + hop + Math.sin(t * 1.4) * s.scale * 0.04, 0)
    g.scale.setScalar(s.scale)
    // hơi nghiêng về người xem để thấy vây đuôi nằm ngang và cả hai mắt kính
    g.rotation.set(0.32 + clamp(turn, -1, 1) * 0.3, s.yaw - 0.42 * dir + shake, 0)
    g.children[0].rotation.z = s.pitch + spin

    // sóng uốn lên xuống từ thân ra đuôi, biên độ tăng dần, đầu gần như đứng yên
    for (const { g: geometry, rest } of parts) {
      const position = geometry.getAttribute('position') as THREE.BufferAttribute
      const array = position.array as Float32Array
      for (let i = 0; i < array.length; i += 3) {
        const x = rest[i]
        const k = Math.max(0, (0.45 - x) / 1.9)
        array[i + 1] = rest[i + 1] + amp * k * k * Math.sin(s.phase + x * 2.1) * 1.4
      }
      position.needsUpdate = true
      geometry.computeVertexNormals()
    }

    // mắt nhìn theo chuột, chớp ngẫu nhiên
    s.blink -= dt
    if (s.blink < -0.16) s.blink = 1.5 + Math.random() * 4
    if (eyes.current) eyes.current.children.forEach((eye) => (eye.scale.y = s.blink < 0 ? 0.12 : 1))
    const lx = s.mouseX < 0 ? 0 : clamp(((s.mouseX - s.x) * dir) / 300, -1, 1)
    const ly = s.mouseY < 0 ? 0 : clamp((s.y - s.mouseY) / 300, -1, 1)
    for (const p of pupils.current) p.position.set(lx * 0.018, ly * 0.018, 0.004)
    s.shine += ((s.hover ? 1 : 0) - s.shine) * Math.min(1, dt * 8)
    if (lensMaterial.current) lensMaterial.current.opacity = 0.14 + s.shine * (0.25 + 0.2 * Math.sin(t * 9))

    s.bubble -= dt
    if (s.bubble < 0) {
      s.bubble = 5 + Math.random() * 8
      if (!calm) emit(s.left + s.x + dir * s.scale * 1.3, s.top + s.y, 4)
    }
  })

  const rz = sectionAt(0.76)[1]
  const eyeZ = rz + 0.006
  return (
    <group ref={root}>
      <group>
        {parts.map(({ g }, i) => (
          <mesh key={i} geometry={g} material={material} frustumCulled={false} />
        ))}
        {smile.map((g, i) => (
          <mesh key={i} geometry={g}>
            <meshBasicMaterial color="#155a8a" />
          </mesh>
        ))}
        <group ref={eyes}>
          {[1, -1].map((side, i) => (
            <group key={side} position={[0.76, 0.075, side * eyeZ]} rotation-y={side > 0 ? 0 : Math.PI}>
              <mesh>
                <circleGeometry args={[0.1, 32]} />
                <meshBasicMaterial color="#ffffff" />
              </mesh>
              <group ref={(el) => void (el && (pupils.current[i] = el))}>
                <mesh position-z={0.002}>
                  <circleGeometry args={[0.068, 28]} />
                  <meshBasicMaterial color="#0b2540" />
                </mesh>
                <mesh position={[0.024, 0.025, 0.004]}>
                  <circleGeometry args={[0.025, 14]} />
                  <meshBasicMaterial color="#ffffff" />
                </mesh>
              </group>
            </group>
          ))}
        </group>
        {[1, -1].map((side) => (
          <group key={side} position={[0.76, 0.075, side * (rz + 0.035)]}>
            <mesh>
              <torusGeometry args={[0.152, 0.028, 14, 48]} />
              <meshPhongMaterial color="#16263d" shininess={120} specular="#ffffff" />
            </mesh>
            <mesh>
              <circleGeometry args={[0.14, 36]} />
              <meshBasicMaterial ref={side > 0 ? lensMaterial : undefined} color="#dff6ff" transparent opacity={0.14} depthWrite={false} side={THREE.DoubleSide} />
            </mesh>
          </group>
        ))}
        <mesh geometry={bridge}>
          <meshPhongMaterial color="#16263d" shininess={120} />
        </mesh>
        {/* gọng kính ra sau */}
        {[1, -1].map((side) => (
          <mesh key={side} position={[0.55, 0.1, side * (rz + 0.03)]} rotation-z={-0.08}>
            <boxGeometry args={[0.2, 0.018, 0.012]} />
            <meshPhongMaterial color="#16263d" />
          </mesh>
        ))}
      </group>
    </group>
  )
}
