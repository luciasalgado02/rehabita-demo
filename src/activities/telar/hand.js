// Mano articulada de «El telar del sol» (Mano · Prensiones · oposición del pulgar, dedo por dedo).
// Es el mismo esqueleto y la misma malla continua de la mano de las actividades 05 a 07 (cinco dedos
// con uñas, nudillos y palma; el antebrazo solo asoma por la muñeca): acá la muñeca y el antebrazo
// quedan quietos y se mueven el pulgar y un dedo por vez.
//
// Sistema del modelo: mano derecha en metros, eje Y hacia los dedos, Z hacia el dorso y el pulgar
// hacia −X. Vista palmar = cámara del lado −Z (scene.js): con los dedos hacia arriba, el pulgar de la
// mano derecha queda a la derecha de la pantalla. La izquierda se obtiene espejando el modelo en X.
//
// Pulgar: base del primer metacarpiano (carpometacarpiana: flexión, separación y rotación), metacarpo-
// falángica e interfalángica. Otros dedos: metacarpofalángica (flexión y separación), interfalángica
// proximal y distal. Ángulos de la guía 3D, no mediciones clínicas.
//
// Cada yema tiene un marcador sobre la superficie de la almohadilla y una dirección perpendicular a
// ella (padOf). Las poses de máximo acercamiento de cada pareja salen de tools/resolver-pinzas.mjs
// (src/pinch-poses.js): alinean las dos almohadillas enfrentadas sin que los dedos se atraviesen.
// Lógica pura (sin DOM): sirve para las pruebas con node.
import * as THREE from 'three'
import { PINCH_TARGETS } from './pinch-poses.js'

const DEG = Math.PI / 180
const v3 = (x, y, z) => new THREE.Vector3(x, y, z)

export const FINGERS = ['indice', 'medio', 'anular', 'menique']
export const FINGER_LABELS = { indice: 'Índice', medio: 'Medio', anular: 'Anular', menique: 'Meñique', pulgar: 'Pulgar' }

// Mano (igual que la actividad 05): adulto mediano, unos 19 cm de la muñeca a la punta del medio.
const FINGER_SPEC = {
  indice: { base: v3(-0.011, 0.024, 0.001), mcp: v3(-0.0265, 0.088, 0.003), lengths: [0.041, 0.024, 0.0195], splay: -7, radii: [0.0094, 0.0085, 0.0078] },
  medio: { base: v3(-0.002, 0.026, 0.002), mcp: v3(-0.0075, 0.093, 0.0045), lengths: [0.046, 0.0285, 0.0205], splay: -1, radii: [0.0097, 0.0088, 0.008] },
  anular: { base: v3(0.008, 0.025, 0.001), mcp: v3(0.0115, 0.089, 0.003), lengths: [0.0425, 0.0265, 0.0198], splay: 5, radii: [0.0091, 0.0082, 0.0076] },
  menique: { base: v3(0.016, 0.023, 0.0), mcp: v3(0.0285, 0.0785, 0.0), lengths: [0.0325, 0.0195, 0.0172], splay: 12, radii: [0.0081, 0.0073, 0.0068] },
}
const THUMB_SPEC = {
  cmc: v3(-0.019, 0.021, -0.006),
  dirs: [v3(-0.64, 0.75, -0.14), v3(-0.46, 0.88, -0.1), v3(-0.38, 0.92, -0.08)],
  lengths: [0.044, 0.032, 0.0265],
  nail: v3(-0.8, 0.1, 0.62),
  radii: [0.0135, 0.0105, 0.0098],
}
export const PALM = { halfThickness: 0.0125, top: 0.09, width: 0.066 }

