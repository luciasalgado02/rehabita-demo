// Encuadre de perfil estricto del coro (sin DOM; con Three.js solo para proyectar y probar).
// La cámara mira perpendicular al plano del movimiento, del lado del codo que trabaja: con el codo
// derecho mira desde −X y el avatar queda mirando hacia la derecha de la pantalla; con el izquierdo
// (personaje en espejo) mira desde +X y el avatar mira hacia la izquierda. La figura entera (pelo,
// suelas y punta de los dedos en todas las poses del recorrido) ocupa ~83 % de la altura útil, con
// margen sobre el pelo, bajo las suelas y delante de los dedos cuando el antebrazo queda horizontal.
// El encuadre no cambia durante la sesión: no hay acercamientos al codo.
// El rincón del pájaro (rama y notas) va al costado, delante de la figura y lejos de la mano; si la
// pantalla es angosta (celular vertical) va arriba y la figura se achica de forma pareja.
import * as THREE from 'three'
import { createSkeleton, applyElbowPose, armPoints } from './rig.js'
import { normalizeRange } from './clips.js'

export const FOV = 22
export const FIGURE_SHARE = 0.83 // parte de la altura útil que ocupa la figura (modo costado)
export const STACKED_FIGURE_SHARE = 0.62 // con la rama arriba (figura achicada de forma pareja; deja lugar al cartel)
export const X_LIMIT = 0.94
const CORNER_MIN_WIDTH = 0.58 // ancho mínimo del rincón al costado (NDC)
const CORNER_MIN_PX = 240 // y en píxeles: más angosto, el pájaro y las notas no se leen (celular vertical)
const GAP = 0.06
// Silueta fija del cuerpo de perfil (metros; z hacia delante): talones, punta del calzado, nuca,
// nariz, pelo y suelas, con su margen.
const BODY = { zBack: -0.15, zFront: 0.18, yBottom: -0.04, yTop: 1.84 }
const FINGER_MARGIN = 0.12 // delante de los dedos con el antebrazo horizontal

const sk = createSkeleton()
const armCache = new Map()
// Puntos del brazo activo (codo derecho del modelo) en todas las poses del recorrido.
export function armExtents(range = {}) {
  const r = normalizeRange(range)
  const key = `${r.extension}:${r.flexion}`
  if (armCache.has(key)) return armCache.get(key)
  let zMax = -Infinity
  let yMax = -Infinity
  const pts = []
  for (let i = 0; i <= 24; i++) {
    const th = r.extension + ((r.flexion - r.extension) * i) / 24
    applyElbowPose(sk, th, 'R')
    const p = armPoints(sk, 'R')
    for (const q of [p.elbow, p.wrist, p.knuckles, p.tip]) {
      pts.push({ theta: th, x: q.x, y: q.y, z: q.z })
      zMax = Math.max(zMax, q.z)
      yMax = Math.max(yMax, q.y)
    }
  }
  const out = { zMax, yMax, points: pts }
  armCache.set(key, out)
  return out
}

// Caja de la figura en el plano de perfil (z, y) para un recorrido.
export function figureBox(range = {}) {
  const a = armExtents(range)
  return {
    z0: BODY.zBack,
    z1: Math.max(BODY.zFront, a.zMax + FINGER_MARGIN),
    y0: BODY.yBottom,
    y1: Math.max(BODY.yTop, a.yMax + 0.06),
  }
}

// Dirección de la cámara y sentido en pantalla. sign = +1: el avatar mira a la derecha de la pantalla.
export function sideSetup(side = 'derecha') {
  const right = side !== 'izquierda'
  return { sign: right ? 1 : -1, camDir: right ? 1 : -1, armX: right ? -0.205 : 0.205 }
}

