/** Hình vẽ các loài cá (quay sang phải) trên canvas 160×100: dùng cho đàn cá và ảnh bìa khóa học. */
export type Species = 'clown' | 'tang' | 'butterfly' | 'silver'
export const SPECIES: Species[] = ['clown', 'tang', 'butterfly', 'silver']
export const SPRITE_W = 160
export const SPRITE_H = 100

type Ctx = CanvasRenderingContext2D

function path(c: Ctx, d: string, fill: string, stroke = 'rgba(7,30,55,.55)', width = 2) {
  const p = new Path2D(d)
  c.fillStyle = fill
  c.fill(p)
  if (stroke) {
    c.strokeStyle = stroke
    c.lineWidth = width
    c.lineJoin = 'round'
    c.stroke(p)
  }
}

function eye(c: Ctx, x: number, y: number, r: number) {
  c.fillStyle = '#fff'
  c.beginPath()
  c.arc(x, y, r, 0, 7)
  c.fill()
  c.fillStyle = '#0b2540'
  c.beginPath()
  c.arc(x + r * 0.2, y, r * 0.62, 0, 7)
  c.fill()
  c.fillStyle = '#fff'
  c.beginPath()
  c.arc(x + r * 0.45, y - r * 0.25, r * 0.22, 0, 7)
  c.fill()
}

/** Tô hoa văn chỉ bên trong thân */
function inside(c: Ctx, body: string, draw: () => void) {
  c.save()
  c.clip(new Path2D(body))
  draw()
  c.restore()
}

function scales(c: Ctx) {
  c.strokeStyle = 'rgba(255,255,255,.28)'
  c.lineWidth = 1.2
  for (let y = 26; y < 80; y += 10)
    for (let x = 40 + (y % 20 ? 5 : 0); x < 120; x += 10) {
      c.beginPath()
      c.arc(x, y, 5, -1.2, 1.2)
      c.stroke()
    }
}

const DRAW: Record<Species, (c: Ctx) => void> = {
  clown(c) {
    path(c, 'M34 50 Q14 28 8 30 Q14 50 8 70 Q14 72 34 50Z', '#f47b20')
    path(c, 'M58 30 Q72 8 92 16 Q98 24 96 30Z', '#f47b20')
    path(c, 'M62 70 Q70 92 86 84 L90 70Z', '#f47b20')
    const body = 'M28 50 C44 22 92 20 128 34 C146 42 150 54 134 62 C104 80 50 80 28 50Z'
    path(c, body, '#ff8c2e', '')
    inside(c, body, () => {
      for (const d of ['M104 18 Q118 50 106 82 L94 82 Q104 50 92 18Z', 'M70 18 Q86 50 68 82 L58 82 Q72 50 58 18Z', 'M40 30 Q48 50 40 70 L32 70 Q38 50 32 30Z'])
        path(c, d, '#fff', '#111', 3)
      scales(c)
    })
    path(c, body, 'transparent')
    path(c, 'M92 56 Q80 74 70 70 Q76 60 88 52Z', '#f47b20')
    eye(c, 124, 44, 8)
  },
  tang(c) {
    path(c, 'M36 50 L8 26 Q20 50 8 74Z', '#ffd21f')
    const body = 'M30 50 C40 12 100 10 132 36 Q152 50 132 62 C100 90 42 88 30 50Z'
    path(c, 'M40 30 Q70 2 116 24 L104 34Z', '#1140a8')
    path(c, 'M44 72 Q72 98 108 78 L96 68Z', '#1140a8')
    path(c, body, '#1e6fe0')
    inside(c, body, () => {
      path(c, 'M40 48 C52 20 90 22 116 38 C104 44 92 44 88 52 C98 56 96 70 76 66 C88 54 70 48 62 56 C56 64 44 60 40 48Z', '#071a3a', '')
      scales(c)
    })
    path(c, 'M94 54 Q86 70 74 70 Q80 58 90 50Z', '#ffd21f')
    eye(c, 122, 42, 8)
  },
  butterfly(c) {
    path(c, 'M42 50 Q24 36 14 34 Q22 50 14 66 Q24 64 42 50Z', '#fff3b0')
    path(c, 'M52 30 Q58 0 98 6 Q96 20 108 28Z', '#ffcf1a')
    path(c, 'M58 74 Q68 98 100 88 L106 70Z', '#ffcf1a')
    const body = 'M36 50 C50 14 98 14 118 36 L150 52 L120 62 C100 88 52 88 36 50Z'
    path(c, body, '#ffe14d')
    inside(c, body, () => {
      path(c, 'M112 14 Q120 50 108 86 L96 86 Q110 50 100 14Z', '#16202e', '')
      c.strokeStyle = 'rgba(190,120,0,.55)'
      c.lineWidth = 2.5
      for (let i = 0; i < 6; i++) {
        c.beginPath()
        c.moveTo(38 + i * 11, 80)
        c.quadraticCurveTo(62 + i * 11, 50, 52 + i * 11, 18)
        c.stroke()
      }
    })
    path(c, 'M86 56 Q78 72 66 70 Q72 60 82 52Z', '#fff3b0')
    eye(c, 112, 42, 7)
  },
  silver(c) {
    path(c, 'M40 50 L8 30 Q22 50 8 70Z', '#b9d3e6')
    path(c, 'M72 36 Q82 22 100 34Z', '#9dbcd4')
    const body = 'M34 50 C62 28 118 30 150 50 C118 70 62 72 34 50Z'
    path(c, body, '#dcebf6')
    inside(c, body, () => {
      c.fillStyle = '#7fa7c6'
      c.fillRect(30, 26, 130, 18)
      c.fillStyle = '#4fc3e8'
      c.fillRect(30, 48, 130, 4)
      scales(c)
    })
    path(c, 'M100 56 Q92 68 82 66 Q88 58 96 54Z', '#b9d3e6')
    eye(c, 132, 46, 6.5)
  },
}

const cache = new Map<string, HTMLCanvasElement>()

/** depth 0 = gần; 1, 2 = xa hơn, ngả xanh */
export function sprite(species: Species, depth = 0): HTMLCanvasElement {
  const key = species + depth
  let canvas = cache.get(key)
  if (!canvas) {
    canvas = document.createElement('canvas')
    canvas.width = SPRITE_W * 2
    canvas.height = SPRITE_H * 2
    const c = canvas.getContext('2d')!
    c.scale(2, 2)
    DRAW[species](c)
    if (depth) {
      c.globalCompositeOperation = 'source-atop'
      c.fillStyle = `rgba(22,110,170,${depth * 0.28})`
      c.fillRect(0, 0, SPRITE_W, SPRITE_H)
    }
    cache.set(key, canvas)
  }
  return canvas
}
