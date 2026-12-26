/** San hô, rong, hải quỳ: mỗi cây một đối tượng có lò xo riêng. Gốc ở (0,0), ngọn hướng lên (y âm). */
export type Kind = 'branch' | 'fan' | 'brain' | 'tube' | 'kelp' | 'anemone'

export interface Plant {
  kind: Kind
  /** vị trí ngang theo tỉ lệ bề rộng */
  u: number
  /** độ sâu trong dải cát: 0 = xa, 1 = gần */
  depth: number
  height: number
  color: string
  phase: number
  /** độ lệch ngọn (px) và vận tốc của lò xo */
  bend: number
  speed: number
  /** hải quỳ: 0 xòe, 1 co hết */
  retract: number
  seed: number[]
}

// Cứng (san hô) rung nhanh và nhỏ; mềm (rong) lắc chậm và rộng. c chọn để tắt hẳn sau 1–2 giây.
export const SPRING: Record<Kind, { k: number; c: number; gain: number; idle: number }> = {
  branch: { k: 190, c: 6, gain: 0.5, idle: 1.2 },
  fan: { k: 110, c: 5, gain: 0.8, idle: 2.5 },
  brain: { k: 260, c: 7, gain: 0.2, idle: 0 },
  tube: { k: 160, c: 6, gain: 0.5, idle: 1 },
  kelp: { k: 22, c: 3.4, gain: 1.5, idle: 11 },
  anemone: { k: 60, c: 5, gain: 0.8, idle: 4 },
}

const COLORS: Record<Kind, string[]> = {
  branch: ['#ff6f61', '#ff9f68', '#e8507a'],
  fan: ['#c95bd6', '#ff7a9c', '#f4a13a'],
  brain: ['#e9a23b', '#8fbf6a', '#d9769b'],
  tube: ['#7d6ee7', '#f2784b', '#2bb3a3'],
  kelp: ['#1f8f6a', '#2fa36b', '#157a70'],
  anemone: ['#ff8fb1', '#ffb057', '#9ad5f0'],
}

export const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647

export function makePlants(count: number): Plant[] {
  const rnd = random(20261226)
  const kinds: Kind[] = ['kelp', 'branch', 'anemone', 'fan', 'kelp', 'tube', 'brain', 'branch', 'kelp', 'fan']
  return Array.from({ length: count }, (_, i) => {
    const kind = kinds[i % kinds.length]
    const depth = rnd()
    const base = { branch: 130, fan: 140, brain: 55, tube: 100, kelp: 200, anemone: 70 }[kind]
    return {
      kind,
      // rải đều rồi xê dịch, để không cây nào chồng khít cây nào
      u: (i + 0.2 + rnd() * 0.6) / count,
      depth,
      height: base * (0.6 + depth * 0.45) * (0.8 + rnd() * 0.45),
      color: COLORS[kind][Math.floor(rnd() * 3)],
      phase: rnd() * 6.3,
      bend: 0,
      speed: 0,
      retract: 0,
      seed: Array.from({ length: 24 }, rnd),
    }
  }).sort((a, b) => a.depth - b.depth)
}

type Ctx = CanvasRenderingContext2D

