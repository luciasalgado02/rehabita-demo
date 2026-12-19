// Etapa 4: texturas procedurales (sin archivos de imagen) y detalles del ambiente.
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

// Pasto y tierra en manchas suaves.
export function groundTexture(repeat = [6, 2]) {
  const rand = seeded(23)
  const grass = srgb(0x2f3d2c)
  const dirt = srgb(0x3d3a2a)
  return canvasTexture(
    256,
    (d, size) => {
      const big = tileableNoise(size, 5, rand)
      const fine = tileableNoise(size, 48, rand)
      for (let k = 0; k < size * size; k++) {
        const m = Math.min(1, Math.max(0, (big[k] - 0.45) * 3))
        const shade = 0.9 + 0.2 * fine[k]
        const i = k * 4
        d[i] = (grass.r + (dirt.r - grass.r) * m) * 255 * shade
        d[i + 1] = (grass.g + (dirt.g - grass.g) * m) * 255 * shade
        d[i + 2] = (grass.b + (dirt.b - grass.b) * m) * 255 * shade
        d[i + 3] = 255
      }
    },
    { repeat },
  )
}

// Mapa de normales de ondas suaves (repetible); se desplaza con el tiempo.
export function waterNormals(repeat = [18, 12]) {
  const rand = seeded(5)
  return canvasTexture(
    128,
    (d, size) => {
      const h = tileableNoise(size, 8, rand)
      const h2 = tileableNoise(size, 16, rand)
      const height = (x, y) => {
        const k = ((y + size) % size) * size + ((x + size) % size)
        return h[k] + 0.5 * h2[k]
      }
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const dx = (height(x + 1, y) - height(x - 1, y)) * 2.2
          const dy = (height(x, y + 1) - height(x, y - 1)) * 2.2
          const len = Math.hypot(dx, dy, 1)
          const i = (y * size + x) * 4
          d[i] = (0.5 - (0.5 * dx) / len) * 255
          d[i + 1] = (0.5 - (0.5 * dy) / len) * 255
          d[i + 2] = (0.5 + 0.5 / len) * 255
          d[i + 3] = 255
        }
      }
    },
    { color: false, repeat },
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

// Reflejo alargado de una luz sobre el agua.
export function reflectionTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 32
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 32, 0)
  g.addColorStop(0, 'rgba(255,190,90,0)')
  g.addColorStop(0.5, 'rgba(255,200,110,1)')
  g.addColorStop(1, 'rgba(255,190,90,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 32, 128)
  // Se desvanece hacia los extremos y se corta en franjas, como un reflejo sobre ondas.
  ctx.globalCompositeOperation = 'destination-in'
  const v = ctx.createLinearGradient(0, 0, 0, 128)
  v.addColorStop(0, 'rgba(0,0,0,0)')
  v.addColorStop(0.15, 'rgba(0,0,0,1)')
  v.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = v
  ctx.fillRect(0, 0, 32, 128)
  ctx.globalCompositeOperation = 'destination-out'
  const rand = seeded(3)
  for (let y = 10; y < 128; y += 6 + rand() * 6) {
    ctx.fillStyle = `rgba(0,0,0,${0.35 + rand() * 0.4})`
    ctx.fillRect(0, y, 32, 1.5 + rand() * 2)
  }
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// Estela de la barca: dos líneas de espuma que se abren en V.
export function wakeTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  ctx.strokeStyle = 'rgba(220,240,245,1)'
  ctx.lineCap = 'round'
  for (const side of [-1, 1]) {
    for (let i = 0; i < 40; i++) {
      const t = i / 40
      ctx.globalAlpha = (1 - t) * 0.95
      ctx.lineWidth = 9 * (1 - t) + 2 // gruesas: la cámara ve el agua casi de costado
      ctx.beginPath()
      ctx.moveTo(t * 128, 32 + side * t * 26)
      ctx.lineTo((t + 1 / 40) * 128, 32 + side * (t + 1 / 40) * 26)
      ctx.stroke()
    }
  }
  return new THREE.CanvasTexture(canvas)
}

// Ruido suave 1D para el titilar de los faroles (suma de senos incommensurables).
export function flicker(time, seed) {
  return 0.5 * Math.sin(time * 7.3 + seed * 1.7) + 0.3 * Math.sin(time * 12.9 + seed * 4.1) + 0.2 * Math.sin(time * 3.1 + seed)
}

// Viento: ráfagas lentas que recorren los juncos de izquierda a derecha.
export function windAt(time, x) {
  const gust = 0.5 + 0.5 * Math.sin(time * 0.35 - x * 0.25)
  return (0.6 + 0.4 * gust) * Math.sin(time * 1.4 - x * 0.9) + 0.25 * Math.sin(time * 2.7 + x * 1.3)
}
