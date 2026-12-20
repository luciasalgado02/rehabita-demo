// Encuadre fijo de la mano (sin DOM ni WebGL: se prueba con node). La cámara se calcula una sola
// vez para todo el recorrido (del puño a la mano abierta): no hay zoom que compense el cierre.
// Reglas: la mano abierta ocupa el 78 % del alto si el ancho lo permite; las cinco puntas entran
// siempre; la zona libre del costado del meñique (o la franja de abajo en pantallas verticales)
// queda para los faroles y el centro queda libre.
import * as THREE from 'three'
import { createRig, poseAt } from './hand.js'

export const FOV = 26
export const OPEN_HEIGHT = 0.78 // fracción del alto para la mano abierta (pedido: 75–80 %)
export const X_LIMIT = 0.94 // margen lateral (NDC)
// Direcciones de cámara para la mano derecha (la izquierda se espeja en X).
export const VIEW_DIRS = {
  dorsal: [-0.38, 0.15, 1], // dorsal oblicua (la del juego): del lado del pulgar y apenas desde arriba
  perfil: [-1, 0.08, 0.1], // perfil radial: se ve el pulgar por fuera del puño y la curva de los dedos
  palma: [0.12, 0.08, -1], // palma: yemas, pulgar cruzado y uñas del lado de afuera
}
export const VIEW_LABELS = { dorsal: 'Dorsal oblicua', perfil: 'Perfil', palma: 'Palma' }

const rig = createRig()
const OPENNESS_SAMPLES = Array.from({ length: 21 }, (_, i) => i / 20)
const WRIST = { p: new THREE.Vector3(0, -0.012, 0.001), r: 0.029, part: 'palma' }
const FOREARM = [new THREE.Vector3(0, -0.03, 0), new THREE.Vector3(0, -0.3, 0)]

// Esferas (centro, radio) que envuelven la mano en cada apertura; la izquierda, espejada.
const SPHERES = new Map()
export function handSpheres(o, side = 'derecha') {
  const key = `${o.toFixed(3)}:${side}`
  if (SPHERES.has(key)) return SPHERES.get(key)
  const w = poseAt(rig, o)
  const out = []
  for (const b of rig.bones) {
    if (b.name === 'mano') continue
    const steps = 3
    const part = b.name.endsWith('pulgar') ? 'pulgar' : 'dedos'
    for (let i = 0; i <= steps; i++) out.push({ p: w[b.name].head.clone().lerp(w[b.name].tail, i / steps), r: b.radius, part })
    if (b.name.startsWith('dist_')) {
      // Yema: la malla redondea la punta y suma la uña más allá del extremo del hueso.
      const dir = w[b.name].tail.clone().sub(w[b.name].head).normalize()
      out.push({ p: w[b.name].tail.clone().addScaledVector(dir, b.radius * 0.9), r: b.radius * 1.1, part })
    }
  }
  // Palma: cuatro esquinas de la caja de los metacarpianos.
  for (const [x, y] of [[-0.036, -0.02], [0.036, -0.02], [-0.04, 0.07], [0.038, 0.07]]) out.push({ p: new THREE.Vector3(x, y, 0.001), r: 0.014, part: 'palma' })
  out.push(WRIST)
  if (side === 'izquierda') out.forEach((s, i) => (out[i] = { ...s, p: s.p.clone().setX(-s.p.x) }))
  SPHERES.set(key, out)
  return out
}

export function viewDirection(view = 'dorsal', side = 'derecha') {
  const d = VIEW_DIRS[view] ?? VIEW_DIRS.dorsal
  return new THREE.Vector3(side === 'izquierda' ? -d[0] : d[0], d[1], d[2]).normalize()
}

function basisFor(dir) {
  const fwd = dir.clone().negate()
  const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize()
  const up = new THREE.Vector3().crossVectors(right, fwd).normalize()
  return { fwd, right, up }
}

// Proyección en perspectiva (NDC) con la cámara {position, fwd, right, up, fov, aspect}.
export function projectPoint(cam, p) {
  const v = p.clone().sub(cam.position)
  const z = v.dot(cam.fwd)
  const t = Math.tan((cam.fov / 2) * (Math.PI / 180))
  return { x: v.dot(cam.right) / (z * t * cam.aspect), y: v.dot(cam.up) / (z * t), z }
}

