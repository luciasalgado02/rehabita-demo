// Esqueleto y poses de la mano (fuente única de la animación). Mano derecha en metros, eje Y hacia
// arriba (dedos), Z hacia la cámara (dorso) y el pulgar hacia −X: en la vista dorsal derecha, con
// los dedos hacia arriba, el pulgar queda a la izquierda de la pantalla. La mano izquierda se
// obtiene espejando el modelo en X (scene.js).
// Cada hueso tiene un marco local: Y a lo largo del hueso, X = eje de flexión y Z = lado dorsal.
// La flexión gira alrededor de −X (la yema va hacia la palma), la desviación alrededor de Z y la
// rotación (pronación del pulgar) alrededor de Y. modelo/crear_mano.py arma los huesos con estos
// mismos marcos, así que los cuaterniones locales sirven igual en Blender y en Three.js.
// Lógica pura (sin DOM): sirve para las pruebas con node.
import * as THREE from 'three'

const DEG = Math.PI / 180
const v3 = (x, y, z) => new THREE.Vector3(x, y, z)

export const FINGERS = ['indice', 'medio', 'anular', 'menique']
export const FINGER_LABELS = { indice: 'Índice', medio: 'Medio', anular: 'Anular', menique: 'Meñique', pulgar: 'Pulgar' }

// Medidas de un adulto mediano (aprox. 19 cm de la muñeca a la punta del medio).
const FINGER_SPEC = {
  // base del metacarpiano, nudillo (MCF), largos de falanges, separación en reposo (°), radios.
  indice: { base: v3(-0.011, 0.024, 0.001), mcp: v3(-0.0265, 0.088, 0.003), lengths: [0.041, 0.024, 0.0195], splay: -7, radii: [0.0094, 0.0085, 0.0078] },
  medio: { base: v3(-0.002, 0.026, 0.002), mcp: v3(-0.0075, 0.093, 0.0045), lengths: [0.046, 0.0285, 0.0205], splay: -1, radii: [0.0097, 0.0088, 0.008] },
  anular: { base: v3(0.008, 0.025, 0.001), mcp: v3(0.0115, 0.089, 0.003), lengths: [0.0425, 0.0265, 0.0198], splay: 5, radii: [0.0091, 0.0082, 0.0076] },
  menique: { base: v3(0.016, 0.023, 0.0), mcp: v3(0.0285, 0.0785, 0.0), lengths: [0.0325, 0.0195, 0.0172], splay: 12, radii: [0.0081, 0.0073, 0.0068] },
}
// Pulgar: carpometacarpiana (CMC), metacarpofalángica (MCF) e interfalángica (IF).
const THUMB_SPEC = {
  cmc: v3(-0.019, 0.021, -0.006),
  dirs: [v3(-0.64, 0.75, -0.14), v3(-0.46, 0.88, -0.1), v3(-0.38, 0.92, -0.08)],
  lengths: [0.044, 0.032, 0.0265],
  nail: v3(-0.8, 0.1, 0.62), // la uña del pulgar mira al costado y apenas al dorso
  radii: [0.0135, 0.0105, 0.0098],
}
export const PALM = { halfThickness: 0.0125, top: 0.09, width: 0.066 }

function frameFrom(y, zHint) {
  const Y = y.clone().normalize()
  const X = new THREE.Vector3().crossVectors(Y, zHint).normalize()
  const Z = new THREE.Vector3().crossVectors(X, Y).normalize()
  return new THREE.Matrix4().makeBasis(X, Y, Z)
}

// Huesos en reposo (pose de unión): dedos rectos, pulgar abierto.
export function boneSpecs() {
  const bones = [{ name: 'mano', parent: null, head: v3(0, 0, 0), tail: v3(0, 0.06, 0), basis: frameFrom(v3(0, 1, 0), v3(0, 0, 1)), radius: 0.03 }]
  for (const f of FINGERS) {
    const s = FINGER_SPEC[f]
    bones.push({ name: `meta_${f}`, parent: 'mano', head: s.base.clone(), tail: s.mcp.clone(), basis: frameFrom(s.mcp.clone().sub(s.base), v3(0, 0, 1)), radius: s.radii[0] })
    const dir = v3(0, 1, 0).applyAxisAngle(v3(0, 0, 1), -s.splay * DEG)
    let head = s.mcp.clone()
    let parent = `meta_${f}`
    for (const [i, seg] of ['prox', 'medi', 'dist'].entries()) {
      const tail = head.clone().addScaledVector(dir, s.lengths[i])
      const name = `${seg}_${f}`
      bones.push({ name, parent, head, tail, basis: frameFrom(dir, v3(0, 0, 1)), radius: s.radii[i] })
      parent = name
      head = tail.clone()
    }
  }
  let head = THUMB_SPEC.cmc.clone()
  let parent = 'mano'
  for (const [i, seg] of ['meta', 'prox', 'dist'].entries()) {
    const dir = THUMB_SPEC.dirs[i].clone().normalize()
    const tail = head.clone().addScaledVector(dir, THUMB_SPEC.lengths[i])
    const name = `${seg}_pulgar`
    bones.push({ name, parent, head, tail, basis: frameFrom(dir, THUMB_SPEC.nail.clone().normalize()), radius: THUMB_SPEC.radii[i] })
    parent = name
    head = tail.clone()
  }
  return bones
}