export function computeFraming({ width = 1280, height = 720, side = 'derecha', insets = {}, range = {} } = {}) {
  const aspect = width / Math.max(1, height)
  const top = 1 - (2 * (insets.top ?? 0)) / height
  const bottom = -1 + (2 * (insets.bottom ?? 0)) / height
  const usable = top - bottom
  const box = figureBox(range)
  const bw = box.z1 - box.z0
  const bh = box.y1 - box.y0
  const { sign, camDir } = sideSetup(side)

  // Modo costado: figura al 83 % de la altura útil y el rincón delante de ella.
  let kind = 'costado'
  let hN = FIGURE_SHARE * usable // alto de la figura en NDC
  let wN = ((bw / bh) * hN) / aspect
  let figCenterX = 0
  let figCenterY = bottom + usable / 2
  let corner
  const roomForCorner = 2 * X_LIMIT - wN - GAP
  if (roomForCorner >= CORNER_MIN_WIDTH && (roomForCorner * width) / 2 >= CORNER_MIN_PX) {
    // La figura se corre hacia atrás (lado de la nuca) lo justo para que el rincón tenga lugar.
    const cornerW = Math.min(0.95, roomForCorner)
    const backEdge = -X_LIMIT + Math.max(0, roomForCorner - cornerW) / 2
    figCenterX = backEdge + wN / 2
    const front = backEdge + wN + GAP
    corner = { kind, x0: front, x1: front + cornerW, y0: bottom + usable * 0.34, y1: top - 0.03 }
  } else {
    // Modo arriba: la rama ocupa una franja sobre la cabeza y la figura se achica parejo.
    kind = 'arriba'
    const band = Math.min(0.42, usable * 0.24)
    const rest = usable - band
    hN = Math.min(STACKED_FIGURE_SHARE * usable, 0.96 * rest)
    wN = ((bw / bh) * hN) / aspect
    if (wN > 2 * X_LIMIT) {
      hN *= (2 * X_LIMIT) / wN
      wN = 2 * X_LIMIT
    }
    figCenterX = 0
    figCenterY = bottom + rest / 2
    corner = { kind, x0: -X_LIMIT, x1: X_LIMIT, y0: top - band, y1: top - 0.02 }
  }
  // En pantalla, «delante de la figura» es la derecha con el codo derecho: con el izquierdo se espeja.
  if (sign < 0) {
    figCenterX = -figCenterX
    corner = { ...corner, x0: -corner.x1, x1: -corner.x0 }
  }

  // Cámara: mira a lo largo de ±X sin girar hacia la figura (perpendicular al plano del movimiento).
  const worldPerNdcY = bh / hN
  const tanHalf = Math.tan(((FOV / 2) * Math.PI) / 180)
  const distance = worldPerNdcY / tanHalf
  const zc = (box.z0 + box.z1) / 2
  const yc = (box.y0 + box.y1) / 2
  const camY = yc - figCenterY * worldPerNdcY
  const camZ = zc - sign * figCenterX * worldPerNdcY * aspect
  const cam = new THREE.PerspectiveCamera(FOV, aspect, 0.1, 200)
  cam.position.set(-camDir * distance, camY, camZ)
  cam.up.set(0, 1, 0)
  cam.lookAt(cam.position.x + camDir, camY, camZ)
  cam.updateMatrixWorld(true)
  cam.updateProjectionMatrix()

  const fig = {
    x0: figCenterX - wN / 2,
    x1: figCenterX + wN / 2,
    y0: figCenterY - hN / 2,
    y1: figCenterY + hN / 2,
  }
  const framing = { camera: cam, distance, aspect, side, sign, camDir, kind, top, bottom, usable, box, figure: fig, corner, worldPerNdcY }
  framing.check = checkFraming(framing, range)
  return framing
}

export function projectPoint(cam, p) {
  const v = new THREE.Vector3(p.x, p.y, p.z).project(cam)
  return { x: v.x, y: v.y, z: v.z }
}

