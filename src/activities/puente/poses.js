// Pose de ElevacionLateral (abducción bilateral de hombros y regreso en aducción) con cinemática
// inversa (IK) de dos huesos. Mismo esqueleto e identidad que el personaje del muelle, del jardín y
// del valle: las medidas coinciden.
// Por cada brazo se interpola un objetivo para la muñeca, una dirección para el codo
// (polo) y la orientación de la palma a lo largo del avance s (0 = reposo, 1 = arriba).
// Los objetivos siempre quedan dentro del alcance: nunca se estiran huesos.
import * as THREE from 'three'

const DEG = Math.PI / 180
export const UPPER_ARM = 0.29 // hombro → codo
export const FOREARM = 0.26 // codo → muñeca
export const REST_ABDUCTION = 5 * DEG
export const REST_ELBOW = 7 * DEG
const MIN_ELBOW_FLEX = 5 * DEG // evita el codo bloqueado (y el giro indefinido del brazo)

// ---------- esqueleto de control (sin mallas) ----------
// Mira hacia +Z en su espacio local (hacia la cámara frontal).
export function createSkeleton() {
  const g = (name, x = 0, y = 0, z = 0) => {
    const o = new THREE.Group()
    o.name = name
    o.position.set(x, y, z)
    return o
  }
  const root = g('raiz')
  const pelvis = g('pelvis', 0, 0.96, 0)
  const spine = g('columna', 0, 0.1, 0)
  const chest = g('torax', 0, 0.17, 0)
  const head = g('cabeza', 0, 0.43, 0)
  root.add(pelvis)
  pelvis.add(spine)
  spine.add(chest)
  chest.add(head)
  const joints = {}
  const hands = {}
  const fingers = {}
  for (const [K, side] of [['L', 1], ['R', -1]]) {
    const clavicle = g(`clavicula${K}`, side * 0.03, 0.2, 0)
    const shoulder = g(`hombro${K}`, side * 0.175, 0, 0)
    const elbow = g(`codo${K}`, 0, -UPPER_ARM, 0)
    const wrist = g(`muneca${K}`, 0, -FOREARM, 0)
    const hand = g(`mano${K}`)
    const finger = g(`dedos${K}`, 0, -0.088, 0)
    chest.add(clavicle)
    clavicle.add(shoulder)
    shoulder.add(elbow)
    elbow.add(wrist)
    wrist.add(hand)
    hand.add(finger)
    Object.assign(joints, { [`clavicle${K}`]: clavicle, [`shoulder${K}`]: shoulder, [`elbow${K}`]: elbow, [`wrist${K}`]: wrist })
    hands[K] = hand
    fingers[K] = finger
  }
  return { root, pelvis, spine, chest, head, joints, hands, fingers }
}

// ---------- recorridos ----------
// Puntos de paso en el espacio de la raíz (metros). side = +1 brazo izquierdo, -1 derecho.
// W: muñeca. P: hacia dónde apunta el codo. N: hacia dónde mira la palma.
// El personaje mira hacia +Z, hacia la cámara. N = (-side, 0, 0): palmas enfrentadas.
const v = (x, y, z) => new THREE.Vector3(x, y, z)

function restWrist(side) {
  // Muñeca en reposo calculada con el mismo esqueleto (5° de separación, codo a 7°).
  const sk = createSkeleton()
  setRest(sk)
  sk.root.updateMatrixWorld(true)
  const p = new THREE.Vector3()
  sk.joints[`wrist${side === 1 ? 'L' : 'R'}`].getWorldPosition(p)
  return p
}

let restCache = null
function rest() {
  restCache ??= { L: restWrist(1), R: restWrist(-1) }
  return restCache
}

// Recorrido L: los brazos se ABREN POR LOS COSTADOS, pasan por la horizontal y suben hasta quedar
// a ambos lados de la cabeza; vuelven por el mismo camino. Codos casi extendidos, manos abiertas
// y separadas arriba (nunca se tocan ni van detrás de la cabeza). La muñeca recorre un arco
// alrededor del hombro, en un plano casi frontal: el largo del brazo nunca cambia.
// Ángulos de la guía (lectura del recorte 04), no medidas clínicas.
export const ABD_MAX_DEG = 170 // altura de la guía al 100 %: brazos casi verticales, manos separadas
export const FLEX_MAX_DEG = ABD_MAX_DEG // nombre compartido con las herramientas de revisión
const ELBOW_SOFT = 12 * DEG // codo casi extendido durante el arco (ligera flexibilidad)
const PLANE_FORWARD_DEG = 10 // el plano del brazo, apenas por delante del frontal (más natural)
// Hombro con la clavícula ya rotada (mismo cálculo que el esqueleto): el arco se mide desde ahí
// para que el codo quede casi extendido también cuando la escápula acompaña.
function shoulderWith(side, girdle) {
  const offset = v(side * 0.175, 0, 0).applyEuler(new THREE.Euler(0, side * girdle.retract * DEG, side * girdle.elevate * DEG))
  return v(side * 0.03, 1.43, 0).add(offset)
}

