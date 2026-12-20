// Esqueleto y poses de la muñeca con la mano abierta (fuente única de la animación de la bufanda del
// zorro). Es el mismo esqueleto de la actividad 06 (la mano articulada de la 05 con el antebrazo
// hasta el codo, siete huesos auxiliares de giro y la muñeca), con la malla continua de mano y
// antebrazo. Acá no hay giro: el antebrazo queda quieto, con la palma hacia abajo.
//
// Sistema del modelo: antebrazo derecho en metros, eje Y hacia los dedos (distal), Z hacia el dorso
// y el pulgar hacia −X. La pose de unión es la mano alineada con el antebrazo (centro). La izquierda
// se obtiene espejando el modelo en X (scene.js).
//
// Desviación (vaivén lateral): una sola rotación δ del hueso «mano» alrededor de su eje local Z, que
// es perpendicular al plano de la palma, con el pivote en la muñeca (entre el extremo del antebrazo
// y la base de la mano). δ > 0 lleva la mano hacia el meñique (cubital) y δ < 0 hacia el pulgar
// (radial). Son ángulos de la guía 3D, no mediciones clínicas.
// - «antebrazo» y «giro_1» … «giro_7» no se mueven: el antebrazo conserva su orientación.
// - «muneca» toma la mitad de δ y «mano», su hija, la otra mitad (dos pivotes a 1 cm uno del otro).
// - «mano» lleva los dedos, que acompañan con la misma curvatura relajada (sin puño ni abanico).
// - La piel de la muñeca pasa de a poco del antebrazo a la mano (pesos graduales en crear_muneca.py).
// Lógica pura (sin DOM): sirve para las pruebas con node.
import * as THREE from 'three'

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
export const PIVOT = v3(0, -0.012, 0.0)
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

// ---------- poses ----------
// Mano abierta todo el recorrido: dedos extendidos con naturalidad (apenas flexionados) y juntos,
// pulgar libre. Sin puño, sin abanico, sin agarre. Grados; desviación positiva = hacia el pulgar.
export const RELAXED = {
  indice: { mcp: 5, pip: 9, dip: 5, abd: -8 },
  medio: { mcp: 5, pip: 9, dip: 5, abd: -2 },
  anular: { mcp: 6, pip: 10, dip: 6, abd: 5 },
  menique: { mcp: 7, pip: 11, dip: 6, abd: 11 },
}
export const THUMB_RELAXED = { cmcFlex: 4, cmcAbd: 0, cmcRot: 0, mcp: 8, ip: 8 }