// Comprobación con la cámara real: cabeza, suelas, codo y punta de los dedos dentro del cuadro útil,
// fuera del rincón del pájaro, en todas las poses del recorrido (con la perspectiva de verdad).
export function checkFraming(framing, range = {}) {
  const { camera, sign, top, bottom, corner } = framing
  const mx = sign > 0 ? 1 : -1 // personaje en espejo con el codo izquierdo
  const pts = []
  for (const q of armExtents(range).points) pts.push({ ...q, x: q.x * mx, part: 'brazo' })
  const bodyPts = [
    { x: 0, y: 1.8, z: 0, part: 'pelo' },
    { x: 0, y: 1.8, z: -0.12, part: 'pelo' },
    { x: 0.088 * mx, y: 0, z: 0.157, part: 'calzado' },
    { x: -0.088 * mx, y: 0, z: -0.09, part: 'calzado' },
    { x: 0, y: 1.66, z: 0.115, part: 'cabeza' },
  ]
  pts.push(...bodyPts)
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let cornerHits = 0
  for (const p of pts) {
    const s = projectPoint(camera, p)
    minX = Math.min(minX, s.x)
    maxX = Math.max(maxX, s.x)
    minY = Math.min(minY, s.y)
    maxY = Math.max(maxY, s.y)
    if (s.x > corner.x0 && s.x < corner.x1 && s.y > corner.y0 && s.y < corner.y1) cornerHits++
  }
  const heightShare = (projectPoint(camera, { x: 0, y: 1.8, z: 0 }).y - projectPoint(camera, { x: 0, y: 0, z: 0 }).y) / (top - bottom)
  return {
    inside: minX >= -1 && maxX <= 1 && minY >= bottom && maxY <= top,
    rect: { minX, maxX, minY, maxY },
    cornerHits,
    heightShare,
  }
}

// ---------- rincón del pájaro: rama, pájaro y notas (NDC) ----------
// Con pocas vueltas, una nota por vuelta a lo largo de la rama (con una sola, una nota grande que
// completa el coro). Con más de 12, la rama es compacta: 12 lugares que se llenan en proporción y un
// contador.
export const MAX_SLOTS = 12
export function slotsFor(total) {
  return Math.min(Math.max(1, total), MAX_SLOTS)
}
// Cuántos lugares de la rama están llenos con «notes» notas de «total».
export function filledSlots(notes, total) {
  const slots = slotsFor(total)
  if (total <= MAX_SLOTS) return Math.min(notes, total)
  return Math.floor((Math.min(notes, total) * slots) / total)
}

export function chorusLayout(framing, { total = 8 } = {}) {
  const c = framing.corner
  const W = c.x1 - c.x0
  const H = c.y1 - c.y0
  const slots = slotsFor(total)
  const front = framing.sign // la rama sale del lado de la figura hacia el borde
  let branch
  let bird
  if (c.kind === 'costado') {
    const y = c.y0 + H * 0.42
    branch = { x0: c.x0 + W * 0.04, x1: c.x1 - W * 0.02, y }
    bird = { x: front > 0 ? branch.x0 + W * 0.12 : branch.x1 - W * 0.12, y, h: Math.min(0.17, H * 0.2) }
  } else {
    const y = c.y0 + H * 0.3
    branch = { x0: c.x0 + W * 0.05, x1: c.x1 - W * 0.05, y }
    bird = { x: front > 0 ? branch.x0 + W * 0.1 : branch.x1 - W * 0.1, y, h: Math.min(0.18, H * 0.45) }
  }
  // Las notas, sobre la rama, del lado que no ocupa el pájaro. Si no entran en una fila con un tamaño
  // legible (pantalla angosta), se apilan en dos o tres filas.
  const aspect = framing.aspect
  const notesFrom = front > 0 ? bird.x + (bird.h * 0.9) / aspect + 0.02 : branch.x0 + 0.02
  const notesTo = front > 0 ? branch.x1 - 0.02 : bird.x - (bird.h * 0.9) / aspect - 0.02
  const span = Math.max(0.05, notesTo - notesFrom)
  const sizeFor = (rows) => Math.min(0.13, H * 0.22, (span / Math.ceil(slots / rows)) * aspect * 0.85)
  let rows = 1
  while (rows < 3 && sizeFor(rows) < 0.065 && Math.ceil(slots / (rows + 1)) < Math.ceil(slots / rows)) rows++
  const cols = Math.ceil(slots / rows)
  const noteH = sizeFor(rows)
  const step = span / cols
  const slotAt = (k) => {
    const r = Math.floor(k / cols)
    const i = k % cols
    return { x: front > 0 ? notesFrom + step * (i + 0.5) : notesTo - step * (i + 0.5), y: branch.y + noteH * 0.75 + r * noteH * 1.15 }
  }
  return { corner: c, branch, bird, slots, rows, slotAt, noteH, compact: total > MAX_SLOTS }
}
