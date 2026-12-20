// Encuadre fijo de la muñeca y del rincón del zorro (sin DOM ni WebGL: se prueba con node). La
// cámara se calcula una sola vez para todo el recorrido del plan: no hay zoom ni movimiento que
// acompañe el vaivén.
//
// Mundo: Y arriba. El modelo (arm.js: Y hacia los dedos, Z al dorso) se apoya con la palma hacia
// abajo y los dedos hacia −Z; la izquierda se espeja en X.
// Reglas (vista dorsal, la del juego):
// - Cámara fija desde arriba, centrada sobre el dorso. Con la mano alineada los dedos apuntan al
//   borde superior y el antebrazo entra por el borde inferior (el codo queda afuera de la pantalla).
//   En la mano derecha el pulgar queda a la izquierda; en la izquierda, a la derecha.
// - La mano, el pulgar, las puntas y la muñeca entran siempre, con margen, en los dos extremos del
//   recorrido del plan (con 5° más de cada lado).
// - El zorro y la bufanda van en un rincón aparte: al costado derecho en pantallas anchas y en una
//   franja de arriba en las verticales. Nunca tocan ni tapan la mano ni la muñeca.
// Vista de perfil (revisión): desde el lado del pulgar, a la altura de la mano; se ve si la mano
// sube, cae o se da vuelta. Ahí no hay bosque.
import * as THREE from 'three'
import { createRig, poseAt } from './arm.js'
import { normalizeRange, RANGE_LIMITS } from './clips.js'

export const FOV = 30
export const X_LIMIT = 0.94 // margen lateral (NDC)
export const TOP_MARGIN = 0.06 // margen sobre las puntas de los dedos (NDC)
export const RANGE_PAD = 5 // grados de más a cada lado del recorrido del plan
export const WIDE_ASPECT = 1.1 // desde acá el rincón del zorro va al costado

// Modelo (arm.js) → mundo: X igual, Y (dedos) → −Z, Z (dorso) → +Y.
export const MODEL_TO_WORLD = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0))
export function modelToWorld(p, side = 'derecha') {
  const q = p.clone()
  if (side === 'izquierda') q.x = -q.x
  return q.applyMatrix4(MODEL_TO_WORLD)
}

// Direcciones de cámara (desde el blanco hacia la cámara, mundo, mano derecha) y «arriba» de la
// pantalla. Dorsal: desde arriba con los dedos hacia el borde superior (−Z del mundo). Perfil: desde
// el lado del pulgar (−X), apenas desde arriba.
export const VIEW_DIRS = {
  dorsal: { dir: [0, 1, 0.0001], upHint: [0, 0, -1] },
  perfil: { dir: [-1, 0.1, 0.02], upHint: [0, 1, 0] },
}
export const VIEW_LABELS = { dorsal: 'Dorsal (la del juego)', perfil: 'Perfil' }

export function viewDirection(view = 'dorsal', side = 'derecha') {
  const v = VIEW_DIRS[view] ?? VIEW_DIRS.dorsal
  const d = new THREE.Vector3(...v.dir).normalize()
  if (side === 'izquierda') d.x = -d.x
  return { dir: d, upHint: new THREE.Vector3(...v.upHint) }
}

function basisFor(dir, upHint) {
  const fwd = dir.clone().negate()
  const right = new THREE.Vector3().crossVectors(fwd, upHint).normalize()
  const up = new THREE.Vector3().crossVectors(right, fwd).normalize()
  return { fwd, right, up }
}