// Ángulos de cada hueso para una desviación δ (grados, + hacia el meñique).
export function poseAngles(deviation = 0) {
  const out = { antebrazo: { flex: 0, abd: 0, rot: 0 } }
  for (let k = 1; k <= TWIST_BONES; k++) out[`giro_${k}`] = { flex: 0, abd: 0, rot: 0 }
  // abd > 0 lleva la mano hacia −X (el pulgar): la desviación cubital es abd negativo. La muñeca
  // toma la mitad y la mano (su hija) la otra mitad: la piel de la muñeca, que pesa entre los dos,
  // dobla en un arco y conserva el volumen en lugar de plegarse en una sola línea.
  out.muneca = { flex: 0, abd: -deviation * WRIST_SHARE, rot: 0 }
  out.mano = { flex: 0, abd: -deviation * (1 - WRIST_SHARE), rot: 0 }
  for (const f of FINGERS) {
    const a = RELAXED[f]
    out[`meta_${f}`] = { flex: 0, abd: 0, rot: 0 }
    out[`prox_${f}`] = { flex: a.mcp, abd: a.abd, rot: 0 }
    out[`medi_${f}`] = { flex: a.pip, abd: 0, rot: 0 }
    out[`dist_${f}`] = { flex: a.dip, abd: 0, rot: 0 }
  }
  const t = THUMB_RELAXED
  out.meta_pulgar = { flex: t.cmcFlex, abd: t.cmcAbd, rot: t.cmcRot }
  out.prox_pulgar = { flex: t.mcp, abd: 0, rot: 0 }
  out.dist_pulgar = { flex: t.ip, abd: 0, rot: 0 }
  return out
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

export function poseAt(rig, deviation) {
  return solve(rig, poseAngles(deviation))
}

// Rota un punto de la mano (pose de unión) alrededor del pivote de la muñeca, en el plano de la
// palma (δ > 0 hacia el meñique, +X).
const _q = new THREE.Quaternion()
const Z = v3(0, 0, 1)
export function aroundWrist(p, deviation) {
  _q.setFromAxisAngle(Z, -deviation * DEG)
  return p.clone().sub(PIVOT).applyQuaternion(_q).add(PIVOT)
}

// ---------- lecturas de la pose (pruebas, revisión y herramientas) ----------
// Hacia dónde mira la palma (normal palmar, −Z de la mano) y hacia dónde apunta el pulgar.
export function palmNormal(world) {
  return new THREE.Vector3(0, 0, -1).transformDirection(world.mano.matrix)
}
export function thumbDirection(world) {
  return world.dist_pulgar.tail.clone().sub(world.mano.head).normalize()
}
// Desviación dibujada (°, + hacia el meñique): ángulo del eje largo de la mano en el plano de la
// palma, medido desde el eje Y del modelo (la mano alineada).
export function handDeviation(world) {
  const hand = new THREE.Vector3(0, 1, 0).transformDirection(world.mano.matrix)
  return Math.atan2(hand.x, hand.y) / DEG
}
// Cuánto se eleva o cae la mano (°): componente del eje largo fuera del plano de la palma. En esta
// actividad tiene que quedar en 0: el movimiento es solo lateral.
export function handLift(world) {
  const hand = new THREE.Vector3(0, 1, 0).transformDirection(world.mano.matrix)
  return Math.asin(Math.max(-1, Math.min(1, hand.z))) / DEG
}
// Orientación del antebrazo: dirección de su eje (no tiene que cambiar en toda la vuelta).
export function forearmDirection(world) {
  return new THREE.Vector3(0, 1, 0).transformDirection(world.antebrazo.matrix)
}

function segmentDistance(p1, q1, p2, q2) {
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

// Separación mínima (superficie a superficie, metros) entre dedos que no son vecinos en la cadena.
// Negativa = los dedos se atraviesan.
export function clearances(rig, world) {
  const segs = rig.bones.filter((b) => /^(prox|medi|dist)_/.test(b.name) || b.name === 'meta_pulgar')
  const chain = (n) => n.split('_')[1]
  let minFinger = Infinity
  let minThumb = Infinity
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const A = segs[i]
      const B = segs[j]
      if (chain(A.name) === chain(B.name)) continue
      const thumb = chain(A.name) === 'pulgar' || chain(B.name) === 'pulgar'
      if (!thumb && (A.name.startsWith('prox_') || B.name.startsWith('prox_'))) continue
      const d = segmentDistance(world[A.name].head, world[A.name].tail, world[B.name].head, world[B.name].tail) - A.radius - B.radius
      if (thumb) minThumb = Math.min(minThumb, d)
      else minFinger = Math.min(minFinger, d)
    }
  }
  return { fingers: minFinger, thumb: minThumb }
}

// Separación lateral entre las falanges distales de dedos vecinos (metros, centro a centro, en el
// plano de la mano): mide el «abanico». Con los dedos juntos ronda el ancho de un dedo (16–19 mm).
export function tipSpread(world) {
  const inv = world.mano.matrix.clone().invert()
  const mids = FINGERS.map((f) => world[`dist_${f}`].head.clone().lerp(world[`dist_${f}`].tail, 0.5).applyMatrix4(inv))
  return Math.max(...mids.slice(1).map((p, i) => Math.abs(p.x - mids[i].x)))
}
