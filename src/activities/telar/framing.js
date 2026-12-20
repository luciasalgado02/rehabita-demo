// Encuadre fijo de «El telar del sol»: una sola mano en primer plano, vista palmar en tres cuartos
// (la cámara se corre hacia el lado del pulgar para que la «O» de cada pinza se vea abierta), con la
// muñeca entrando por el borde de abajo. La mano ocupa la mayor parte del espacio libre; el telar va
// en una zona secundaria de abajo (al costado del meñique) y nunca invade la palma ni las yemas.
// La cámara no se mueve durante la actividad: el encuadre se calcula una vez con todas las poses de
// las cuatro pinzas y del reposo. Lógica pura (sin DOM): sirve para las pruebas con node.
import * as THREE from 'three'
import { createRig, pinchAngles, solvePose, FINGERS, WRIST_Y } from './hand.js'

export const FOV = 26
// Dirección desde la mano hacia la cámara (mano derecha; la izquierda se espeja en X): del lado de la
// palma (−Z), corrida hacia el pulgar (−X) para que la «O» de cada pinza se vea abierta, y apenas desde
// arriba.
export const VIEW = { yaw: 50, pitch: 8 }
const DEG = Math.PI / 180

// Puntos de la mano en todas las poses (reposo y máximo acercamiento de cada pareja), con su radio.
let cache = null
export function handPoints() {
  if (cache) return cache
  const rig = createRig()
  const pts = []
  const poses = [pinchAngles(null, 0), ...FINGERS.flatMap((f) => [pinchAngles(f, 1), pinchAngles(f, 0, { lift: 1 })])]
  for (const pose of poses) {
    const w = solvePose(rig, pose)
    for (const b of rig.bones) {
      if (b.name.startsWith('giro') || b.name === 'antebrazo' || b.name === 'muneca') continue
      const r = b.name === 'mano' ? 0.036 : b.radius
      for (const p of [w[b.name].head, w[b.name].tail]) pts.push({ p: p.clone(), r, bone: b.name })
    }
  }
  // Palma: las cuatro esquinas (los huesos no marcan su ancho).
  for (const [x, y] of [[-0.036, -0.005], [0.036, -0.005], [-0.04, 0.09], [0.038, 0.085]]) pts.push({ p: new THREE.Vector3(x, y, 0), r: 0.014, bone: 'palma' })
  // Muñeca: donde la mano entra por abajo.
  pts.push({ p: new THREE.Vector3(0, WRIST_Y, 0), r: 0.028, bone: 'muneca' })
  cache = pts
  return pts
}

export function cameraBasis(side = 'derecha') {
  const s = side === 'izquierda' ? -1 : 1
  const toCam = new THREE.Vector3(-Math.sin(VIEW.yaw * DEG) * s * Math.cos(VIEW.pitch * DEG), Math.sin(VIEW.pitch * DEG), -Math.cos(VIEW.yaw * DEG) * Math.cos(VIEW.pitch * DEG)).normalize()
  const fwd = toCam.clone().negate()
  const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize()
  const up = new THREE.Vector3().crossVectors(right, fwd).normalize()
  return { fwd, right, up, toCam }
}

// Zonas de la pantalla (NDC, −1..1): la franja de arriba (consignas) y la de abajo (contadores y
// botones) quedan libres. Apaisado: mano a la derecha del centro y telar abajo a la izquierda (lado del
// meñique de la mano derecha); vertical: mano arriba y telar abajo, debajo de la mano.
export function layoutFor({ width = 1280, height = 720, insets = { top: 0, bottom: 0 }, side = 'derecha' } = {}) {
  const aspect = width / height
  const top = 1 - (2 * (insets.top ?? 0)) / height
  const bottom = -1 + (2 * (insets.bottom ?? 0)) / height
  const s = side === 'izquierda' ? -1 : 1
  if (aspect >= 1) {
    // La muñeca se apoya en el borde de abajo de la zona libre: el antebrazo sigue por detrás de la
    // franja de abajo y sale de cuadro.
    const hand = { minX: -0.42 * s, maxX: 0.98 * s, minY: Math.max(-1, bottom - 0.1), maxY: top - 0.02 }
    const loom = { minX: -0.97, maxX: -0.47, minY: bottom + 0.03, maxY: bottom + 0.03 + Math.min(0.9, 0.5 * aspect * 0.9) }
    if (s < 0) {
      ;[hand.minX, hand.maxX] = [Math.min(hand.minX, hand.maxX), Math.max(hand.minX, hand.maxX)]
      ;[loom.minX, loom.maxX] = [-loom.maxX, -loom.minX]
    }
    return { aspect, orientation: 'apaisado', hand, loom, top, bottom }
  }
  // Vertical: el telar abajo y la mano encima; el antebrazo baja por detrás del telar (la palma y las
  // yemas quedan siempre por encima, con un margen).
  const loomH = Math.min(0.46, (top - bottom) * 0.27)
  const loom = { minX: -0.62, maxX: 0.62, minY: bottom + 0.03, maxY: bottom + 0.03 + loomH }
  const hand = { minX: -0.96, maxX: 0.96, minY: loom.maxY + 0.1, maxY: top - 0.02 }
  return { aspect, orientation: 'vertical', hand, loom, top, bottom, wristOff: true }
}