// Antebrazo: unos 25 cm del codo a la muñeca. El eje de giro va de la cabeza del radio a la cabeza
// del cúbito; con la palma hacia abajo las dos quedan del lado del meñique (+X), así que el eje
// corre casi paralelo al antebrazo, a 0,9–1,1 cm del centro. Por eso la mano se corre apenas al
// girar (unos 2 cm de palma abajo a palma arriba) en lugar de quedar clavada en el lugar.
export const ELBOW_Y = -0.27
export const WRIST_Y = -0.022
export const AXIS = { elbow: v3(0.009, -0.255, 0.0), wrist: v3(0.011, -0.022, 0.002) }
export const TWIST_BONES = 7
// Pivote de la desviación: en la muñeca, 1 cm por delante del extremo del antebrazo (la cabeza del
// hueso grande del carpo queda más o menos ahí). La base de la mano casi no se corre.
export const PIVOT = v3(0, -0.012, 0.0) // pivote de la muñeca (acá queda quieta)
export const WRIST_SHARE = 0.5
// Reparto de la torsión a lo largo del antebrazo (u = 0 en el codo, 1 en la muñeca): el tramo del
// codo queda quieto y el de la muñeca sigue a la mano. crear_antebrazo.py usa la misma fórmula.
export const TWIST_PROFILE = { u0: 0.06, u1: 0.97, linear: 0.65 }
const clamp01 = (x) => Math.min(Math.max(x, 0), 1)
export function twistFraction(u) {
  const { u0, u1, linear } = TWIST_PROFILE
  const s = clamp01((u - u0) / (u1 - u0))
  return linear * s + (1 - linear) * s * s * (3 - 2 * s)
}
export function axisDirection() {
  return AXIS.wrist.clone().sub(AXIS.elbow).normalize()
}

function frameFrom(y, zHint) {
  const Y = y.clone().normalize()
  const X = new THREE.Vector3().crossVectors(Y, zHint).normalize()
  const Z = new THREE.Vector3().crossVectors(X, Y).normalize()
  return new THREE.Matrix4().makeBasis(X, Y, Z)
}

// Huesos en reposo (pose de unión): palma abajo, dedos rectos.
export function boneSpecs() {
  const dir = axisDirection()
  const axisBasis = frameFrom(dir, v3(0, 0, 1))
  const bones = [{ name: 'antebrazo', parent: null, head: AXIS.elbow.clone(), tail: AXIS.wrist.clone(), basis: axisBasis, radius: 0.034 }]
  for (let k = 1; k <= TWIST_BONES; k++) {
    const head = AXIS.elbow.clone().lerp(AXIS.wrist, k / (TWIST_BONES + 1))
    bones.push({ name: `giro_${k}`, parent: 'antebrazo', head, tail: head.clone().addScaledVector(dir, 0.02), basis: axisBasis.clone(), radius: 0.03 })
  }
  bones.push({ name: 'muneca', parent: 'antebrazo', head: AXIS.wrist.clone(), tail: AXIS.wrist.clone().addScaledVector(dir, 0.02), basis: axisBasis.clone(), radius: 0.028 })
  bones.push({ name: 'mano', parent: 'muneca', head: PIVOT.clone(), tail: v3(0, 0.06, 0), basis: frameFrom(v3(0, 1, 0), v3(0, 0, 1)), radius: 0.03 })
  for (const f of FINGERS) {
    const s = FINGER_SPEC[f]
    bones.push({ name: `meta_${f}`, parent: 'mano', head: s.base.clone(), tail: s.mcp.clone(), basis: frameFrom(s.mcp.clone().sub(s.base), v3(0, 0, 1)), radius: s.radii[0] })
    const fdir = v3(0, 1, 0).applyAxisAngle(v3(0, 0, 1), -s.splay * DEG)
    let head = s.mcp.clone()
    let parent = `meta_${f}`
    for (const [i, seg] of ['prox', 'medi', 'dist'].entries()) {
      const tail = head.clone().addScaledVector(fdir, s.lengths[i])
      const name = `${seg}_${f}`
      bones.push({ name, parent, head, tail, basis: frameFrom(fdir, v3(0, 0, 1)), radius: s.radii[i] })
      parent = name
      head = tail.clone()
    }
  }
  let head = THUMB_SPEC.cmc.clone()
  let parent = 'mano'
  for (const [i, seg] of ['meta', 'prox', 'dist'].entries()) {
    const tdir = THUMB_SPEC.dirs[i].clone().normalize()
    const tail = head.clone().addScaledVector(tdir, THUMB_SPEC.lengths[i])
    const name = `${seg}_pulgar`
    bones.push({ name, parent, head, tail, basis: frameFrom(tdir, THUMB_SPEC.nail.clone().normalize()), radius: THUMB_SPEC.radii[i] })
    parent = name
    head = tail.clone()
  }
  return bones
}