// Rectángulo en pantalla (NDC) de un conjunto de esferas.
export function screenRect(cam, spheres) {
  const r = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
  const t = Math.tan((cam.fov / 2) * (Math.PI / 180))
  for (const s of spheres) {
    const q = projectPoint(cam, s.p)
    const ry = (s.r * 1.12) / (q.z * t) // 12 % de margen: la piel cubre un poco más que los huesos
    const rx = ry / cam.aspect
    r.minX = Math.min(r.minX, q.x - rx)
    r.maxX = Math.max(r.maxX, q.x + rx)
    r.minY = Math.min(r.minY, q.y - ry)
    r.maxY = Math.max(r.maxY, q.y + ry)
  }
  return r
}

export function rangeSpheres(side, range = OPENNESS_SAMPLES) {
  return range.flatMap((o) => handSpheres(o, side))
}

// width, height: px del lienzo. insets: px reservados arriba y abajo (carteles y botones).
export function computeFraming({ width = 1280, height = 720, side = 'derecha', view = 'dorsal', insets = {} } = {}) {
  const aspect = width / Math.max(1, height)
  const top = Math.min(Math.max(insets.top ?? 0, 0), height * 0.4)
  // Abajo solo se reserva la mitad: el borde inferior del recorrido es la muñeca, que puede quedar
  // bajo la barra de contadores (el pedido es «muñeca apenas visible»); dedos y pulgar, nunca.
  const bottom = Math.min(Math.max(insets.bottom ?? 0, 0), height * 0.4) * 0.5
  const safeTop = 1 - (2 * top) / height
  const safeBottom = -1 + (2 * bottom) / height
  const sign = side === 'izquierda' ? -1 : 1 // + = el meñique queda a la derecha de la pantalla
  const dir = viewDirection(view, side)
  const { fwd, right, up } = basisFor(dir)
  const all = rangeSpheres(side)
  const open = handSpheres(1, side)
  const center = new THREE.Vector3()
  for (const s of all) center.add(s.p)
  center.divideScalar(all.length)

  const t = Math.tan((FOV / 2) * (Math.PI / 180))
  let dist = 0.6
  let target = center.clone()
  let cam = null
  let rect = null
  let openRect = null
  // Iteración: distancia para que la mano abierta mida OPEN_HEIGHT del alto (o lo que entre) y
  // corrimiento para ubicar el recorrido completo en la zona segura.
  for (let k = 0; k < 8; k++) {
    cam = { position: target.clone().addScaledVector(dir, dist), fwd, right, up, fov: FOV, aspect }
    rect = screenRect(cam, all)
    openRect = screenRect(cam, open)
    const openH = (openRect.maxY - openRect.minY) / 2
    const rangeH = (rect.maxY - rect.minY) / (safeTop - safeBottom)
    const rangeW = (rect.maxX - rect.minX) / (2 * X_LIMIT)
    const scale = Math.max(openH / OPEN_HEIGHT, rangeH / 0.97, rangeW)
    dist *= scale
    cam = { position: target.clone().addScaledVector(dir, dist), fwd, right, up, fov: FOV, aspect }
    rect = screenRect(cam, all)
    // Vertical: centrado en la zona segura. Horizontal: el lado del pulgar más cerca del borde,
    // así el costado del meñique queda libre para los faroles (si sobra ancho).
    const wNdc = rect.maxX - rect.minX
    const free = Math.max(0, 2 * X_LIMIT - wNdc)
    const thumbMargin = free * 0.3
    const wantMinX = sign > 0 ? -X_LIMIT + thumbMargin : X_LIMIT - thumbMargin - wNdc
    const dx = rect.minX - wantMinX
    const dy = (rect.minY + rect.maxY) / 2 - (safeTop + safeBottom) / 2
    const depth = dist
    target.addScaledVector(right, dx * depth * t * aspect).addScaledVector(up, dy * depth * t)
  }
  cam = { position: target.clone().addScaledVector(dir, dist), fwd, right, up, fov: FOV, aspect }
  rect = screenRect(cam, all)
  openRect = screenRect(cam, open)
  const fist = screenRect(cam, handSpheres(0, side))
  const fingersRect = screenRect(cam, all.filter((q) => q.part === 'dedos'))
  const palmRect = screenRect(cam, all.filter((q) => q.part === 'palma'))
  const thumbRect = screenRect(cam, all.filter((q) => q.part === 'pulgar'))
  const forearm = FOREARM.map((p) => projectPoint(cam, side === 'izquierda' ? p.clone().setX(-p.x) : p))
  const forearmHalf = 0.034 / (forearm[0].z * t * aspect)
  return {
    camera: cam,
    target,
    distance: dist,
    aspect,
    side,
    view,
    sign,
    safe: { top: safeTop, bottom: safeBottom },
    rangeRect: rect,
    openRect,
    fistRect: fist,
    fingersRect,
    thumbRect,
    palmRect,
    openHeight: (openRect.maxY - openRect.minY) / 2,
    forearm: { x: forearm[0].x, half: forearmHalf },
  }
}