// ---------- volumen de la mano en cada desviación (esferas en el mundo) ----------
const rig = createRig()
// Antebrazo: centro de la sección y radio aproximado (igual que los perfiles de crear_muneca.py).
const FOREARM_PROFILE = [
  [-0.268, 0.0, 0.033],
  [-0.24, -0.002, 0.035],
  [-0.19, -0.001, 0.033],
  [-0.13, 0.001, 0.03],
  [-0.075, 0.002, 0.026],
  [-0.035, 0.002, 0.022],
]
function profileAt(y) {
  const P = FOREARM_PROFILE
  if (y <= P[0][0]) return P[0]
  for (let i = 1; i < P.length; i++) {
    if (y <= P[i][0]) {
      const t = (y - P[i - 1][0]) / (P[i][0] - P[i - 1][0])
      return [y, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * t, P[i - 1][2] + (P[i][2] - P[i - 1][2]) * t]
    }
  }
  return P.at(-1)
}
const SPHERES = new Map()
// part: 'dedos' | 'pulgar' | 'palma' | 'muneca' (tienen que entrar siempre) | 'antebrazo' | 'codo'
export function armSpheres(deviation, side = 'derecha') {
  const key = `${deviation.toFixed(2)}:${side}`
  if (SPHERES.has(key)) return SPHERES.get(key)
  const w = poseAt(rig, deviation)
  const out = []
  for (const b of rig.bones) {
    if (!/^(meta|prox|medi|dist)_/.test(b.name)) continue
    if (b.name.startsWith('meta_') && b.name !== 'meta_pulgar') continue
    const part = b.name.endsWith('pulgar') ? 'pulgar' : 'dedos'
    for (let i = 0; i <= 3; i++) out.push({ p: w[b.name].head.clone().lerp(w[b.name].tail, i / 3), r: b.radius, part })
    if (b.name.startsWith('dist_')) {
      const dir = w[b.name].tail.clone().sub(w[b.name].head).normalize()
      out.push({ p: w[b.name].tail.clone().addScaledVector(dir, b.radius * 0.9), r: b.radius * 1.1, part })
    }
  }
  // Palma: esquinas de la caja de los metacarpianos, con la mano.
  const hand = w.mano.matrix
  const handInv = new THREE.Matrix4().copy(rig.byName.mano.restWorld).invert()
  const palm = (x, y) => new THREE.Vector3(x, y, 0.001).applyMatrix4(handInv.clone().premultiply(hand))
  for (const [x, y] of [[-0.036, 0.0], [0.036, 0.0], [-0.04, 0.07], [0.038, 0.07]]) out.push({ p: palm(x, y), r: 0.015, part: 'palma' })
  // Muñeca: entre el antebrazo y la base de la mano (tiene que verse siempre).
  for (const y of [-0.045, -0.03, -0.015]) out.push({ p: new THREE.Vector3(profileAt(y)[1], y, 0.001), r: profileAt(y)[2], part: 'muneca' })
  // Antebrazo: quieto en toda la vuelta.
  for (let y = -0.268; y <= -0.06 + 1e-9; y += 0.0195) {
    const [, cx, r] = profileAt(y)
    out.push({ p: new THREE.Vector3(cx, y, 0.0008), r, part: y < -0.16 ? 'codo' : 'antebrazo' })
  }
  const world = out.map((s) => ({ ...s, p: modelToWorld(s.p, side) }))
  SPHERES.set(key, world)
  return world
}

// Desviaciones de muestra para encuadrar: el recorrido del plan con RANGE_PAD de más a cada lado.
export function framingDeviations(range = {}) {
  const r = normalizeRange(range)
  const lo = -Math.min(RANGE_LIMITS.radialMax, r.radial + RANGE_PAD)
  const hi = Math.min(RANGE_LIMITS.ulnarMax, r.ulnar + RANGE_PAD)
  return Array.from({ length: 9 }, (_, i) => lo + ((hi - lo) * i) / 8)
}
export function rangeSpheres(side, range = {}) {
  return framingDeviations(range).flatMap((d) => armSpheres(d, side))
}

// Proyección en perspectiva (NDC) con la cámara {position, fwd, right, up, fov, aspect}.
export function projectPoint(cam, p) {
  const v = p.clone().sub(cam.position)
  const z = v.dot(cam.fwd)
  const t = Math.tan((cam.fov / 2) * (Math.PI / 180))
  return { x: v.dot(cam.right) / (z * t * cam.aspect), y: v.dot(cam.up) / (z * t), z }
}

