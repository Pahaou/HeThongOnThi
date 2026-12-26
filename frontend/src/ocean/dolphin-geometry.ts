/** Lưới cá heo: thân + mỏ là MỘT mặt liền (nối các lát cắt elip dọc sống lưng), vây cắm sâu vào thân. */
import * as THREE from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const BACK = new THREE.Color('#2f93d6')
const BELLY = new THREE.Color('#f2f9ff')
const BLUSH = new THREE.Color('#ff9bb4')

// [x, nửa cao, nửa rộng, tâm y]
const STATIONS = [
  [-1.2, 0.03, 0.02, 0.0],
  [-1.05, 0.075, 0.048, 0.0],
  [-0.82, 0.11, 0.08, 0.0],
  [-0.55, 0.19, 0.15, 0.005],
  [-0.2, 0.3, 0.25, 0.01],
  [0.15, 0.37, 0.31, 0.01],
  [0.45, 0.36, 0.31, 0.01],
  [0.68, 0.33, 0.29, 0.015],
  [0.86, 0.27, 0.245, 0.025],
  [0.99, 0.155, 0.155, -0.035],
  [1.1, 0.093, 0.11, -0.07],
  [1.27, 0.072, 0.085, -0.08],
  [1.42, 0.05, 0.06, -0.082],
  [1.47, 0.004, 0.004, -0.082],
]

const curve = (i: number) => new THREE.CatmullRomCurve3(STATIONS.map((s) => new THREE.Vector3(s[0], s[i], 0)))
const CURVES = [curve(1), curve(2), curve(3)]

/** Lát cắt tại x (nội suy mượt giữa các trạm) */
export function sectionAt(x: number): [number, number, number] {
  return CURVES.map((c) => {
    let lo = 0
    let hi = 1
    for (let k = 0; k < 18; k++) {
      const mid = (lo + hi) / 2
      if (c.getPoint(mid).x < x) lo = mid
      else hi = mid
    }
    return c.getPoint(lo).y
  }) as [number, number, number]
}

const smooth = THREE.MathUtils.smoothstep

export function bodyGeometry() {
  const along = 90
  const around = 40
  const position: number[] = []
  const color: number[] = []
  const index: number[] = []
  const first = STATIONS[0][0]
  const span = STATIONS[STATIONS.length - 1][0] - first
  const c = new THREE.Color()
  for (let i = 0; i <= along; i++) {
    const x = first + (span * i) / along
    const [ry, rz, cy] = sectionAt(x)
    for (let j = 0; j <= around; j++) {
      const a = (j / around) * Math.PI * 2
      const up = Math.sin(a)
      const y = cy + up * ry
      const z = Math.cos(a) * rz
      position.push(x, y, z)
      // ranh giới lưng/bụng chạy từ mỏ xuống đuôi, chuyển mềm
      const line = -0.06 + 0.16 * smooth(x, 0.2, 1.1) - 0.35 * smooth(-x, 0.4, 1.0)
      c.copy(BELLY).lerp(BACK, smooth(up, line - 0.16, line + 0.16))
      c.multiplyScalar(1 - 0.22 * smooth(up, 0.55, 1))
      const cheek = 1 - smooth(Math.hypot(x - 0.66, (y + 0.13) * 1.3), 0.05, 0.14)
      c.lerp(BLUSH, cheek)
      color.push(c.r, c.g, c.b)
      if (i < along && j < around) {
        const k = i * (around + 1) + j
        index.push(k, k + around + 1, k + 1, k + 1, k + around + 1, k + around + 2)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

/** Vây dẹt bo tròn mép từ đường bao 2D */
function fin(draw: (s: THREE.Shape) => void, depth = 0.025) {
  const shape = new THREE.Shape()
  draw(shape)
  const extruded = new THREE.ExtrudeGeometry(shape, { depth, bevelThickness: 0.022, bevelSize: 0.022, bevelSegments: 3, curveSegments: 20 })
  extruded.translate(0, 0, -depth / 2)
  extruded.deleteAttribute('uv')
  extruded.deleteAttribute('normal')
  return mergeVertices(extruded)
}

/** Vây một màu lưng */
function finished(geometry: THREE.BufferGeometry) {
  geometry.computeVertexNormals()
  const count = geometry.getAttribute('position').count
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) BACK.toArray(colors, i * 3)
  return geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
}

export function finGeometries() {
  // vây lưng cong ra sau
  const dorsal = fin((s) => {
    s.moveTo(0.22, 0.26)
    s.quadraticCurveTo(0.02, 0.68, -0.34, 0.72)
    s.quadraticCurveTo(-0.17, 0.52, -0.22, 0.24)
  }, 0.035)
  // vây đuôi NẰM NGANG: vẽ trên mặt xy rồi xoay sang xz
  const fluke = fin((s) => {
    s.moveTo(-1.02, 0)
    s.quadraticCurveTo(-1.2, 0.14, -1.55, 0.5)
    s.quadraticCurveTo(-1.56, 0.2, -1.42, 0)
    s.quadraticCurveTo(-1.56, -0.2, -1.55, -0.5)
    s.quadraticCurveTo(-1.2, -0.14, -1.02, 0)
  })
  fluke.rotateX(Math.PI / 2)
  // hai vây ngực
  const pectoral = (side: number) => {
    const g = fin((s) => {
      s.moveTo(0.14, 0)
      s.quadraticCurveTo(0.0, -0.3, -0.3, -0.45)
      s.quadraticCurveTo(-0.2, -0.22, -0.16, 0)
    })
    g.rotateX(-side * 0.6)
    g.translate(0.36, -0.17, side * 0.22)
    return g
  }
  return [dorsal, fluke, pectoral(1), pectoral(-1)].map(finished)
}
