/** Động cơ vẽ canvas 2D: đàn cá (boids), san hô lò xo, sinh vật đáy, bong bóng, thức ăn, gợn nước. */
import { SPECIES, SPRITE_H, SPRITE_W, sprite, type Species } from './creatures'
import { drawPlant, makePlants, random, SPRING, type Plant } from './plants'

export interface SeaOptions {
  /** Đứng yên (tắt hiệu ứng hoặc prefers-reduced-motion) */
  still: boolean
  /** Phòng thi: rất nhẹ, không cá */
  calm: boolean
  depth: number
}

interface Fish {
  species: Species
  layer: 0 | 1 | 2
  x: number
  y: number
  vx: number
  vy: number
  phase: number
}
interface Dot {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  life: number
}

const INTERACTIVE = 'a,button,input,select,textarea,label,summary,dialog,nav,.card,.course-card,.sheet,[role="button"]'

export function createSea(canvas: HTMLCanvasElement, options: SeaOptions) {
  const ctx = canvas.getContext('2d')!
  let { still, calm, depth } = options
  let w = 0
  let h = 0
  // góc trên trái của canvas trên màn hình: đổi tọa độ chuột sang tọa độ vẽ
  let left = 0
  let top = 0
  let sand = 0
  let frame = 0
  let last = 0
  let t = 0
  let slow = 0
  let samples = 0
  let plants: Plant[] = []
  let fish: Fish[] = []
  const rnd = random(7)
  const pointer = { x: -999, y: -999, vx: 0, vy: 0, moved: 0, parallax: 0 }
  const bubbles: Dot[] = []
  const food: Dot[] = []
  const dust: Dot[] = []
  const ripples: Dot[] = []
  const motes = Array.from({ length: 90 }, () => ({ u: rnd(), v: rnd(), r: 0.6 + rnd() * 1.6, s: 0.3 + rnd() }))
  const shells = [0.14, 0.63].map((u) => ({ u, open: 0 }))
  const stars = [0.38, 0.86].map((u, i) => ({ u, curl: 0, color: i ? '#ff8a3d' : '#e8506a' }))
  const crabs = [0.27, 0.74].map((u, i) => ({ u, x: 0, v: 0, dir: i ? -1 : 1 }))

  /** Mặt cát gợn nhẹ, là chỗ cắm gốc */
  const ground = (x: number, d: number) => h - sand * (1 - d * 0.6) + Math.sin(x * 0.011) * 9

  function populate() {
    const small = w < 700
    plants = makePlants(Math.min(48, Math.max(7, Math.round(w / (small ? 55 : 95)))))
    const scale = Math.min(1.8, Math.max(1, w / 1600))
    const count: Record<Species, number> = small
      ? { clown: 3, tang: 2, butterfly: 2, silver: 14 }
      : { clown: Math.round(6 * scale), tang: Math.round(5 * scale), butterfly: Math.round(5 * scale), silver: Math.round(30 * scale) }
    fish = SPECIES.flatMap((species, s) =>
      Array.from({ length: count[species] }, (_, i): Fish => ({
        species,
        layer: (i % 3) as 0 | 1 | 2,
        x: ((s + 0.5) / 4) * w + rnd() * 120 - 60,
        y: h * (0.2 + rnd() * 0.5),
        vx: (s % 2 ? -1 : 1) * 40,
        vy: rnd() * 20 - 10,
        phase: rnd() * 6,
      })),
    ).sort((a, b) => b.layer - a.layer)
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const box = canvas.getBoundingClientRect()
    ;({ left, top, width: w, height: h } = box)
    canvas.width = w * dpr
    canvas.height = h * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    sand = Math.min(230, Math.max(70, h * 0.17))
    populate()
    if (still) draw(0)
  }

  const burst = (x: number, y: number, n: number) => {
    for (let i = 0; i < n && bubbles.length < 160; i++)
      bubbles.push({ x: x + Math.random() * 30 - 15, y: y + Math.random() * 20 - 10, vx: Math.random() * 30 - 15, vy: -30 - Math.random() * 50, r: 2 + Math.random() * 6, life: 4 })
  }

  /** Cây gần nhất nằm dưới con trỏ (vẽ sau = ở trước) */
  function plantAt(x: number, y: number) {
    for (let i = plants.length - 1; i >= 0; i--) {
      const p = plants[i]
      const px = p.u * w + pointer.parallax * p.depth
      const base = ground(p.u * w, p.depth)
      const half = p.kind === 'kelp' ? 26 : p.kind === 'brain' ? p.height * 1.1 : p.height * 0.45
      if (Math.abs(x - px) < half && y > base - p.height && y < base + 8) return p
    }
  }

  function scaleFish(f: Fish) {
    const unit = Math.min(1.5, Math.max(0.7, w / 1500))
    const size = { clown: 0.5, tang: 0.6, butterfly: 0.55, silver: 0.28 }[f.species]
    return size * [1, 0.72, 0.5][f.layer] * unit
  }

  function updateFish(dt: number) {
    for (const f of fish) {
      let ax = 0
      let ay = 0
      let n = 0
      let cx = 0
      let cy = 0
      let mvx = 0
      let mvy = 0
      for (const o of fish) {
        if (o === f || o.species !== f.species) continue
        const dx = o.x - f.x
        const dy = o.y - f.y
        const d = Math.hypot(dx, dy)
        if (d > 170) continue
        n++
        cx += o.x
        cy += o.y
        mvx += o.vx
        mvy += o.vy
        const near = f.species === 'silver' ? 22 : 52
        if (d < near && d > 0) {
          ax -= (dx / d) * (near - d) * 6
          ay -= (dy / d) * (near - d) * 6
        }
      }
      if (n) {
        ax += (cx / n - f.x) * 0.5 + (mvx / n - f.vx) * 0.9
        ay += (cy / n - f.y) * 0.5 + (mvy / n - f.vy) * 0.9
      }
      // né san hô và đáy, giữ trong màn hình
      const floor = h - sand - 60
      if (f.y > floor) ay -= (f.y - floor) * 6
      if (f.y < h * 0.08) ay += (h * 0.08 - f.y) * 5
      for (const p of plants) {
        const dx = f.x - p.u * w
        const dy = f.y - (ground(p.u * w, p.depth) - p.height * 0.7)
        const d = Math.hypot(dx, dy)
        if (d < 55 && d > 0) {
          ax += (dx / d) * (55 - d) * 5
          ay += (dy / d) * (55 - d) * 5
        }
      }
      if (f.x < -60) f.x = w + 50
      if (f.x > w + 60) f.x = -50
      // chuột lại gần thì tản ra
      const mx = f.x - pointer.x
      const my = f.y - pointer.y
      const md = Math.hypot(mx, my)
      if (md < 130 && md > 0) {
        ax += (mx / md) * (130 - md) * 14
        ay += (my / md) * (130 - md) * 14
      }
      let best: Dot | undefined
      let bestD = 420
      for (const bit of food) {
        const d = Math.hypot(bit.x - f.x, bit.y - f.y)
        if (d < bestD) {
          best = bit
          bestD = d
        }
      }
      if (best) {
        ax += ((best.x - f.x) / bestD) * 260
        ay += ((best.y - f.y) / bestD) * 260
        if (bestD < 14) best.life = 0
      }
      ax += Math.sin(t * 0.7 + f.phase * 3) * 25
      ay += Math.cos(t * 0.9 + f.phase * 2) * 14
      f.vx += ax * dt
      f.vy += ay * dt
      f.vy *= 1 - dt * 0.8
      const speed = Math.hypot(f.vx, f.vy) || 1
      const max = (f.species === 'silver' ? 95 : 65) * (md < 130 || best ? 2.4 : 1)
      const clamped = Math.min(max, Math.max(28, speed))
      f.vx *= clamped / speed
      f.vy *= clamped / speed
      f.x += f.vx * dt
      f.y += f.vy * dt
      f.phase += dt * (3 + clamped * 0.09)
    }
  }

  function drawFish(f: Fish) {
    const img = sprite(f.species, f.layer)
    const s = scaleFish(f)
    const sw = SPRITE_W * s
    const sh = SPRITE_H * s
    const slices = 10
    ctx.save()
    ctx.translate(f.x + pointer.parallax * (1 - f.layer * 0.4), f.y)
    const angle = Math.atan2(f.vy, f.vx)
    ctx.rotate(angle)
    if (Math.abs(angle) > Math.PI / 2) ctx.scale(1, -1)
    ctx.globalAlpha = [1, 0.82, 0.6][f.layer]
    // Quẫy đuôi sang hai bên: nhìn ngang thì đuôi ngắn lại và phình nhẹ theo nhịp
    let x = sw / 2
    for (let i = slices - 1; i >= 0; i--) {
      const k = 1 - i / (slices - 1)
      const swing = Math.sin(f.phase * 2 - k * 2.5) * k * k
      const dw = (sw / slices) * (1 - 0.55 * Math.abs(swing))
      const dh = sh * (1 + 0.14 * swing)
      x -= dw
      ctx.drawImage(img, (i * img.width) / slices, 0, img.width / slices, img.height, x, -dh / 2, dw + 0.6, dh)
    }
    ctx.restore()
  }

  function drawFloor(dt: number) {
    const top = h - sand - 16
    const g = ctx.createLinearGradient(0, top, 0, h)
    g.addColorStop(0, `rgba(226,205,158,${0.55 - depth * 0.25})`)
    g.addColorStop(1, depth > 0.5 ? '#6d6a63' : '#d9bd85')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.moveTo(0, h)
    for (let x = 0; x <= w + 20; x += 20) ctx.lineTo(x, ground(x, 0))
    ctx.lineTo(w, h)
    ctx.fill()
    // vân nắng trên cát
    ctx.strokeStyle = `rgba(255,255,230,${0.22 - depth * 0.14})`
    ctx.lineWidth = 3
    for (let i = 0; i < w / 90; i++) {
      const x = i * 90 + Math.sin(t * 0.8 + i) * 22
      const y = h - sand * (0.15 + 0.55 * ((i * 0.37) % 1))
      ctx.beginPath()
      ctx.ellipse(x, y, 30 + Math.sin(t + i * 2) * 10, 7 + Math.cos(t * 1.3 + i) * 3, 0, 0, 7)
      ctx.stroke()
    }

    const hovered = plantAt(pointer.x, pointer.y)
    for (const p of plants) {
      const spring = SPRING[p.kind]
      if (p === hovered && dt) {
        p.speed += pointer.vx * spring.gain * dt * 9
        if (p.kind === 'anemone') p.retract = Math.min(1, p.retract + dt * 5)
        else if (p.kind !== 'kelp' && Math.random() < dt * 4) burst(p.u * w, ground(p.u * w, p.depth) - p.height, 1)
      } else p.retract = Math.max(0, p.retract - dt * 0.9)
      p.speed += (-spring.k * p.bend - spring.c * p.speed) * dt
      p.bend = Math.max(-70, Math.min(70, p.bend + p.speed * dt))
      const idle = Math.sin(t * (0.7 + p.seed[0] * 0.6) + p.phase) * spring.idle
      const x = p.u * w + pointer.parallax * p.depth
      const base = ground(p.u * w, p.depth)
      ctx.save()
      ctx.translate(x, base)
      ctx.globalAlpha = 0.6 + p.depth * 0.4
      drawPlant(ctx, p, p.bend + idle, t)
      // ụ cát che chân gốc để cây mọc từ trong cát
      ctx.globalAlpha = 0.9
      ctx.fillStyle = depth > 0.5 ? '#8a8270' : '#dcc18a'
      ctx.beginPath()
      ctx.ellipse(0, 7, Math.min(40, p.height * 0.3) + 8, 8, 0, 0, 7)
      ctx.fill()
      ctx.restore()
    }
    drawCritters(dt)
  }

  function drawCritters(dt: number) {
    const near = (x: number, y: number, r: number) => Math.hypot(pointer.x - x, pointer.y - y) < r
    const y = h - Math.max(20, sand * 0.2)
    for (const s of shells) {
      const x = s.u * w
      s.open += ((near(x, y, 45) ? 1 : 0) - s.open) * Math.min(1, dt * 6)
      ctx.fillStyle = '#f6c7d4'
      ctx.strokeStyle = '#a8627a'
      ctx.lineWidth = 2
      const half = (lift: number, up: number) => {
        ctx.save()
        ctx.translate(x - 24, y)
        ctx.rotate(-lift)
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.bezierCurveTo(4, up, 44, up, 48, 0)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
        for (let i = 1; i < 5; i++) {
          ctx.beginPath()
          ctx.moveTo(0, 0)
          ctx.lineTo(i * 10, up * 0.62)
          ctx.stroke()
        }
        ctx.restore()
      }
      half(0, 16)
      if (s.open > 0.1) {
        ctx.fillStyle = '#fff'
        ctx.shadowColor = '#fff'
        ctx.shadowBlur = 14
        ctx.beginPath()
        ctx.arc(x, y - 4, 7 * s.open, 0, 7)
        ctx.fill()
        ctx.shadowBlur = 0
        ctx.fillStyle = '#f6c7d4'
      }
      half(s.open * 0.75, -28)
    }
    for (const s of stars) {
      const x = s.u * w
      s.curl += ((near(x, y, 38) ? 1 : 0) - s.curl) * Math.min(1, dt * 5)
      ctx.fillStyle = s.color
      ctx.strokeStyle = '#8f2f3c'
      ctx.lineWidth = 2
      ctx.beginPath()
      for (let i = 0; i <= 5; i++) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2
        const tipA = a + s.curl * 0.55
        const r = 25 - s.curl * 7
        const tx = x + Math.cos(tipA) * r
        const ty = y + Math.sin(tipA) * r * 0.75
        const mid = a - Math.PI / 5
        if (i === 0) ctx.moveTo(tx, ty)
        else ctx.quadraticCurveTo(x + Math.cos(mid) * 6, y + Math.sin(mid) * 5, tx, ty)
      }
      ctx.fill()
      ctx.stroke()
    }
    for (const crab of crabs) {
      const home = crab.u * w
      let x = home + crab.x
      if (near(x, y, 90)) crab.v = (x >= pointer.x ? 1 : -1) * 260
      crab.v *= Math.max(0, 1 - dt * 3)
      if (Math.abs(crab.v) < 25 && !near(x, y, 140)) crab.x -= crab.x * Math.min(1, dt * 0.25)
      crab.x += crab.v * dt
      crab.x = Math.max(30 - home, Math.min(w - 30 - home, crab.x))
      x = home + crab.x
      const run = Math.abs(crab.v) > 20 ? 22 : 3
      ctx.strokeStyle = '#b23a28'
      ctx.fillStyle = '#e8604c'
      ctx.lineWidth = 3
      for (let i = 0; i < 6; i++) {
        const side = i < 3 ? -1 : 1
        const step = Math.sin(t * run + i * 2) * 3
        ctx.beginPath()
        ctx.moveTo(x + side * 10, y)
        ctx.lineTo(x + side * (20 + (i % 3) * 4), y + 2 + (i % 3) * 3 + step)
        ctx.lineTo(x + side * (22 + (i % 3) * 5), y + 12 + step)
        ctx.stroke()
      }
      for (const side of [-1, 1]) {
        ctx.beginPath()
        ctx.arc(x + side * 22, y - 12 + Math.sin(t * 3 + side) * 2, 7, side < 0 ? 0.6 : -2.5, side < 0 ? 5.8 : 2.7)
        ctx.fill()
      }
      ctx.beginPath()
      ctx.ellipse(x, y, 16, 11, 0, 0, 7)
      ctx.fill()
      ctx.stroke()
      for (const side of [-1, 1]) {
        ctx.fillStyle = '#fff'
        ctx.beginPath()
        ctx.arc(x + side * 6, y - 12, 4, 0, 7)
        ctx.fill()
        ctx.fillStyle = '#0b2540'
        ctx.beginPath()
        ctx.arc(x + side * 6, y - 12, 2, 0, 7)
        ctx.fill()
      }
    }
  }

  function circle(x: number, y: number, r: number) {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, 7)
  }

  function draw(dt: number) {
    ctx.clearRect(0, 0, w, h)
    // hạt lơ lửng; trang lộ trình trôi ngang như dòng hải lưu
    const drift = Math.abs(depth - 0.6) < 0.1 ? 60 : 6
    ctx.fillStyle = '#e6f7ff'
    for (const m of motes) {
      ctx.globalAlpha = 0.28 * m.s
      circle((((m.u * w + t * drift * m.s) % w) + w) % w, (((m.v * h - t * 5 * m.s) % h) + h) % h, m.r)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    if (!calm) {
      if (dt) updateFish(dt)
      for (const f of fish) drawFish(f)
    }
    drawFloor(dt)

    if (!calm && dt && Math.random() < dt * 0.7) burst(Math.random() * w, h - sand * 0.4, 1)
    for (const b of bubbles) {
      b.life -= dt
      b.x += (b.vx + Math.sin(t * 3 + b.r) * 12) * dt
      b.y += b.vy * dt
      // chạm chuột thì vỡ
      if (b.life > 0 && Math.hypot(pointer.x - b.x, pointer.y - b.y) < b.r + 8) {
        b.life = 0
        ripples.push({ x: b.x, y: b.y, vx: 0, vy: 0, r: b.r, life: 0.35 })
      }
      ctx.strokeStyle = 'rgba(255,255,255,.75)'
      ctx.lineWidth = 1.4
      circle(b.x, b.y, b.r)
      ctx.stroke()
    }
    for (const bit of food) {
      bit.life -= dt
      bit.y = Math.min(bit.y + bit.vy * dt, h - sand * 0.3)
      bit.x += Math.sin(t * 2 + bit.r * 9) * 8 * dt
      ctx.fillStyle = '#a5652b'
      circle(bit.x, bit.y, bit.r)
      ctx.fill()
    }
    for (const d of dust) {
      d.life -= dt
      d.x += d.vx * dt
      d.y += d.vy * dt
      d.vy += 30 * dt
      ctx.fillStyle = `rgba(214,188,130,${Math.max(0, d.life) * 0.7})`
      circle(d.x, d.y, d.r)
      ctx.fill()
    }
    for (const r of ripples) {
      r.life -= dt
      r.r += 70 * dt
      ctx.strokeStyle = `rgba(255,255,255,${Math.max(0, r.life) * 0.5})`
      ctx.lineWidth = 1.5
      circle(r.x, r.y, r.r)
      ctx.stroke()
    }
    for (const list of [bubbles, food, dust, ripples])
      for (let i = list.length - 1; i >= 0; i--) if (list[i].life <= 0 || list[i].y < -20) list.splice(i, 1)
    pointer.vx *= 0.7
    pointer.vy *= 0.7
  }

  function loop(now: number) {
    frame = requestAnimationFrame(loop)
    const real = (now - (last || now)) / 1000
    last = now
    const dt = Math.min(real, 0.05) * (calm ? 0.2 : 1)
    t += dt
    // máy yếu (trung bình dưới 40 khung/giây) thì bớt cá
    if (real < 0.2) {
      slow += real
      if (++samples === 120) {
        if (slow / samples > 0.025 && fish.length > 12) fish = fish.filter((_, i) => i % 4 !== 0)
        slow = samples = 0
      }
    }
    pointer.parallax += (((pointer.x < 0 ? w / 2 : pointer.x) / w - 0.5) * -18 - pointer.parallax) * 0.04
    draw(dt)
  }

  function onMove(e: PointerEvent) {
    const now = performance.now()
    const x = e.clientX - left
    const y = e.clientY - top
    // chuột đang ở menu: coi như đã rời mặt nước
    if (x < 0 || x > w || y < 0 || y > h) return onLeave()
    if (pointer.x > -900) {
      pointer.vx = Math.max(-60, Math.min(60, x - pointer.x))
      pointer.vy = y - pointer.y
    }
    pointer.x = x
    pointer.y = y
    if (still || calm) return
    if (now - pointer.moved > 140 && Math.hypot(pointer.vx, pointer.vy) > 6) {
      pointer.moved = now
      ripples.push({ x, y, vx: 0, vy: 0, r: 4, life: 0.6 })
    }
    if (y > h - sand && Math.abs(pointer.vx) > 8 && dust.length < 80)
      dust.push({ x, y, vx: pointer.vx * 2, vy: -30 - Math.random() * 40, r: 2 + Math.random() * 3, life: 1 })
  }
  const onLeave = () => {
    pointer.x = pointer.y = -999
  }
  function onDown(e: PointerEvent) {
    onMove(e)
    if (still || calm || pointer.x < 0 || (e.target as Element).closest(INTERACTIVE)) return
    for (let i = 0; i < 6; i++)
      food.push({ x: pointer.x + Math.random() * 40 - 20, y: pointer.y + Math.random() * 20 - 10, vx: 0, vy: 18 + Math.random() * 16, r: 2.5, life: 9 })
    burst(pointer.x, pointer.y, 3)
  }
  const onBubbles = (e: Event) => {
    const { x, y, n } = (e as CustomEvent<{ x: number; y: number; n: number }>).detail
    if (!still) burst(x - left, y - top, n)
  }
  const onUp = (e: PointerEvent) => e.pointerType !== 'mouse' && onLeave()

  // Vùng biển là phần còn lại cạnh menu: menu thu gọn hay xoay máy đều đo lại
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  window.addEventListener('pointermove', onMove, { passive: true })
  window.addEventListener('pointerdown', onDown, { passive: true })
  window.addEventListener('pointerup', onUp, { passive: true })
  document.addEventListener('pointerleave', onLeave)
  window.addEventListener('hton:bubbles', onBubbles)
  resize()
  if (!still) frame = requestAnimationFrame(loop)
  else draw(0)

  return {
    update(next: SeaOptions) {
      const restart = next.still !== still
      ;({ still, calm, depth } = next)
      if (restart) {
        cancelAnimationFrame(frame)
        last = 0
        if (!still) frame = requestAnimationFrame(loop)
      }
      if (still) draw(0)
    },
    destroy() {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerup', onUp)
      document.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('hton:bubbles', onBubbles)
    },
  }
}