// Cuaternión local (marco del hueso): primero la rotación alrededor del hueso, después la
// desviación y la flexión. El giro del antebrazo es una rotación pura alrededor de Y.
const _e = new THREE.Euler()
export function localQuaternion({ flex = 0, abd = 0, rot = 0 }, target = new THREE.Quaternion()) {
  _e.set(-flex * DEG, rot * DEG, abd * DEG, 'XZY')
  return target.setFromEuler(_e)
}

// Esqueleto con transformaciones locales de reposo (como lo exporta Blender).
export function createRig() {
  const specs = boneSpecs()
  const byName = {}
  for (const s of specs) {
    const world = s.basis.clone().setPosition(s.head)
    const parent = s.parent ? byName[s.parent] : null
    const local = parent ? parent.restWorld.clone().invert().multiply(world) : world.clone()
    const restPos = new THREE.Vector3()
    const restQuat = new THREE.Quaternion()
    local.decompose(restPos, restQuat, new THREE.Vector3())
    byName[s.name] = { ...s, length: s.head.distanceTo(s.tail), restWorld: world, restPos, restQuat, children: [] }
    if (parent) parent.children.push(s.name)
  }
  return { bones: specs.map((s) => byName[s.name]), byName }
}

// Cinemática directa: matriz, cabeza, punta y lado dorsal de cada hueso.
export function solve(rig, angles) {
  const world = {}
  const q = new THREE.Quaternion()
  for (const b of rig.bones) {
    const local = new THREE.Matrix4().compose(b.restPos, b.restQuat.clone().multiply(localQuaternion(angles[b.name] ?? {}, q)), new THREE.Vector3(1, 1, 1))
    const m = b.parent ? world[b.parent].matrix.clone().multiply(local) : local
    const head = new THREE.Vector3().setFromMatrixPosition(m)
    const tail = new THREE.Vector3(0, b.length, 0).applyMatrix4(m)
    const dorsal = new THREE.Vector3(0, 0, 1).transformDirection(m)
    world[b.name] = { matrix: m, head, tail, dorsal }
  }
  return world
}


// ---------- reposo suave ----------
// Mano suelta, palma a la vista: dedos apenas flexionados y un poco separados (sin abanico ni puño),
// pulgar relajado al costado. Cada pinza parte de esta pose y vuelve a ella.
export const RELAXED = {
  indice: { mcp: 8, pip: 12, dip: 6, abd: -6 },
  medio: { mcp: 8, pip: 12, dip: 6, abd: -1 },
  anular: { mcp: 9, pip: 13, dip: 7, abd: 4 },
  menique: { mcp: 10, pip: 14, dip: 7, abd: 9 },
}
export const THUMB_RELAXED = { cmcFlex: 6, cmcAbd: 4, cmcRot: 4, mcp: 8, ip: 10 }
export const CUP_RELAXED = { anular: 0, menique: 0 } // flexión de los metacarpianos (ahuecar la palma)

// Cuánto acompañan los dedos vecinos a la pinza (fracción de la flexión del dedo activo). El dedo
// que trabaja manda; los demás se mueven un poco, sin cerrar otra pinza ni quedar tiesos.
export const ACCOMPANY = {
  indice: { medio: 0.06, anular: 0.04, menique: 0.03 },
  medio: { indice: 0.04, anular: 0.18, menique: 0.08 },
  anular: { indice: 0.03, medio: 0.2, menique: 0.26 },
  menique: { indice: 0.02, medio: 0.06, anular: 0.24 },
}

export function relaxedAngles() {
  return {
    fingers: Object.fromEntries(FINGERS.map((f) => [f, { ...RELAXED[f] }])),
    thumb: { ...THUMB_RELAXED },
    cup: { ...CUP_RELAXED },
  }
}