function armLength(elbowFlex) {
  return Math.sqrt(UPPER_ARM ** 2 + FOREARM ** 2 + 2 * UPPER_ARM * FOREARM * Math.cos(elbowFlex))
}
function smoothRange(x, a, b) {
  return smooth((x - a) / (b - a))
}
export function abductionDeg(s) {
  return 5 + (ABD_MAX_DEG - 5) * Math.min(Math.max(s, 0), 1)
}
// Dirección del brazo: abducción theta desde abajo, en un plano casi frontal (10° hacia adelante).
function armDirection(side, s) {
  const theta = abductionDeg(s) * DEG
  const fwd = PLANE_FORWARD_DEG * DEG * smoothRange(s, 0, 0.25)
  return v(side * Math.sin(theta) * Math.cos(fwd), -Math.cos(theta), Math.sin(theta) * Math.sin(fwd))
}

// Orientación de la palma a lo largo del recorrido (transición gradual, sin forzar la muñeca):
// junto al muslo en reposo → hacia abajo y algo adelante al pasar por la horizontal → hacia
// adelante en la diagonal alta → enfrentadas (y un poco hacia adelante) arriba. El giro lo reparten
// el húmero (rotación externa, por el polo del codo) y el antebrazo.
const PALM_KEYS = [
  [0, (side) => v(-side, 0, 0)],
  [0.3, (side) => v(-side * 0.55, -0.82, 0.12)],
  [0.52, (side) => v(-side * 0.1, -0.85, 0.5)],
  [0.72, (side) => v(-side * 0.25, -0.2, 0.95)],
  [0.88, (side) => v(-side * 0.6, 0, 0.8)],
  [1, (side) => v(-side * 0.82, 0, 0.57)],
]
function palmKey(side, s) {
  let i = 0
  while (i < PALM_KEYS.length - 2 && s > PALM_KEYS[i + 1][0]) i++
  const [s0, f0] = PALM_KEYS[i]
  const [s1, f1] = PALM_KEYS[i + 1]
  return f0(side).normalize().lerp(f1(side).normalize(), smooth((s - s0) / (s1 - s0))).normalize()
}

export function waypoints(block, side) {
  const K = side === 1 ? 'L' : 'R'
  if (block !== 'L') throw new Error('Esta actividad solo tiene el recorrido L (ElevacionLateral).')
  const W0 = rest()[K].clone()
  const L0 = W0.distanceTo(shoulderWith(side, { retract: 0, elevate: 0 }))
  const points = []
  for (let k = 0; k <= 24; k++) {
    const s = k / 24
    // Ritmo escapulohumeral: la escápula acompaña la subida (rotación hacia arriba y elevación
    // suave, sobre todo pasada la horizontal) y apenas se retrae a mitad de camino. El tronco no se inclina.
    const girdle = { retract: 2 * Math.sin(Math.PI * Math.min(s / 0.9, 1)), elevate: 4 * smoothRange(s, 0.1, 0.5) + 9 * smoothRange(s, 0.45, 1) }
    const elbowFlex = ELBOW_SOFT - 5 * DEG * smoothRange(s, 0.7, 1) // arriba, casi recto (nunca trabado)
    const L = L0 + (armLength(elbowFlex) - L0) * smoothRange(s, 0, 0.2)
    const W = k === 0 ? W0 : shoulderWith(side, girdle).addScaledVector(armDirection(side, s), L)
    // La palma la orienta el húmero (rotación externa al pasar la horizontal), no la muñeca: el
    // polo del codo sale de la palma deseada y de la dirección del brazo. Así la punta del codo
    // mira hacia atrás en reposo, atrás y abajo con el brazo abierto y hacia adelante arriba
    // (brazos sobre la cabeza con las palmas enfrentadas), y la mano no se retuerce.
    const N = palmKey(side, s)
    const P = armDirection(side, s).cross(N).multiplyScalar(side).normalize()
    points.push({ s, W, P, N, girdle })
  }
  return points
}

