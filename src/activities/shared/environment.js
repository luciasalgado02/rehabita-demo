// Etapa 4: texturas procedurales (sin archivos de imagen) y detalles del ambiente del jardín.
// Todo es fondo: nada se cruza con el recorrido de las manos, y con movimiento reducido
// las animaciones del ambiente quedan quietas.
import * as THREE from 'three'

// Aleatorio con semilla: la escena se ve igual en cada carga.
export function seeded(seed = 1) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Ruido de valor que se repite sin costuras (period celdas por lado).
function tileableNoise(size, period, rand) {
  const grid = Array.from({ length: period * period }, rand)
  const at = (x, y) => grid[((y % period) + period) % period * period + (((x % period) + period) % period)]
  const out = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = (x / size) * period
      const gy = (y / size) * period
      const x0 = Math.floor(gx)
      const y0 = Math.floor(gy)
      const fx = gx - x0
      const fy = gy - y0
      const sx = fx * fx * (3 - 2 * fx)
      const sy = fy * fy * (3 - 2 * fy)
      const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx
      const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx
      out[y * size + x] = a + (b - a) * sy
    }
  }
  return out
}

// Color en sRGB 0..1 (THREE.Color guarda valores lineales: para pintar un canvas hacen falta los sRGB).
function srgb(hex) {
  return { r: ((hex >> 16) & 255) / 255, g: ((hex >> 8) & 255) / 255, b: (hex & 255) / 255 }
}

function canvasTexture(size, paint, { color = true, repeat = [1, 1] } = {}) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  const img = ctx.createImageData(size, size)
  paint(img.data, size)
  ctx.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(canvas)
  if (color) tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(...repeat)
  tex.anisotropy = 4
  return tex
}

// Trama de tela (relieve): hilos cruzados con leve irregularidad. UV en metros.
export function fabricBump() {
  const rand = seeded(7)
  return canvasTexture(
    64,
    (d, size) => {
      const n = tileableNoise(size, 8, rand)
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const warp = 0.5 + 0.5 * Math.sin((x / size) * Math.PI * 2 * 16)
          const weft = 0.5 + 0.5 * Math.sin((y / size) * Math.PI * 2 * 16)
          const over = ((Math.floor((x / size) * 16) + Math.floor((y / size) * 16)) % 2) === 0
          const v = 255 * (0.55 * (over ? warp : weft) + 0.25 + 0.2 * n[y * size + x])
          const i = (y * size + x) * 4
          d[i] = d[i + 1] = d[i + 2] = v
          d[i + 3] = 255
        }
      }
    },
    { color: false, repeat: [9, 9] },
  )
}

// Vetas de madera sobre el color base.
export function woodTexture(base = 0x6b4a2e, repeat = [1, 1]) {
  const rand = seeded(11)
  const c = srgb(base)
  return canvasTexture(
    128,
    (d, size) => {
      const n = tileableNoise(size, 6, rand)
      const fine = tileableNoise(size, 32, rand)
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const k = y * size + x
          const grain = 0.5 + 0.5 * Math.sin((y / size) * Math.PI * 2 * 9 + n[k] * 6)
          const shade = 0.78 + 0.22 * grain + 0.1 * (fine[k] - 0.5)
          const i = k * 4
          d[i] = Math.min(255, c.r * 255 * shade)
          d[i + 1] = Math.min(255, c.g * 255 * shade)
          d[i + 2] = Math.min(255, c.b * 255 * shade)
          d[i + 3] = 255
        }
      }
    },
    { repeat },
  )
}

// Sombra de contacto: mancha oscura y difusa bajo los pies (suple la oclusión ambiental).
export function contactShadowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, 'rgba(0,0,0,0.75)')
  g.addColorStop(0.45, 'rgba(0,0,0,0.35)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  return new THREE.CanvasTexture(canvas)
}

// Viento: ráfagas lentas que recorren el pasto y las flores de izquierda a derecha.
export function windAt(time, x) {
  const gust = 0.5 + 0.5 * Math.sin(time * 0.35 - x * 0.25)
  return (0.6 + 0.4 * gust) * Math.sin(time * 1.4 - x * 0.9) + 0.25 * Math.sin(time * 2.7 + x * 1.3)
}