const lerp = (a, b, k) => a + (b - a) * k
function lerpObj(a, b, k) {
  const out = {}
  for (const key of Object.keys(a)) out[key] = lerp(a[key], b[key] ?? a[key], k)
  return out
}

// Pose de la mano para la pareja pulgar–«finger» con avance k (0 = reposo, 1 = máximo acercamiento
// de la pareja). lift (0..1) es la anticipación: el dedo que va a trabajar se separa apenas de sus
// vecinos y el pulgar se orienta un poco antes de moverse.
export function pinchAngles(finger, k = 0, { lift = 0, targets = PINCH_TARGETS } = {}) {
  const pose = relaxedAngles()
  if (!finger) return pose
  const target = targets[finger]
  const kk = Math.min(Math.max(k, 0), 1)
  const rest = RELAXED[finger]
  pose.fingers[finger] = lerpObj(rest, target.finger, kk)
  // Anticipación: un poco de extensión del dedo activo (se «despega») y el pulgar apenas orientado.
  pose.fingers[finger].mcp -= 5 * lift * (1 - kk)
  pose.thumb = lerpObj(THUMB_RELAXED, target.thumb, Math.max(kk, 0.08 * lift))
  pose.cup = lerpObj(CUP_RELAXED, { ...CUP_RELAXED, ...(target.cup ?? {}) }, kk)
  const flexOf = (a) => a.mcp + a.pip + a.dip
  const extra = flexOf(pose.fingers[finger]) - flexOf(rest)
  for (const [other, share] of Object.entries(ACCOMPANY[finger])) {
    const base = RELAXED[other]
    const add = Math.max(0, extra) * share
    const total = Math.max(1, flexOf(base))
    pose.fingers[other] = { mcp: base.mcp + add * (base.mcp / total), pip: base.pip + add * (base.pip / total), dip: base.dip + add * (base.dip / total), abd: base.abd }
  }
  return pose
}

// Ángulos por hueso (para solve, la web y Blender).
export function boneAngles(pose) {
  const out = { antebrazo: { flex: 0, abd: 0, rot: 0 }, muneca: { flex: 0, abd: 0, rot: 0 }, mano: { flex: 0, abd: 0, rot: 0 } }
  for (let k = 1; k <= TWIST_BONES; k++) out[`giro_${k}`] = { flex: 0, abd: 0, rot: 0 }
  for (const f of FINGERS) {
    const a = pose.fingers[f]
    out[`meta_${f}`] = { flex: pose.cup[f] ?? 0, abd: 0, rot: 0 }
    out[`prox_${f}`] = { flex: a.mcp, abd: a.abd, rot: 0 }
    out[`medi_${f}`] = { flex: a.pip, abd: 0, rot: 0 }
    out[`dist_${f}`] = { flex: a.dip, abd: 0, rot: 0 }
  }
  const t = pose.thumb
  out.meta_pulgar = { flex: t.cmcFlex, abd: t.cmcAbd, rot: t.cmcRot }
  out.prox_pulgar = { flex: t.mcp, abd: 0, rot: 0 }
  out.dist_pulgar = { flex: t.ip, abd: 0, rot: 0 }
  return out
}

export function solvePose(rig, pose) {
  return solve(rig, boneAngles(pose))
}

// ---------- yemas ----------
// Marcador sobre la superficie de la almohadilla (lado palmar de la falange distal, cerca de la
// punta) y dirección perpendicular a esa superficie (hacia afuera de la yema).
const PAD = { along: 0.6, depth: 0.86, tilt: 0.3 }
export function padOf(rig, world, digit) {
  const b = rig.byName[`dist_${digit}`]
  const m = world[`dist_${digit}`].matrix
  const point = new THREE.Vector3(0, b.length * PAD.along, -b.radius * PAD.depth).applyMatrix4(m)
  const normal = new THREE.Vector3(0, PAD.tilt, -1).normalize().transformDirection(m)
  return { point, normal }
}
// Separación entre las dos yemas de la pareja (metros, entre marcadores de superficie) y qué tan
// enfrentadas están (−1 = de frente).
export function pinchGap(rig, world, finger) {
  const a = padOf(rig, world, 'pulgar')
  const b = padOf(rig, world, finger)
  return { gap: a.point.distanceTo(b.point), facing: a.normal.dot(b.normal), thumbPad: a, fingerPad: b }
}

