import { useEffect, useRef } from 'react'

// Pixel artwork is drawn at native grid resolution, then scaled with nearest-neighbour sampling.
type Paint = (x: number, y: number, w: number, h: number, color: string) => void
function brush(ctx: CanvasRenderingContext2D): Paint {
  return (x, y, w, h, color) => {
    ctx.fillStyle = color
    ctx.fillRect(Math.floor(x), Math.floor(y), w, h)
  }
}
function landscape(canvas: HTMLCanvasElement) {
  const w = (canvas.width = Math.ceil(canvas.clientWidth / 3))
  const h = (canvas.height = 166)
  const ctx = canvas.getContext('2d')!
  const dot = brush(ctx)
  let seed = 479
  function rand(n: number) {
    seed = (seed * 16807) % 2147483647
    return Math.floor(seed % n)
  }
  const sky = ctx.createLinearGradient(0, 0, 0, 140)
  sky.addColorStop(0, '#bce3ff')
  sky.addColorStop(0.62, '#e0f5ff')
  sky.addColorStop(1, '#fffde7')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, w, h)
  function cloud(x: number, y: number, size: number) {
    for (let k = 0; k < 2; k++) {
      const color = k ? '#ffffff' : '#d5efff'
      const p: Paint = (a, b, c, d) =>
        dot(x + a * size, y + (b - k * 2) * size, c * size, d * size, color)
      p(0, 10, 42, 2, '')
      p(4, 8, 32, 2, '')
      p(10, 5, 14, 3, '')
      p(13, 2, 10, 3, '')
      p(16, 0, 5, 2, '')
      p(23, 3, 3, 5, '')
      p(26, 6, 6, 2, '')
      p(6, 7, 4, 1, '')
      p(45, 11, 4, 1, '')
    }
  }
  if (w > 245) {
    cloud(-17, 35, 2)
    cloud(w - 76, 22, 2)
    cloud(w * 0.2, 21, 1)
    cloud(w * 0.71, 55, 1)
    cloud(w * 0.09, 80, 1)
    cloud(w - 51, 92, 1)
  } else {
    cloud(-8, 23, 1)
    cloud(w - 37, 18, 1)
    cloud(w - 17, 49, 1)
    cloud(-33, 60, 1)
  }
  for (let i = 0; i < 13; i++) {
    const x = rand(w),
      y = rand(84) + 12
    if (Math.abs(x - w / 2) > 59) {
      dot(x - 1, y, 3, 1, '#fff')
      dot(x, y - 1, 1, 3, '#fff')
    }
  }
  if (w > 245)
    for (const [x, y] of [
      [w * 0.17, 57],
      [w * 0.17 + 9, 53],
      [w * 0.8, 43],
    ]) {
      dot(x, y, 2, 1, '#517a94')
      dot(x + 2, y + 1, 1, 1, '#517a94')
      dot(x + 3, y, 2, 1, '#517a94')
    }
  const curve = (x: number) => Math.min(1, Math.abs(x - w / 2) / (w * 0.36))
  for (let x = 0; x < w; x++) {
    const y = 139 - curve(x) * 20 + Math.sin(x * 0.042) * 6 + Math.sin(x * 0.105) * 2
    dot(x, y, 1, 70, '#aedfd8')
    dot(x, y + 2, 1, rand(6) + 2, '#99d9ce')
    const ridge = 145 - curve(x) * 15 + Math.cos(x * 0.058) * 4
    dot(x, ridge, 1, 40, '#9bdcae')
    if (x % 3 === 0)
      for (let t = 0; t < 4; t++)
        dot(x - t, ridge - 5 + t * 2 + Math.sin(x) * 3, 1 + t * 2, 2, '#87cfaa')
  }
  function oak(x: number, y: number, r: number) {
    dot(x - 1, y - 8, 3, 10, '#846646')
    dot(x - 3, y - 5, 5, 2, '#846646')
    for (let i = -r; i <= r; i++) {
      const v = Math.round(Math.sqrt(r * r - i * i)) + rand(2)
      dot(x + i, y - r - v - 4, 1, v * 2 + 1, '#438f64')
      dot(x + i, y - r - v - 4, 1, v + rand(4), '#65b75d')
      dot(x + i, y - r - v - 4, 1, rand(4) + 2, '#93d558')
    }
    for (let i = 0; i < r; i++) dot(x + rand(r * 2) - r, y - r - rand(r) - 2, 2, 1, '#b5ea71')
  }
  const grass = (x: number) => Math.floor(149 - curve(x) * 9 + Math.cos(x * 0.033) * 4)
  for (const x of [0, 8, w - 7, w - 18, w - 39, 21]) oak(x, grass(x), rand(6) + 8)
  const hx = w - 62,
    hy = grass(hx) - 2
  if (w > 300) {
    dot(hx - 10, hy - 12, 23, 14, '#fff3c4')
    dot(hx + 4, hy - 10, 9, 12, '#e7b485')
    dot(hx + 6, hy - 23, 3, 7, '#90534a')
    for (let i = 0; i < 10; i++) {
      dot(hx - 4 - i, hy - 21 + i, 11 + 2 * i, 1, '#c95539')
      dot(hx - 4 - i, hy - 21 + i, 10 + 2 * i, 1, '#f67a47')
      dot(hx - 4 - i, hy - 21 + i, 2 * i, 1, '#fff3c4')
      dot(hx - 5 - i, hy - 21 + i, 2, 1, '#ab543b')
    }
    dot(hx - 14, hy - 12, 29, 2, '#a7553e')
    dot(hx - 11, hy - 10, 15, 1, '#ffc48a')
    dot(hx - 7, hy - 8, 5, 10, '#704e47')
    dot(hx + 5, hy - 7, 5, 4, '#604a44')
    dot(hx - 6, hy - 15, 4, 3, '#805949')
    dot(hx + 6, hy - 7, 3, 3, '#99d9df')
    dot(hx + 6, hy - 27, 3, 2, '#ffffff')
    dot(hx + 9, hy - 30, 4, 2, '#fff')
    oak(hx - 25, grass(hx - 25), 7)
  }
  for (let x = 0; x < w; x++) {
    const y = grass(x)
    dot(x, y, 1, 42, '#93d456')
    dot(x, y, 1, rand(3) + 3, '#bef078')
    dot(x, y + 10 + Math.sin(x * 0.08) * 3, 1, 38, '#70bf54')
    for (let a = 0; a < 3; a++) dot(x, y + rand(24), 2, 1, ['#a8e05b', '#75c84c', '#d6f88a'][rand(3)])
  }
  for (let i = 0; i < w / 6; i++) {
    const x = rand(w),
      y = grass(x) + rand(17) + 3
    dot(x, y - 2, 1, 5, '#419552')
    dot(x - 1, y, 1, 1, '#399255')
    dot(x - 1, y - 3, 3, 1, '#fff')
    dot(x, y - 4, 1, 3, '#fff')
    dot(x, y - 3, 1, 1, rand(3) ? '#ffb417' : '#fc8573')
  }
  if (w > 285) {
    for (let i = 0; i < 2; i++) dot(26, 139 + 4 * i, 35, 2, '#97724e')
    for (let x = 26; x < 64; x += 8) {
      dot(x, 135, 3, 12, '#a7794f')
      dot(x, 135, 2, 11, '#f8d78f')
      dot(x + 1, 134, 1, 1, '#ffebb4')
    }
    oak(32, 148, 10)
  }
}