/** Vẽ cây tại gốc (0,0); tip = độ lệch ngọn hiện tại (px). Càng lên cao càng lệch nhiều. */
export function drawPlant(c: Ctx, p: Plant, tip: number, t: number) {
  const H = p.height
  const sway = (y: number) => tip * Math.min(1.4, (y / H) ** 2)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.strokeStyle = p.color
  c.fillStyle = p.color

  if (p.kind === 'branch') {
    let i = 0
    const branch = (x: number, y: number, angle: number, len: number, width: number) => {
      const x2 = x + Math.sin(angle) * len
      const y2 = y - Math.cos(angle) * len
      c.lineWidth = width
      c.beginPath()
      c.moveTo(x + sway(y), y)
      c.lineTo(x2 + sway(y2), y2)
      c.stroke()
      if (width < 4) {
        c.fillStyle = 'rgba(255,240,225,.9)'
        c.beginPath()
        c.arc(x2 + sway(y2), y2, width * 0.55, 0, 7)
        c.fill()
        return
      }
      for (const side of [-1, 1]) {
        const r = p.seed[i++ % p.seed.length]
        branch(x2, y2, angle * 0.6 + side * (0.3 + r * 0.45), len * (0.68 + r * 0.2), width * 0.62)
      }
    }
    branch(0, 4, 0, H * 0.34, H * 0.11)
  } else if (p.kind === 'fan') {
    const ribs = 15
    const ends = Array.from({ length: ribs }, (_, i) => {
      const a = -1.25 + (i / (ribs - 1)) * 2.5
      const len = H * (0.8 + p.seed[i] * 0.2)
      return [Math.sin(a) * len * 0.75, -Math.cos(a) * len]
    })
    c.globalAlpha *= 0.45
    c.beginPath()
    c.moveTo(0, 0)
    for (const [x, y] of ends) c.lineTo(x + sway(y), y)
    c.closePath()
    c.fill()
    c.globalAlpha /= 0.45
    for (const [x, y] of ends) {
      c.lineWidth = 3
      c.beginPath()
      c.moveTo(0, 4)
      c.quadraticCurveTo(x * 0.3 + sway(y / 2), y * 0.6, x + sway(y), y)
      c.stroke()
    }
    for (const f of [0.45, 0.72]) {
      c.lineWidth = 1.5
      c.beginPath()
      ends.forEach(([x, y], i) => (i ? c.lineTo(x * f + sway(y * f), y * f) : c.moveTo(x * f + sway(y * f), y * f)))
      c.stroke()
    }
  } else if (p.kind === 'brain') {
    const w = H * 1.15
    c.beginPath()
    c.moveTo(-w, 6)
    c.bezierCurveTo(-w + sway(-H), -H * 1.25, w + sway(-H), -H * 1.25, w, 6)
    c.closePath()
    c.fill()
    c.strokeStyle = 'rgba(80,30,20,.35)'
    c.lineWidth = 3
    for (let row = 1; row <= 4; row++) {
      const y = -H * row * 0.2
      const half = w * Math.sqrt(1 - (row * 0.2) ** 2) * 0.82
      c.beginPath()
      for (let x = -half; x <= half; x += 4) c.lineTo(x + sway(y), y + Math.sin(x * 0.19 + row * 2 + p.phase) * 4.5)
      c.stroke()
    }
  } else if (p.kind === 'tube') {
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * H * 0.17
      const h = H * (0.45 + p.seed[i] * 0.55)
      const lean = (i - 2) * H * 0.05
      c.strokeStyle = p.color
      c.lineWidth = H * 0.14
      c.beginPath()
      c.moveTo(x, 6)
      c.quadraticCurveTo(x + sway(-h / 2), -h / 2, x + lean + sway(-h), -h)
      c.stroke()
      c.fillStyle = 'rgba(20,10,50,.55)'
      c.beginPath()
      c.ellipse(x + lean + sway(-h), -h, H * 0.055, H * 0.028, 0, 0, 7)
      c.fill()
    }
  } else if (p.kind === 'kelp') {
    for (let i = 0; i < 3; i++) {
      const h = H * (0.65 + p.seed[i] * 0.35)
      const x0 = (i - 1) * 14
      const point = (k: number) =>
        [x0 + sway(-h * k) + Math.sin(k * 5 - t * 1.3 + p.phase + i * 2) * 11 * k, -h * k + 6] as const
      const width = (k: number) => (1 - k) * 8 + 1.5
      c.beginPath()
      for (let s = 0; s <= 14; s++) {
        const [x, y] = point(s / 14)
        c.lineTo(x - width(s / 14), y)
      }
      for (let s = 14; s >= 0; s--) {
        const [x, y] = point(s / 14)
        c.lineTo(x + width(s / 14), y)
      }
      c.fill()
      for (let s = 3; s < 13; s += 3) {
        const [x, y] = point(s / 14)
        const side = s % 2 ? 1 : -1
        c.beginPath()
        c.ellipse(x + side * 12, y - 4, 13, 4.5, side * -0.6, 0, 7)
        c.fill()
      }
    }
  } else {
    const n = 16
    const reach = H * (1 - p.retract * 0.65)
    for (let i = 0; i < n; i++) {
      const a = -1.35 + (i / (n - 1)) * 2.7
      const len = reach * (0.75 + p.seed[i] * 0.35)
      const wave = Math.sin(t * 2 + i + p.phase) * 6 * (1 - p.retract)
      const x = Math.sin(a) * len * 0.8 + wave + sway(-len)
      const y = -Math.cos(a) * len - H * 0.12
      c.lineWidth = 6
      c.beginPath()
      c.moveTo(Math.sin(a) * H * 0.18, -H * 0.2)
      c.quadraticCurveTo(Math.sin(a) * len * 0.3, y * 0.9, x, y)
      c.stroke()
      c.fillStyle = '#fff3'
      c.beginPath()
      c.arc(x, y, 3.5, 0, 7)
      c.fill()
    }
    c.fillStyle = p.color
    c.beginPath()
    c.ellipse(0, -H * 0.1, H * 0.3, H * 0.22, 0, 0, 7)
    c.fill()
  }
}