function project(points, cam, aspect) {
  const t = Math.tan((FOV / 2) * DEG)
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  const out = []
  for (const { p, r, bone } of points) {
    const d = p.clone().sub(cam.position)
    const z = d.dot(cam.fwd)
    const x = d.dot(cam.right) / (z * t * aspect)
    const y = d.dot(cam.up) / (z * t)
    const rx = r / (z * t * aspect)
    const ry = r / (z * t)
    out.push({ x, y, rx, ry, bone })
    if (bone === 'muneca') {
      minY = Math.min(minY, y)
      continue
    }
    minX = Math.min(minX, x - rx)
    maxX = Math.max(maxX, x + rx)
    minY = Math.min(minY, y - ry)
    maxY = Math.max(maxY, y + ry)
  }
  return { rect: { minX, maxX, minY, maxY }, out }
}

// Cámara que hace entrar la mano en su zona: el alto lo deciden los dedos y la muñeca (que queda en
// el borde de abajo), el ancho no puede pasarse de la zona.
export function computeFraming(opts = {}) {
  const lay = layoutFor(opts)
  const { aspect, hand: zone } = lay
  const basis = cameraBasis(opts.side)
  const pts = handPoints()
  const center = new THREE.Vector3(0, 0.07, -0.02)
  const cam = { ...basis, position: new THREE.Vector3() }
  let distance = 0.6
  let shift = new THREE.Vector3()
  for (let it = 0; it < 8; it++) {
    cam.position.copy(center).add(shift).addScaledVector(basis.toCam, distance)
    const { rect } = project(pts, cam, aspect)
    const zw = zone.maxX - zone.minX
    const zh = zone.maxY - zone.minY
    const k = Math.max((rect.maxX - rect.minX) / zw, (rect.maxY - rect.minY) / zh)
    distance *= k
    cam.position.copy(center).add(shift).addScaledVector(basis.toCam, distance)
    const r2 = project(pts, cam, aspect).rect
    // Centrar en X en la zona y apoyar la muñeca en el borde de abajo de la zona.
    const t = Math.tan((FOV / 2) * DEG)
    const dx = ((r2.minX + r2.maxX) / 2 - (zone.minX + zone.maxX) / 2) * distance * t * aspect
    const dy = (r2.minY - zone.minY) * distance * t
    shift = shift.addScaledVector(basis.right, dx).addScaledVector(basis.up, dy)
  }
  cam.position.copy(center).add(shift).addScaledVector(basis.toCam, distance)
  const { rect, out } = project(pts, cam, aspect)
  // El telar ocupa el espacio libre al costado de la mano (apaisado) o debajo (vertical), sin tocarla.
  if (lay.orientation === 'apaisado') {
    const s = opts.side === 'izquierda' ? -1 : 1
    const room = s > 0 ? rect.minX - 0.08 - -0.96 : 0.96 - (rect.maxX + 0.08)
    const w = Math.min(0.8, Math.max(0.35, room))
    const h = Math.min(1.1, (lay.top - lay.bottom) * 0.62, w * aspect * 1.25)
    const x0 = s > 0 ? -0.96 : 0.96 - w
    lay.loom = { minX: x0, maxX: x0 + w, minY: lay.bottom + 0.03, maxY: lay.bottom + 0.03 + h }
  }
  const tipsRect = (names) => {
    const sel = out.filter((o) => names.some((n) => o.bone.includes(n)))
    return { minX: Math.min(...sel.map((o) => o.x - o.rx)), maxX: Math.max(...sel.map((o) => o.x + o.rx)), minY: Math.min(...sel.map((o) => o.y - o.ry)), maxY: Math.max(...sel.map((o) => o.y + o.ry)) }
  }
  return {
    ...lay,
    camera: { position: cam.position.clone(), fwd: basis.fwd.clone(), up: basis.up.clone(), right: basis.right.clone(), aspect },
    distance,
    target: center.clone().add(shift),
    handRect: rect,
    padsRect: tipsRect(['dist_']),
    palmRect: tipsRect(['palma', 'mano']),
  }
}

export const overlaps = (a, b) => a.maxX > b.minX && a.minX < b.maxX && a.maxY > b.minY && a.minY < b.maxY