// ---------- poses ----------
// Ángulos en grados (flexión positiva = hacia la palma; desv. positiva = hacia el pulgar).
export const OPEN = {
  indice: { mcp: 2, pip: 6, dip: 4, abd: -3 },
  medio: { mcp: 2, pip: 6, dip: 4, abd: -1 },
  anular: { mcp: 3, pip: 7, dip: 4, abd: 2 },
  menique: { mcp: 4, pip: 8, dip: 5, abd: 6 },
}
// Puño suave: los dedos se curvan en sus tres articulaciones y quedan juntos, sin atravesarse
// (desviaciones buscadas con tools/probe-hand.mjs: separación ≥ 0 en todo el recorrido).
export const FIST = {
  indice: { mcp: 80, pip: 97, dip: 48, abd: 1, meta: 0 },
  medio: { mcp: 83, pip: 99, dip: 50, abd: 1, meta: 0 },
  anular: { mcp: 86, pip: 100, dip: 50, abd: 1, meta: 4 },
  menique: { mcp: 88, pip: 98, dip: 48, abd: 0, meta: 9 },
}
export const THUMB_OPEN = { cmcFlex: -4, cmcAbd: 0, cmcRot: 0, mcp: 6, ip: 6 }
// Pulgar por fuera: la falange distal cruza por delante de las falanges medias del índice y del
// medio, sin meterse en el puño ni quedar hacia arriba (ángulos y retrasos buscados con
// tools/probe-hand.mjs: separación ≥ 0,8 mm en todo el recorrido).
export const THUMB_FIST = { cmcFlex: 31, cmcAbd: 24, cmcRot: -32, mcp: 32, ip: 60 }

// Cada dedo usa su propia curva de apertura (o^γ): el índice cierra apenas antes y el meñique
// apenas después. Los extremos coinciden.
export const FINGER_GAMMA = { indice: 0.92, medio: 1, anular: 1.06, menique: 1.13 }
// El pulgar sigue al índice con retraso: al cerrar se pliega cuando los dedos ya están curvados
// (queda por fuera, sin atravesarlos) y al abrir es lo primero que se libera. Para cada grupo de
// articulaciones [k0, p]: empieza a plegarse cuando el índice lleva k0 de su cierre y avanza con
// potencia p.
export const THUMB_TIMING = { cmc: [0.25, 2.2], mcp: [0.75, 1.95], ip: [0.82, 1.8] }

const lerp = (a, b, t) => a + (b - a) * t
const clamp01 = (x) => Math.min(Math.max(x, 0), 1)
const ease = (x) => x * x * (3 - 2 * x)

function thumbCurl(curl, [k0, p]) {
  return Math.pow(ease(clamp01((curl - k0) / (1 - k0))), p)
}

// o: apertura de la mano (0 = puño suave, 1 = mano abierta).
export function poseAngles(o) {
  const out = {}
  for (const f of FINGERS) {
    const c = 1 - Math.pow(clamp01(o), FINGER_GAMMA[f])
    const a = OPEN[f]
    const b = FIST[f]
    out[`meta_${f}`] = { flex: lerp(0, b.meta, c), abd: 0, rot: 0 }
    out[`prox_${f}`] = { flex: lerp(a.mcp, b.mcp, c), abd: lerp(a.abd, b.abd, c), rot: 0 }
    out[`medi_${f}`] = { flex: lerp(a.pip, b.pip, Math.pow(c, 0.92)), abd: 0, rot: 0 }
    out[`dist_${f}`] = { flex: lerp(a.dip, b.dip, Math.pow(c, 1.15)), abd: 0, rot: 0 }
  }
  const curl = 1 - Math.pow(clamp01(o), FINGER_GAMMA.indice)
  const cc = thumbCurl(curl, THUMB_TIMING.cmc)
  out.meta_pulgar = { flex: lerp(THUMB_OPEN.cmcFlex, THUMB_FIST.cmcFlex, cc), abd: lerp(THUMB_OPEN.cmcAbd, THUMB_FIST.cmcAbd, cc), rot: lerp(THUMB_OPEN.cmcRot, THUMB_FIST.cmcRot, cc) }
  out.prox_pulgar = { flex: lerp(THUMB_OPEN.mcp, THUMB_FIST.mcp, thumbCurl(curl, THUMB_TIMING.mcp)), abd: 0, rot: 0 }
  out.dist_pulgar = { flex: lerp(THUMB_OPEN.ip, THUMB_FIST.ip, thumbCurl(curl, THUMB_TIMING.ip)), abd: 0, rot: 0 }
  out.mano = { flex: 0, abd: 0, rot: 0 }
  return out
}