export function Meadow() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const observer = new ResizeObserver(() => landscape(canvas))
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])
  return <canvas className="landscape" ref={ref} aria-hidden="true" />
}

const mascot = [
  '              ddddd  ',
  '   ddddd    ddllllld ',
  '  dlllggdd dlllllgd  ',
  '  dlggggggdglggggd   ',
  '   ddgggggddgggdd    ',
  '     ddddgddd dd     ',
  '         dd          ',
  '      dddddddd       ',
  '    ddwwwwwwwwdd     ',
  '   dwwwwwwwwwwwwd    ',
  '   dwwwdwwwwdwwwd    ',
  '  dwwwwdwwwwdwwwwd   ',
  '  dwwppwwddwwppwwd   ',
  '  dwwwwwwwwwwwwwwd   ',
  '   dwwwwwwwwwwwwd    ',
  '   ddwwwwwwwwwwdd    ',
  '     dddddddddd      ',
]
export function Bud() {
  const palette: Record<string, string> = {
    d: '#18352a',
    l: '#b7f65e',
    g: '#60c244',
    w: '#fffef2',
    p: '#ffad91',
  }
  return (
    <svg className="bud" viewBox="0 0 21 17" shapeRendering="crispEdges" aria-hidden="true">
      {mascot.map((row, y) =>
        row
          .split('')
          .map((key, x) =>
            key !== ' ' ? <rect key={x} x={x} y={y} width="1" height="1" fill={palette[key]} /> : null,
          ),
      )}
    </svg>
  )
}

