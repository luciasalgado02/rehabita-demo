// Encuadre fijo del antebrazo y de la bahía (sin DOM ni WebGL: se prueba con node). La cámara se
// calcula una sola vez para todo el recorrido (de palma abajo a palma arriba): no hay zoom ni
// movimiento que acompañe el giro.
//
// Mundo: Y arriba. El modelo del antebrazo (arm.js: Y hacia los dedos, Z al dorso) se apoya con la
// palma hacia abajo y los dedos hacia −Z; el izquierdo se espeja en X.
// Reglas:
// - Cámara oblicua desde arriba, del lado del meñique (con la palma abajo) y apenas desde atrás: el
//   antebrazo cruza la pantalla con los dedos hacia el borde (derecho para el antebrazo derecho,
//   izquierdo para el izquierdo) y el codo sale por el borde opuesto. En pantallas verticales la
//   cámara se corre hacia atrás y el antebrazo queda en una diagonal suave.
// - La mano, el pulgar y las puntas entran siempre, en todo el giro; el antebrazo se ve hasta la
//   zona del codo, que puede quedar justo afuera del borde (así no parece cortado en el aire).
// - El antebrazo ocupa la franja de abajo; la de arriba queda despejada para el mar, el delfín y
//   las boyas (bayLayout), que nunca tocan ni tapan la mano.
import * as THREE from 'three'
import { createRig, poseAt, aroundAxis, twistFraction, AXIS } from './arm.js'

export const FOV = 30
export const X_LIMIT = 0.92 // margen lateral (NDC) para dedos y pulgar
export const ARM_SHARE = 0.6 // parte de la zona segura (desde abajo) que puede ocupar el antebrazo
export const THETA_SAMPLES = Array.from({ length: 13 }, (_, i) => i * 15)

// Modelo (arm.js) → mundo: X igual, Y (dedos) → −Z, Z (dorso) → +Y.
export const MODEL_TO_WORLD = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0))
export function modelToWorld(p, side = 'derecha') {
  const q = p.clone()
  if (side === 'izquierda') q.x = -q.x
  return q.applyMatrix4(MODEL_TO_WORLD)
}

// Direcciones de cámara (desde el blanco hacia la cámara, mundo, antebrazo derecho).
export const VIEW_DIRS = {
  oblicua: { wide: [0.66, 0.66, 0.22], narrow: [0.4, 0.72, 0.58] }, // la del juego
  superior: { wide: [0.04, 1, 0.02], narrow: [0.04, 1, 0.02], upHint: [-1, 0, 0] }, // desde arriba
  lateral: { wide: [1, 0.12, 0.06], narrow: [1, 0.12, 0.06] }, // de costado: se ve si el codo sube o la mano se dobla
}
export const VIEW_LABELS = { oblicua: 'Oblicua (la del juego)', superior: 'Superior', lateral: 'Lateral' }

export function viewDirection(view = 'oblicua', side = 'derecha', aspect = 16 / 9) {
  const v = VIEW_DIRS[view] ?? VIEW_DIRS.oblicua
  const t = Math.min(Math.max((aspect - 0.6) / 0.8, 0), 1)
  const d = new THREE.Vector3(...v.narrow).lerp(new THREE.Vector3(...v.wide), t).normalize()
  if (side === 'izquierda') d.x = -d.x
  const up = new THREE.Vector3(...(v.upHint ?? [0, 1, 0]))
  if (side === 'izquierda') up.x = -up.x
  return { dir: d, upHint: up }
}

function basisFor(dir, upHint) {
  const fwd = dir.clone().negate()
  const right = new THREE.Vector3().crossVectors(fwd, upHint).normalize()
  const up = new THREE.Vector3().crossVectors(right, fwd).normalize()
  return { fwd, right, up }
}