// Correcciones de forma (morph targets del modelo): los nudillos se marcan al cerrar y la base del
// pulgar gana volumen cuando el pulgar cruza. Se aplican según la apertura, en la web y en Blender.
export function shapeWeights(o) {
  const c = 1 - clamp01(o)
  const thumb = thumbCurl(1 - Math.pow(clamp01(o), FINGER_GAMMA.indice), THUMB_TIMING.cmc)
  return { Nudillos: +(c * c * (3 - 2 * c)).toFixed(4), BaseDelPulgar: +thumb.toFixed(4) }
}

// Cuaternión local (marco del hueso): primero la rotación del pulgar, después la desviación y la flexión.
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

// Cinemática directa: posiciones de cabeza y punta de cada hueso para unos ángulos.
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

export function poseAt(rig, o) {
  return solve(rig, poseAngles(o))
}

// ---------- controles de calidad (pruebas y herramientas) ----------
function segmentDistance(p1, q1, p2, q2) {
  const d1 = q1.clone().sub(p1)
  const d2 = q2.clone().sub(p2)
  const r = p1.clone().sub(p2)
  const a = d1.dot(d1)
  const e = d2.dot(d2)
  const f = d2.dot(r)
  let s
  let t
  const c = d1.dot(r)
  const b = d1.dot(d2)
  const denom = a * e - b * b
  s = denom > 1e-12 ? clamp01((b * f - c * e) / denom) : 0
  t = (b * s + f) / e
  if (t < 0) {
    t = 0
    s = clamp01(-c / a)
  } else if (t > 1) {
    t = 1
    s = clamp01((b - c) / a)
  }
  const c1 = p1.clone().addScaledVector(d1, s)
  const c2 = p2.clone().addScaledVector(d2, t)
  return c1.distanceTo(c2)
}

// Separación mínima (superficie a superficie, en metros) entre dedos que no son vecinos en la
// cadena. Negativa = los dedos se atraviesan.
export function clearances(rig, world) {
  const segs = rig.bones.filter((b) => b.name !== 'mano' && !b.name.startsWith('meta_') || b.name === 'meta_pulgar')
  const chain = (n) => n.split('_')[1]
  let minFinger = Infinity
  let minThumb = Infinity
  let pair = null
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const A = segs[i]
      const B = segs[j]
      if (chain(A.name) === chain(B.name)) continue
      const thumb = chain(A.name) === 'pulgar' || chain(B.name) === 'pulgar'
      // Los segmentos proximales de dedos vecinos nacen juntos (son palma): se miden desde la falange media.
      if (!thumb && (A.name.startsWith('prox_') || B.name.startsWith('prox_'))) continue
      const d = segmentDistance(world[A.name].head, world[A.name].tail, world[B.name].head, world[B.name].tail) - A.radius - B.radius
      if (thumb) {
        if (d < minThumb) { minThumb = d; pair = [A.name, B.name] }
      } else if (d < minFinger) minFinger = d
    }
  }
  return { fingers: minFinger, thumb: minThumb, thumbPair: pair }
}

// Distancia de cada yema a la cara palmar (positiva = afuera de la palma).
export function tipToPalm(rig, world) {
  const out = {}
  for (const f of [...FINGERS, 'pulgar']) {
    const tip = world[`dist_${f}`].tail
    const r = rig.byName[`dist_${f}`].radius
    const inside = tip.y > 0.02 && tip.y < PALM.top && Math.abs(tip.x) < PALM.width / 2 + 0.01
    out[f] = inside ? -PALM.halfThickness - tip.z - r : Infinity
  }
  return out
}

// Caja que encierra la mano (puntas incluidas) para una apertura.
export function handBounds(rig, o, { margin = 0 } = {}) {
  const w = poseAt(rig, o)
  const box = new THREE.Box3()
  for (const b of rig.bones) {
    for (const p of [w[b.name].head, w[b.name].tail]) {
      box.expandByPoint(p.clone().addScalar(b.radius + margin))
      box.expandByPoint(p.clone().addScalar(-b.radius - margin))
    }
  }
  return box
}