export function screenRect(cam, spheres) {
  const r = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }
  const t = Math.tan((cam.fov / 2) * (Math.PI / 180))
  for (const s of spheres) {
    const q = projectPoint(cam, s.p)
    const ry = (s.r * 1.1) / (q.z * t) // 10 % de margen: la piel cubre un poco más que los huesos
    const rx = ry / cam.aspect
    r.minX = Math.min(r.minX, q.x - rx)
    r.maxX = Math.max(r.maxX, q.x + rx)
    r.minY = Math.min(r.minY, q.y - ry)
    r.maxY = Math.max(r.maxY, q.y + ry)
  }
  return r
}

// Rincón del zorro (NDC) según la forma de la pantalla: costado derecho (anchas) o franja de arriba.
export function cornerFor(aspect, safe) {
  if (aspect >= WIDE_ASPECT) {
    const w = Math.min(0.78, Math.max(0.5, 0.5 + (aspect - WIDE_ASPECT) * 0.25))
    return { kind: 'costado', x0: X_LIMIT - w, x1: X_LIMIT, y0: safe.bottom + 0.06, y1: safe.top - 0.04 }
  }
  const h = Math.min(0.62, Math.max(0.44, (safe.top - safe.bottom) * 0.27))
  return { kind: 'arriba', x0: -X_LIMIT, x1: X_LIMIT, y0: safe.top - h, y1: safe.top - 0.02 }
}

// width, height: px del lienzo. insets: px reservados arriba y abajo (carteles y botones).
export function computeFraming({ width = 1280, height = 720, side = 'derecha', view = 'dorsal', insets = {}, range = {} } = {}) {
  const aspect = width / Math.max(1, height)
  const top = Math.min(Math.max(insets.top ?? 0, 0), height * 0.4)
  const bottom = Math.min(Math.max(insets.bottom ?? 0, 0), height * 0.4)
  const safe = { top: 1 - (2 * top) / height, bottom: -1 + (2 * bottom) / height }
  const game = view !== 'perfil'
  const corner = game ? cornerFor(aspect, safe) : null
  const GAP = 0.06
  // Zona de la mano (NDC).
  const zone = {
    x0: -X_LIMIT,
    x1: corner?.kind === 'costado' ? corner.x0 - GAP : X_LIMIT,
    y0: safe.bottom + 0.04,
    y1: (corner?.kind === 'arriba' ? corner.y0 - GAP : safe.top) - TOP_MARGIN,
  }
  const { dir, upHint } = viewDirection(view, side)
  const { fwd, right, up } = basisFor(dir, upHint)
  const all = rangeSpheres(side, range)
  // Lo que tiene que entrar siempre: la mano y la muñeca (en dorsal) o todo el brazo (perfil).
  const must = game ? all.filter((s) => s.part !== 'antebrazo' && s.part !== 'codo') : all
  const center = new THREE.Vector3()
  for (const s of must) center.add(s.p)
  center.divideScalar(must.length)

  const t = Math.tan((FOV / 2) * (Math.PI / 180))
  let dist = 0.8
  const target = center.clone()
  let cam = null
  const camAt = () => ({ position: target.clone().addScaledVector(dir, dist), fwd, right, up, fov: FOV, aspect })
  for (let k = 0; k < 12; k++) {
    cam = camAt()
    const m = screenRect(cam, must)
    const scale = Math.max((m.maxX - m.minX) / (zone.x1 - zone.x0), (m.maxY - m.minY) / (zone.y1 - zone.y0))
    dist *= scale
    cam = camAt()
    const h = screenRect(cam, must)
    // Dorsal: las puntas contra el margen de arriba y la mano centrada en su zona a lo ancho.
    // Perfil: todo centrado.
    const dx = (h.minX + h.maxX) / 2 - (zone.x0 + zone.x1) / 2
    const dy = game ? h.maxY - zone.y1 : (h.minY + h.maxY) / 2 - (zone.y0 + zone.y1) / 2
    target.addScaledVector(right, dx * dist * t * aspect).addScaledVector(up, dy * dist * t)
  }
  cam = camAt()
  const parts = (...names) => screenRect(cam, all.filter((q) => names.includes(q.part)))
  const handRect = parts('dedos', 'pulgar', 'palma')
  const elbow = projectPoint(cam, modelToWorld(new THREE.Vector3(0, -0.285, 0), side))
  const centerPose = screenRect(cam, armSpheres(0, side).filter((s) => ['dedos', 'pulgar', 'palma'].includes(s.part)))
  return {
    camera: cam,
    target,
    distance: dist,
    aspect,
    side,
    view,
    sign: side === 'izquierda' ? -1 : 1, // + = el meñique hacia la derecha de la pantalla
    safe,
    zone,
    corner,
    rangeRect: screenRect(cam, must),
    handRect,
    fingersRect: parts('dedos'),
    thumbRect: parts('pulgar'),
    palmRect: parts('palma'),
    wristRect: parts('muneca'),
    forearmRect: parts('antebrazo'),
    elbow: { x: elbow.x, y: elbow.y },
    handHeight: (centerPose.maxY - centerPose.minY) / 2,
    handWidth: (centerPose.maxX - centerPose.minX) / 2,
  }
}