// Puntos de la tira de luces (NDC), repartidos en los tramos libres.
export function stripPoints(strip, total) {
  if (!strip) return []
  const lengths = strip.segments.map(([a, b]) => b - a)
  const sum = lengths.reduce((a, b) => a + b, 0)
  const out = []
  for (let i = 0; i < total; i++) {
    let u = total === 1 ? sum / 2 : (sum * i) / (total - 1)
    let k = 0
    while (k < lengths.length - 1 && u > lengths[k]) u -= lengths[k++]
    const [a, b] = strip.segments[k]
    const t = lengths[k] ? u / lengths[k] : 0.5
    out.push({ x: a + (b - a) * t, y: strip.y - Math.sin(Math.PI * t) * strip.dot * 1.5 })
  }
  return out
}

// Lugares libres para los faroles (NDC). Se prueban dos zonas y se usa la que tiene más lugar:
// la columna del costado del meñique (arriba del horizonte) y, en pantallas angostas, la esquina
// de arriba del lado del pulgar (al costado del índice y por encima del pulgar en todo el recorrido).
export const LANTERN_H = 0.28 // alto de un farol con hilo y borla (fracción de NDC: ~14 % del alto)
export function lanternLayout(framing, { total = 6 } = {}) {
  const { rangeRect: r, fingersRect: f, thumbRect: th, sign, aspect } = framing
  const gap = 0.05
  const horizon = -0.5
  const yTop = Math.min(0.84, framing.safe.top - 0.03)
  const regions = []
  if (sign > 0) {
    regions.push({ kind: 'costado', x0: r.maxX + gap, x1: X_LIMIT, y0: horizon + 0.1, y1: yTop })
    regions.push({ kind: 'esquina', x0: -X_LIMIT, x1: f.minX - gap, y0: th.maxY + gap, y1: yTop })
  } else {
    regions.push({ kind: 'costado', x0: -X_LIMIT, x1: r.minX - gap, y0: horizon + 0.1, y1: yTop })
    regions.push({ kind: 'esquina', x0: f.maxX + gap, x1: X_LIMIT, y0: th.maxY + gap, y1: yTop })
  }
  let best = null
  for (const reg of regions) {
    const W = reg.x1 - reg.x0
    const Hh = reg.y1 - reg.y0
    // El farol se achica si la zona es chica (hasta la mitad), nunca se superpone.
    let h = LANTERN_H
    let cols = 0
    let rows = 0
    for (; h >= LANTERN_H * 0.5; h *= 0.9) {
      const w = (h * 0.62) / aspect
      cols = Math.min(3, Math.floor(W / (w * 1.25)))
      rows = Math.floor(Hh / (h * 1.04))
      if (cols >= 1 && rows >= 1) break
    }
    const capacity = cols >= 1 && rows >= 1 ? Math.min(cols * rows, 12) : 0
    const score = capacity * 10 + (reg.kind === 'costado' ? 1 : 0)
    if (!best || score > best.score) best = { ...reg, h, cols, rows, capacity, score }
  }
  const { h, cols, rows, capacity } = best
  const W = best.x1 - best.x0
  const lanternW = (h * 0.62) / aspect
  const slots = []
  const stripMode = total > capacity
  const n = stripMode ? Math.min(1, capacity) : total
  const usedCols = Math.max(1, Math.min(cols, Math.ceil(n / rows)))
  for (let i = 0; i < n; i++) {
    const c = Math.floor(i / rows)
    const row = i % rows
    const cx = best.x0 + (W * (c + 0.5)) / usedCols
    const stagger = usedCols > 1 && c % 2 ? h * 0.3 : 0
    const cy = Math.max(best.y1 - h * (row + 0.5) - stagger, best.y0 + h / 2)
    slots.push({ x: cx, y: cy, h: h * 0.9 })
  }
  let strip = null
  if (stripMode && capacity) {
    // Tira de luces debajo del farol grande (o encima si no hay lugar), dentro de la misma zona.
    const yBelow = best.y1 - h * 1.15
    const y = yBelow - 0.04 > best.y0 ? yBelow : Math.min(best.y1 - 0.03, best.y1)
    const segW = W - lanternW * 0.3
    strip = { segments: [[best.x0 + lanternW * 0.15, best.x0 + lanternW * 0.15 + segW]], y, dot: Math.max(0.006, Math.min(0.03, (segW / total) * 0.55)) }
  }
  return { kind: best.kind, horizon, capacity, slots, strip, region: { x0: best.x0, x1: best.x1, y0: best.y0, y1: best.y1 }, lanternH: h }
}