// Separación mínima superficie a superficie entre el pulgar y cada dedo (metros). En la pareja
// activa se ignora el encuentro de las dos falanges distales (ahí está el contacto buscado).
export function thumbClearances(rig, world, activeFinger = null) {
  const thumbSegs = ['meta_pulgar', 'prox_pulgar', 'dist_pulgar']
  const out = {}
  for (const f of FINGERS) {
    let min = Infinity
    for (const t of thumbSegs) {
      for (const s of ['prox', 'medi', 'dist']) {
        if (f === activeFinger && t === 'dist_pulgar' && s === 'dist') continue
        const A = rig.byName[t]
        const B = rig.byName[`${s}_${f}`]
        // Junto al encuentro las puntas se afinan (la cápsula exagera la yema): en la pareja activa,
        // los tramos vecinos del contacto se miden con el 70 % del radio.
        const near = f === activeFinger && ((t === 'dist_pulgar' && s === 'medi') || (t === 'prox_pulgar' && s === 'dist'))
        const k = near ? 0.7 : 1
        const d = segmentDistance(world[t].head, world[t].tail, world[B.name].head, world[B.name].tail) - k * (A.radius + B.radius)
        min = Math.min(min, d)
      }
    }
    out[f] = min
  }
  return out
}
// Separación entre dedos no vecinos en la cadena (sin contar el pulgar). Negativa = se atraviesan.
export function fingerClearance(rig, world) {
  let min = Infinity
  for (let i = 0; i < FINGERS.length; i++) {
    for (let j = i + 1; j < FINGERS.length; j++) {
      for (const s of ['medi', 'dist']) {
        for (const r of ['medi', 'dist']) {
          const A = rig.byName[`${s}_${FINGERS[i]}`]
          const B = rig.byName[`${r}_${FINGERS[j]}`]
          const d = segmentDistance(world[A.name].head, world[A.name].tail, world[B.name].head, world[B.name].tail) - A.radius - B.radius
          min = Math.min(min, d)
        }
      }
    }
  }
  return min
}
// Altura de la yema del pulgar sobre el plano de la palma (metros, + hacia el lado palmar): no tiene
// que hundirse en la palma.
export function thumbAbovePalm(rig, world) {
  const inv = world.mano.matrix.clone().invert()
  const tip = world.dist_pulgar.tail.clone().applyMatrix4(inv)
  return -tip.z - PALM.halfThickness
}
// Largo de cada falange en la pose (tiene que ser igual al de reposo: los dedos no se estiran).
export function phalanxLengths(world) {
  const out = {}
  for (const f of [...FINGERS, 'pulgar']) {
    out[f] = ['prox', 'medi', 'dist'].map((s) => (world[`${s}_${f}`] ? world[`${s}_${f}`].head.distanceTo(world[`${s}_${f}`].tail) : null)).filter((x) => x != null)
  }
  return out
}
// Puntas de los cinco dedos (para el encuadre).
export function fingertips(world) {
  return [...FINGERS, 'pulgar'].map((f) => world[`dist_${f}`].tail.clone())
}

export function segmentDistance(p1, q1, p2, q2) {
  const d1 = q1.clone().sub(p1)
  const d2 = q2.clone().sub(p2)
  const r = p1.clone().sub(p2)
  const a = d1.dot(d1)
  const e = d2.dot(d2)
  const f = d2.dot(r)
  const c = d1.dot(r)
  const b = d1.dot(d2)
  const denom = a * e - b * b
  let s = denom > 1e-12 ? clamp01((b * f - c * e) / denom) : 0
  let t = (b * s + f) / e
  if (t < 0) {
    t = 0
    s = clamp01(-c / a)
  } else if (t > 1) {
    t = 1
    s = clamp01((b - c) / a)
  }
  return p1.clone().addScaledVector(d1, s).distanceTo(p2.clone().addScaledVector(d2, t))
}