// ---------- rincón del zorro: bufanda, hilo, zorro y montañas (NDC) ----------
// La bufanda cuelga en vertical y se teje de arriba hacia abajo: cada vuelta completa suma una
// franja (una fila a lo ancho). El hilo cruza la fila de un borde al otro, en el mismo sentido en
// pantalla que la mano: hacia el meñique a la ida y hacia el pulgar al regreso. Con pocas vueltas
// las franjas llenan el largo de la bufanda (con una sola vuelta, la bufanda queda completa); con
// muchas se ven solo las últimas MAX_ROWS y el contador lleva la cuenta.
export const MAX_ROWS = 12
export function forestLayout(framing, { total = 6 } = {}) {
  const c = framing.corner
  if (!c) return null
  const { aspect } = framing
  const W = c.x1 - c.x0
  const H = c.y1 - c.y0
  const rowsShown = Math.min(Math.max(1, total), MAX_ROWS)
  let scarf
  let fox
  if (c.kind === 'costado') {
    // Bufanda a la izquierda del rincón, colgando de arriba; el zorro sentado a su derecha, abajo.
    const sw = Math.min(W * 0.34, (0.2 * 1.6) / aspect + 0.1)
    const sx0 = c.x0 + W * 0.08
    scarf = { x0: sx0, x1: sx0 + sw, y0: c.y0 + H * 0.3, y1: c.y1 - H * 0.08 }
    fox = { x: c.x0 + W * 0.7, y: c.y0 + H * 0.12, h: Math.min(0.42, H * 0.34) }
  } else {
    // Franja de arriba: la bufanda en el centro y el zorro a un costado (del lado del pulgar no
    // hace falta: la franja está por encima de toda la mano).
    const sh = H * 0.84
    const sw = Math.min(W * 0.36, sh * 0.62 / aspect + 0.12)
    const sx0 = c.x0 + W * 0.18
    scarf = { x0: sx0, x1: sx0 + sw, y0: c.y0 + H * 0.06, y1: c.y0 + H * 0.06 + sh }
    fox = { x: c.x0 + W * 0.74, y: c.y0 + H * 0.06, h: Math.min(0.42, H * 0.7) }
  }
  const rowH = (scarf.y1 - scarf.y0) / rowsShown
  // Fila «index» (0 = la primera) dentro de la ventana visible que empieza en «first».
  const rowRect = (index, first = 0) => {
    const k = index - first
    return { x0: scarf.x0, x1: scarf.x1, y1: scarf.y1 - rowH * k, y0: scarf.y1 - rowH * (k + 1) }
  }
  return { corner: c, scarf, fox, rowsShown, rowH, rowRect, windowed: total > MAX_ROWS, horizon: c.kind === 'costado' ? 0.1 : c.y0 + H * 0.35 }
}

// Primera fila visible: con muchas vueltas la ventana sigue a la fila que se está tejiendo.
export function firstRow(total, shown, knitted) {
  if (total <= shown) return 0
  return Math.min(Math.max(0, knitted - shown + 1), total - shown)
}