// Hermite con tangentes de diferencias finitas (Catmull-Rom no uniforme): trayectorias
// curvas y continuas, sin esquinas en los puntos de paso.
function hermite(points, key, s) {
  const n = points.length
  let i = 0
  while (i < n - 2 && s > points[i + 1].s) i++
  const a = points[i]
  const b = points[i + 1]
  const h = b.s - a.s
  const t = Math.min(Math.max((s - a.s) / h, 0), 1)
  const tangent = (k) => {
    const prev = points[Math.max(0, k - 1)]
    const next = points[Math.min(n - 1, k + 1)]
    if (k === 0 || k === n - 1) return new THREE.Vector3() // arranque y llegada suaves
    return next[key].clone().sub(prev[key]).divideScalar(next.s - prev.s)
  }
  const ma = tangent(i).multiplyScalar(h)
  const mb = tangent(i + 1).multiplyScalar(h)
  const t2 = t * t
  const t3 = t2 * t
  return a[key].clone().multiplyScalar(2 * t3 - 3 * t2 + 1)
    .add(ma.multiplyScalar(t3 - 2 * t2 + t))
    .add(b[key].clone().multiplyScalar(-2 * t3 + 3 * t2))
    .add(mb.multiplyScalar(t3 - t2))
}

function girdleAt(points, s) {
  let i = 0
  while (i < points.length - 2 && s > points[i + 1].s) i++
  const a = points[i]
  const b = points[i + 1]
  const k = smooth((s - a.s) / (b.s - a.s))
  return {
    retract: a.girdle.retract + (b.girdle.retract - a.girdle.retract) * k,
    elevate: a.girdle.elevate + (b.girdle.elevate - a.girdle.elevate) * k,
  }
}

function smooth(x) {
  const t = Math.min(Math.max(x, 0), 1)
  return t * t * (3 - 2 * t)
}

const cache = new Map()
export function armTargets(block, side, s) {
  const key = `${block}${side}`
  if (!cache.has(key)) cache.set(key, waypoints(block, side))
  const points = cache.get(key)
  const u = Math.min(Math.max(s, 0), 1)
  return {
    W: hermite(points, 'W', u),
    P: hermite(points, 'P', u).normalize(),
    N: hermite(points, 'N', u).normalize(),
    girdle: girdleAt(points, u),
  }
}

// ---------- aplicar pose ----------
export function setRest(sk) {
  for (const [K, side] of [['L', 1], ['R', -1]]) {
    sk.joints[`clavicle${K}`].rotation.set(0, 0, 0)
    sk.joints[`shoulder${K}`].rotation.set(0, 0, side * REST_ABDUCTION)
    sk.joints[`elbow${K}`].rotation.set(-REST_ELBOW, 0, 0)
    sk.joints[`wrist${K}`].rotation.set(0, 0, 0)
    sk.fingers[K].rotation.set(0, 0, side * -10 * DEG)
  }
}

const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _q2 = new THREE.Quaternion()

// Matriz de un nodo relativa a la raíz del esqueleto.
function rootMatrix(obj, root, target = new THREE.Matrix4()) {
  target.identity()
  const chain = []
  for (let o = obj; o && o !== root; o = o.parent) chain.unshift(o)
  for (const o of chain) {
    o.updateMatrix()
    target.multiply(o.matrix)
  }
  return target
}

// Dos huesos: devuelve la posición del codo y el ángulo de flexión.
export function solveTwoBone(S, T, P) {
  const toT = T.clone().sub(S)
  let d = toT.length()
  const maxD = Math.sqrt(UPPER_ARM ** 2 + FOREARM ** 2 - 2 * UPPER_ARM * FOREARM * Math.cos(Math.PI - MIN_ELBOW_FLEX))
  const minD = Math.abs(UPPER_ARM - FOREARM) + 0.02
  const reach = Math.min(Math.max(d, minD), maxD) // fuera de alcance: se acerca, no se estira
  const u = toT.normalize()
  let w = P.clone().sub(u.clone().multiplyScalar(P.dot(u)))
  if (w.lengthSq() < 1e-8) w = new THREE.Vector3(0, 0, -1).sub(u.clone().multiplyScalar(-u.z))
  w.normalize()
  const cosA = (UPPER_ARM ** 2 + reach ** 2 - FOREARM ** 2) / (2 * UPPER_ARM * reach)
  const a = Math.acos(Math.min(Math.max(cosA, -1), 1))
  const E = S.clone().add(u.clone().multiplyScalar(Math.cos(a) * UPPER_ARM)).add(w.clone().multiplyScalar(Math.sin(a) * UPPER_ARM))
  const Tc = S.clone().add(u.clone().multiplyScalar(reach))
  const cosElbow = (UPPER_ARM ** 2 + FOREARM ** 2 - reach ** 2) / (2 * UPPER_ARM * FOREARM)
  const flex = Math.PI - Math.acos(Math.min(Math.max(cosElbow, -1), 1))
  return { E, T: Tc, flex, clamped: Math.abs(reach - d) > 1e-6 }
}