function drawIcon(canvas: HTMLCanvasElement, i: number) {
  const p = brush(canvas.getContext('2d')!)
  const outline = ['#603f32', '#284667', '#48346d', '#275039'][i]
  const fill = ['#ff954b', '#47c8d9', '#ad92ff', '#82d961'][i]
  const shade = ['#da5a38', '#228dae', '#8864db', '#4eaf49'][i]
  function box(x: number, y: number, w: number, h: number, color: string) {
    p(x + 1, y, w - 2, h, outline)
    p(x, y + 1, w, h - 2, outline)
    p(x + 1, y + 1, w - 2, h - 2, color)
  }
  p(9, 32, 22, 1, '#0002')
  p(6, 31, 28, 1, '#0002')
  if (i === 0) {
    box(26, 15, 9, 9, '#ffe9c4')
    box(27, 17, 6, 5, '#ffe7cf')
    box(5, 27, 28, 4, '#fff8df')
    box(8, 12, 20, 16, fill)
    p(9, 23, 18, 4, shade)
    box(7, 11, 22, 6, '#fff9e4')
    p(10, 13, 16, 3, '#683826')
    p(12, 13, 7, 1, '#bc7f55')
    p(10, 18, 2, 5, '#ffbf7b')
    for (const x of [13, 18, 23]) {
      p(x, 7, 1, 3, '#c18d71')
      p(x - 1, 5, 1, 2, '#d4a280')
    }
    p(15, 19, 2, 2, '#fff')
    p(19, 19, 2, 2, '#fff')
    p(15, 20, 6, 2, '#fff')
    p(16, 22, 4, 1, '#fff')
    p(17, 23, 2, 1, '#fff')
  } else if (i === 1) {
    box(15, 6, 10, 7, '#ffb35a')
    p(17, 8, 6, 4, '#ddf1fe')
    box(9, 27, 4, 5, outline)
    box(27, 27, 4, 5, outline)
    box(5, 11, 30, 18, fill)
    p(6, 24, 28, 4, shade)
    p(7, 12, 26, 2, '#a0eeee')
    for (const x of [10, 27]) box(x, 11, 3, 18, '#ffa650')
    box(15, 15, 6, 6, '#fff')
    p(16, 16, 4, 2, '#ff8849')
    box(20, 20, 5, 5, '#ffde7c')
    p(21, 21, 3, 1, '#f87253')
  } else if (i === 2) {
    box(5, 8, 30, 22, shade)
    box(5, 7, 30, 21, fill)
    p(6, 8, 28, 4, '#efeaff')
    p(6, 12, 28, 1, outline)
    for (let n = 0; n < 3; n++) {
      p(8 + n * 3, 9, 2, 2, outline)
      const x = 8 + n * 9
      box(x, 15, 6, 5, ['#fff09f', '#ffadbd', '#bcf9de'][n])
      if (n !== 1) box(x, 21, 6, 5, 'white')
    }
  } else {
    box(8, 8, 24, 23, shade)
    box(8, 7, 24, 22, '#fffef0')
    p(9, 8, 22, 6, fill)
    p(9, 13, 22, 1, outline)
    for (const x of [13, 24]) box(x, 5, 3, 6, '#fff')
    for (let b = 0; b < 3; b++) p(14 + b * 2, 20 + b * 2, 3, 3, shade)
    for (let b = 0; b < 5; b++) p(18 + b * 2, 24 - b * 2, 3, 3, shade)
  }
  for (const [x, y] of [
    [4, 6],
    [35, 4],
    [37, 25],
    [2, 21],
  ]) {
    p(x - 1, y, 3, 1, '#fff')
    p(x, y - 1, 1, 3, '#fff')
  }
}
export function Artwork({ index }: { index: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => drawIcon(ref.current!, index), [index])
  return <canvas ref={ref} width={40} height={36} aria-hidden="true" />
}