// Césped de la mañana: verdes suaves con manchas de trébol y algo de luz.
export function lawnTexture(repeat = [10, 10]) {
  const rand = seeded(31)
  const a = srgb(0x6f9a52)
  const b = srgb(0x8fb365)
  const c = srgb(0x557f44)
  return canvasTexture(
    256,
    (d, size) => {
      const big = tileableNoise(size, 6, rand)
      const mid = tileableNoise(size, 20, rand)
      const fine = tileableNoise(size, 64, rand)
      for (let k = 0; k < size * size; k++) {
        const m = Math.min(1, Math.max(0, (big[k] - 0.35) * 2))
        const n = Math.min(1, Math.max(0, (mid[k] - 0.6) * 3))
        const shade = 0.9 + 0.2 * fine[k]
        const r = a.r + (b.r - a.r) * m + (c.r - a.r) * n
        const g = a.g + (b.g - a.g) * m + (c.g - a.g) * n
        const bl = a.b + (b.b - a.b) * m + (c.b - a.b) * n
        const i = k * 4
        d[i] = r * 255 * shade
        d[i + 1] = g * 255 * shade
        d[i + 2] = bl * 255 * shade
        d[i + 3] = 255
      }
    },
    { repeat },
  )
}

// Tierra del cantero: marrón cálido con terrones.
export function soilTexture(repeat = [3, 2]) {
  const rand = seeded(47)
  const a = srgb(0x6b4a32)
  const b = srgb(0x8a6444)
  return canvasTexture(
    128,
    (d, size) => {
      const big = tileableNoise(size, 8, rand)
      const fine = tileableNoise(size, 40, rand)
      for (let k = 0; k < size * size; k++) {
        const m = big[k]
        const shade = 0.85 + 0.3 * fine[k]
        const i = k * 4
        d[i] = (a.r + (b.r - a.r) * m) * 255 * shade
        d[i + 1] = (a.g + (b.g - a.g) * m) * 255 * shade
        d[i + 2] = (a.b + (b.b - a.b) * m) * 255 * shade
        d[i + 3] = 255
      }
    },
    { repeat },
  )
}

// Ala de mariposa turquesa (mitad derecha; se espeja para la izquierda): borde oscuro,
// nervaduras y dos manchas claras. Fondo transparente.
export function wingTexture({ upper = true } = {}) {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  ctx.translate(4, size / 2)
  ctx.beginPath()
  if (upper) {
    ctx.moveTo(0, 0)
    ctx.bezierCurveTo(30, -70, 110, -62, 118, -30)
    ctx.bezierCurveTo(124, -6, 70, 8, 0, 6)
  } else {
    ctx.moveTo(0, 2)
    ctx.bezierCurveTo(60, 4, 104, 24, 92, 50)
    ctx.bezierCurveTo(80, 70, 30, 56, 0, 10)
  }
  ctx.closePath()
  const g = ctx.createRadialGradient(10, 0, 4, 40, 0, 110)
  g.addColorStop(0, '#9ff0e6')
  g.addColorStop(0.45, '#2fc4bd')
  g.addColorStop(0.85, '#14807f')
  g.addColorStop(1, '#0d4f55')
  ctx.fillStyle = g
  ctx.fill()
  ctx.lineWidth = 5
  ctx.strokeStyle = '#123c44'
  ctx.stroke()
  ctx.save()
  ctx.clip()
  ctx.strokeStyle = 'rgba(18,60,68,0.55)'
  ctx.lineWidth = 1.6
  for (const a of upper ? [-0.9, -0.55, -0.25, 0.05] : [0.2, 0.55, 0.9]) {
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.quadraticCurveTo(50 * Math.cos(a), 50 * Math.sin(a) - 6, 120 * Math.cos(a), 120 * Math.sin(a))
    ctx.stroke()
  }
  ctx.fillStyle = 'rgba(255,248,214,0.85)'
  for (const [x, y, r] of upper ? [[96, -34, 6], [80, -44, 4]] : [[70, 40, 5]]) {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// Brillo redondo para chispas y destellos.
export function glowTexture(inner = 'rgba(255,250,215,1)', mid = 'rgba(255,214,120,0.5)') {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, inner)
  g.addColorStop(0.25, mid)
  g.addColorStop(1, 'rgba(255,200,100,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// Cielo de la mañana: celeste arriba, crema cálido en el horizonte.
export function skyTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, 256)
  g.addColorStop(0, '#8fc3e3')
  g.addColorStop(0.55, '#c9e2ea')
  g.addColorStop(0.85, '#f5e6c6')
  g.addColorStop(1, '#f8dcb0')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 4, 256)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}