// Orientación del brazo: -Y local hacia el codo, +Z local hacia donde se dobla el antebrazo.
function armBasis(upperDir, bendDir) {
  const y = upperDir.clone().negate()
  const z = bendDir.clone().sub(upperDir.clone().multiplyScalar(bendDir.dot(upperDir))).normalize()
  const x = new THREE.Vector3().crossVectors(y, z)
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))
}

// Ángulo con signo de a hacia b alrededor del eje.
function signedAngle(a, b, axis) {
  const pa = a.clone().sub(axis.clone().multiplyScalar(a.dot(axis)))
  const pb = b.clone().sub(axis.clone().multiplyScalar(b.dot(axis)))
  if (pa.lengthSq() < 1e-10 || pb.lengthSq() < 1e-10) return 0
  pa.normalize()
  pb.normalize()
  return Math.atan2(new THREE.Vector3().crossVectors(pa, pb).dot(axis), pa.dot(pb))
}

// Pose del recorrido en el avance s. secondary (opcional): { wristDeg, fingerCurlDeg }.
// Devuelve datos de control para revisión (codos, objetivos, si hubo recorte de alcance).
export function applyClipPose(sk, block, s, secondary = null) {
  setRest(sk)
  const info = {}
  for (const [K, side] of [['L', 1], ['R', -1]]) {
    const tg = armTargets(block, side, s)
    const clavicle = sk.joints[`clavicle${K}`]
    clavicle.rotation.set(0, side * tg.girdle.retract * DEG, side * tg.girdle.elevate * DEG)
    const shoulder = sk.joints[`shoulder${K}`]
    const elbow = sk.joints[`elbow${K}`]
    const wrist = sk.joints[`wrist${K}`]

    // Hombro en el espacio de la raíz, con la clavícula ya rotada.
    const parentM = rootMatrix(clavicle, sk.root, new THREE.Matrix4())
    shoulder.updateMatrix()
    const shoulderM = parentM.clone().multiply(shoulder.matrix)
    const S = new THREE.Vector3().setFromMatrixPosition(shoulderM)
    const solved = solveTwoBone(S, tg.W, tg.P)
    const upperDir = solved.E.clone().sub(S).normalize()
    const foreDir = solved.T.clone().sub(solved.E).normalize()
    const qArm = armBasis(upperDir, foreDir)
    _q.setFromRotationMatrix(_m.extractRotation(parentM)).invert()
    shoulder.quaternion.copy(_q.multiply(qArm))
    elbow.rotation.set(-solved.flex, 0, 0)

    // Muñeca: giro del antebrazo para orientar la palma (sin doblar la mano contra el cuerpo).
    const qFore = qArm.clone().multiply(_q2.setFromEuler(elbow.rotation))
    const axis = new THREE.Vector3(0, 1, 0).applyQuaternion(qFore).normalize()
    const palm = new THREE.Vector3(-side, 0, 0).applyQuaternion(qFore)
    const twist = signedAngle(palm, tg.N, axis)
    const drag = (secondary?.wristDeg ?? 0) * DEG
    wrist.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), twist).multiply(_q2.setFromAxisAngle(new THREE.Vector3(1, 0, 0), drag))
    sk.fingers[K].rotation.set(0, 0, side * -(secondary?.fingerCurlDeg ?? 10) * DEG)
    info[K] = { elbow: solved.E, wristTarget: tg.W, pole: tg.P, flexDeg: solved.flex / DEG, twistDeg: twist / DEG, clamped: solved.clamped }
  }
  return info
}

// Puntos del brazo en el espacio de la raíz (para pruebas de colisión y trayectorias).
export function armPoints(sk, K) {
  sk.root.updateMatrixWorld(true)
  const p = (o, local = new THREE.Vector3()) => o.localToWorld(local.clone())
  const inv = new THREE.Matrix4().copy(sk.root.matrixWorld).invert()
  const toRoot = (x) => x.applyMatrix4(inv)
  return {
    shoulder: toRoot(p(sk.joints[`shoulder${K}`])),
    elbow: toRoot(p(sk.joints[`elbow${K}`])),
    wrist: toRoot(p(sk.joints[`wrist${K}`])),
    knuckles: toRoot(p(sk.hands[K], new THREE.Vector3(0, -0.095, 0))),
    tip: toRoot(p(sk.hands[K], new THREE.Vector3(0, -0.17, 0))),
    palmNormal: new THREE.Vector3(K === 'L' ? -1 : 1, 0, 0).applyQuaternion(sk.hands[K].getWorldQuaternion(new THREE.Quaternion())).applyQuaternion(sk.root.getWorldQuaternion(new THREE.Quaternion()).invert()),
  }
}