// ---------- volumen del antebrazo en cada giro (esferas en el mundo) ----------
const rig = createRig()
// Antebrazo: centro de la sección y radio aproximado (igual que los perfiles de crear_antebrazo.py).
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
const AXIS_LEN = AXIS.wrist.distanceTo(AXIS.elbow)
const SPHERES = new Map()
// part: 'dedos' | 'pulgar' | 'palma' | 'antebrazo' | 'codo' (el extremo, que puede salir del borde)
export function armSpheres(theta, side = 'derecha') {
  const key = `${theta.toFixed(2)}:${side}`
  if (SPHERES.has(key)) return SPHERES.get(key)
  const w = poseAt(rig, theta)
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
  // Palma y muñeca: esquinas de la caja de los metacarpianos, giradas con la mano.
  const hand = w.mano.matrix
  for (const [x, y] of [[-0.036, -0.01], [0.036, -0.01], [-0.04, 0.07], [0.038, 0.07]]) out.push({ p: new THREE.Vector3(x, y, 0.001).applyMatrix4(hand), r: 0.015, part: 'palma' })
  // Antebrazo: la sección gira según el reparto de la torsión.
  for (let y = -0.268; y <= -0.03 + 1e-9; y += 0.0195) {
    const [, cx, r] = profileAt(y)
    const u = (y - AXIS.elbow.y) / AXIS_LEN
    const c = aroundAxis(new THREE.Vector3(cx, y, 0.0008), theta * twistFraction(u))
    out.push({ p: c, r, part: y < -0.2 ? 'codo' : 'antebrazo' })
  }
  const world = out.map((s) => ({ ...s, p: modelToWorld(s.p, side) }))
  SPHERES.set(key, world)
  return world
}
export function rangeSpheres(side, thetas = THETA_SAMPLES) {
  return thetas.flatMap((t) => armSpheres(t, side))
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

// width, height: px del lienzo. insets: px reservados arriba y abajo (carteles y botones).
export function computeFraming({ width = 1280, height = 720, side = 'derecha', view = 'oblicua', insets = {} } = {}) {
  const aspect = width / Math.max(1, height)
  const top = Math.min(Math.max(insets.top ?? 0, 0), height * 0.4)
  const bottom = Math.min(Math.max(insets.bottom ?? 0, 0), height * 0.4)
  const safeTop = 1 - (2 * top) / height
  const safeBottom = -1 + (2 * bottom) / height
  // En las vistas de revisión no hay bahía: el antebrazo usa toda la altura.
  const armTop = safeBottom + (safeTop - safeBottom) * (view === 'oblicua' ? ARM_SHARE : 0.94)
  const sign = side === 'izquierda' ? -1 : 1 // + = los dedos hacia la derecha de la pantalla
  const { dir, upHint } = viewDirection(view, side, aspect)
  const { fwd, right, up } = basisFor(dir, upHint)
  const all = rangeSpheres(side)
  const handParts = all.filter((s) => s.part === 'dedos' || s.part === 'pulgar' || s.part === 'palma')
  const visibleArm = all.filter((s) => s.part !== 'codo')
  const center = new THREE.Vector3()
  for (const s of handParts) center.add(s.p)
  center.divideScalar(handParts.length)

  const t = Math.tan((FOV / 2) * (Math.PI / 180))
  let dist = 0.8
  const target = center.clone()
  let cam = null
  const camAt = () => ({ position: target.clone().addScaledVector(dir, dist), fwd, right, up, fov: FOV, aspect })
  // El codo puede salir hasta EDGE por el borde; la mano entra en [−X_LIMIT, X_LIMIT] × [abajo, armTop].
  const EDGE = 1.3
  for (let k = 0; k < 10; k++) {
    cam = camAt()
    const hand = screenRect(cam, handParts)
    const arm = screenRect(cam, all)
    const vis = screenRect(cam, visibleArm)
    const scale = Math.max(
      (hand.maxX - hand.minX) / (2 * X_LIMIT),
      (hand.maxY - hand.minY) / (armTop - safeBottom),
      (vis.maxY - vis.minY) / (armTop - safeBottom + 0.25), // el antebrazo puede pasar bajo la barra de abajo
      (arm.maxX - arm.minX) / (X_LIMIT + EDGE),
    )
    dist *= scale
    cam = camAt()
    const h = screenRect(cam, handParts)
    const a = screenRect(cam, all)
    // Horizontal: los dedos contra su borde; si el codo queda adentro de la pantalla, todo se corre
    // hacia el lado del codo hasta que salga (sin que la mano pase el margen del otro lado).
    let dx = sign > 0 ? a.maxX - X_LIMIT : a.minX + X_LIMIT
    const elbowIn = sign > 0 ? a.minX - dx > -1.04 : a.maxX - dx < 1.04
    if (elbowIn) {
      const extra = sign > 0 ? a.minX - dx + 1.06 : a.maxX - dx - 1.06
      const room = sign > 0 ? h.minX - dx + X_LIMIT : h.maxX - dx - X_LIMIT
      dx += sign > 0 ? Math.min(extra, room) : Math.max(extra, room)
    }
    // Vertical: la mano centrada en su franja.
    const dy = (h.minY + h.maxY) / 2 - (safeBottom + armTop) / 2
    target.addScaledVector(right, dx * dist * t * aspect).addScaledVector(up, dy * dist * t)
  }
  cam = camAt()
  const rect = screenRect(cam, all)
  const handRect = screenRect(cam, handParts)
  const visibleRect = screenRect(cam, visibleArm)
  const fingersRect = screenRect(cam, all.filter((q) => q.part === 'dedos'))
  const thumbRect = screenRect(cam, all.filter((q) => q.part === 'pulgar'))
  const palmRect = screenRect(cam, all.filter((q) => q.part === 'palma'))
  const forearmRect = screenRect(cam, all.filter((q) => q.part === 'antebrazo'))
  const elbow = projectPoint(cam, modelToWorld(new THREE.Vector3(0, -0.285, 0), side))
  const open = screenRect(cam, armSpheres(0, side).filter((s) => s.part !== 'antebrazo' && s.part !== 'codo'))
  return {
    camera: cam,
    target,
    distance: dist,
    aspect,
    side,
    view,
    sign,
    safe: { top: safeTop, bottom: safeBottom },
    armTop,
    rangeRect: rect,
    handRect,
    visibleRect,
    fingersRect,
    thumbRect,
    palmRect,
    forearmRect,
    elbow: { x: elbow.x, y: elbow.y },
    handHeight: (open.maxY - open.minY) / 2,
    handWidth: (open.maxX - open.minX) / 2,
  }
}

// ---------- bahía: horizonte, camino de boyas y grupo de delfines (NDC) ----------
// La franja del mar va por encima del antebrazo (en todo el giro) y por debajo del horizonte. Las
// boyas siguen una curva suave de izquierda a derecha que se aleja hacia el horizonte (más chicas y
// más arriba); el grupo espera al final. Si hay más vueltas que lugares, se ven solo las próximas.
export const BUOY_H = 0.19 // alto de una boya cercana (fracción de NDC)
export const MAX_VISIBLE = 6
export function bayLayout(framing, { total = 6 } = {}) {
  const { rangeRect: r, safe, aspect } = framing
  const horizon = Math.min(0.8, safe.top - 0.02)
  const y0 = Math.min(Math.max(r.maxY + 0.05, safe.bottom + 0.1), horizon - 0.18)
  const y1 = horizon - 0.05
  const x0 = -X_LIMIT + 0.04
  const x1 = X_LIMIT - 0.04
  const H = Math.max(0.1, y1 - y0)
  const W = x1 - x0
  // Lugares: tantos como entren con una boya y media de separación (máximo MAX_VISIBLE).
  // En pantallas verticales todo se achica con el ancho (el delfín no puede ocupar media pantalla).
  const nearH = Math.min(BUOY_H, H * 0.55, BUOY_H * Math.min(1, aspect / 1.3))
  const spacing = (nearH * 1.6) / aspect + 0.08
  const fit = Math.max(1, Math.min(MAX_VISIBLE, Math.floor(W / spacing)))
  const visible = Math.min(total, fit)
  // Camino: del frente (abajo a la izquierda) al fondo (arriba a la derecha), con una curva suave.
  const point = (u) => ({
    x: x0 + W * (0.16 + 0.76 * u), // el comienzo deja lugar para el delfín, que espera detrás
    y: y0 + H * (0.22 + 0.5 * u + 0.08 * Math.sin(u * Math.PI * 1.5)),
    scale: 1 - 0.38 * u, // más lejos, más chica
  })
  const slots = Array.from({ length: visible }, (_, i) => {
    const u = visible === 1 ? 0.55 : 0.2 + (0.78 * i) / (visible - 1)
    return { ...point(u), u, h: nearH * point(u).scale }
  })
  const start = { ...point(0), u: 0 } // donde espera el delfín antes de la primera boya
  const group = { ...point(1.05), u: 1.05 } // el grupo, un poco más allá de la última boya
  return { horizon, band: { x0, x1, y0, y1 }, slots, start, group, visible, capacity: fit, windowed: total > fit, nearH, point }
}

// Ventana de boyas visibles: con muchas vueltas se ven solo las próximas. reached = boyas ya
// alcanzadas. Devuelve el número (1..total) de la primera boya visible.
export function windowStart(total, visible, reached) {
  if (total <= visible) return 1
  // La última boya alcanzada queda en el primer lugar (el delfín está ahí y se ven las próximas).
  return Math.min(Math.max(1, reached), total - visible + 1)
}
