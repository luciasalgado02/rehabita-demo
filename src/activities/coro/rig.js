// Pose de FlexoextensionCodo sobre el MISMO esqueleto del personaje del muelle, del jardín, del valle
// y del puente (mismas articulaciones, nombres y medidas). El movimiento principal es la flexión local
// del codo: el hombro queda relajado, con el brazo junto al costado, y solo acompaña unos grados hacia
// delante (el codo se mueve unos centímetros). El antebrazo acompaña la palma hacia arriba al subir
// (sin un giro aparte y repetido) y la muñeca sigue al antebrazo; cerca del hombro la mano se inclina
// apenas hacia él sin tocarlo. Todo depende solo de la flexión θ: el mismo θ da la misma pose a la
// ida y a la vuelta, en cualquier recorrido. Los largos de los huesos nunca cambian.
import * as THREE from 'three'

const DEG = Math.PI / 180
export const UPPER_ARM = 0.29 // hombro → codo
export const FOREARM = 0.26 // codo → muñeca
export const HAND = 0.17 // muñeca → punta de los dedos (dedos sueltos)
export const REST_ABDUCTION = 5 * DEG
export const REST_ELBOW = 7 * DEG
export const SHOULDER_Y = 1.43

// ---------- esqueleto de control (sin mallas) ----------
// Mira hacia +Z en su espacio local. Idéntico al del puente.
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

function smooth(x) {
  const t = Math.min(Math.max(x, 0), 1)
  return t * t * (3 - 2 * t)
}
const ramp = (x, a, b) => smooth((x - a) / (b - a))

// ---------- acompañamientos de la flexión (todo en grados de la guía) ----------
// Hombro: hasta 6° hacia delante cerca del extremo (el codo avanza ~3 cm, nunca sube hacia delante).
// Palma: del muslo (mirando al cuerpo) hacia arriba al pasar por la horizontal y hacia el hombro
// arriba: supinación acompañante de hasta 75°, ligada a la flexión. Muñeca: neutra; desde 100° se
// inclina hasta 45° hacia la palma (la mano mira al hombro sin tocarlo). Dedos sueltos.
export const COUPLING = { shoulderFlexMax: 6, supinationMax: 75, wristFlexMax: 45, fingerRest: 12, fingerTop: 42 }
export function poseAngles(theta) {
  const c = COUPLING
  return {
    elbow: theta,
    shoulderFlex: c.shoulderFlexMax * ramp(theta, 40, 140),
    supination: c.supinationMax * ramp(theta, 12, 95),
    wristFlex: c.wristFlexMax * ramp(theta, 100, 145),
    fingerCurl: c.fingerRest + (c.fingerTop - c.fingerRest) * ramp(theta, 90, 145),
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

const _q = new THREE.Quaternion()
const _q2 = new THREE.Quaternion()
const X = new THREE.Vector3(1, 0, 0)
const Y = new THREE.Vector3(0, 1, 0)
const Z = new THREE.Vector3(0, 0, 1)

// Flexión θ del codo del lado K ('R' en el clip; 'L' para pruebas). El otro brazo queda en reposo.
export function applyElbowPose(sk, theta, K = 'R') {
  setRest(sk)
  const side = K === 'L' ? 1 : -1
  const a = poseAngles(theta)
  const shoulder = sk.joints[`shoulder${K}`]
  const elbow = sk.joints[`elbow${K}`]
  const wrist = sk.joints[`wrist${K}`]
  // Hombro: separación de reposo (el brazo junto al costado) y unos grados hacia delante.
  shoulder.quaternion.setFromAxisAngle(Z, side * REST_ABDUCTION).multiply(_q.setFromAxisAngle(X, -a.shoulderFlex * DEG))
  // Codo: flexión local (−X lleva el antebrazo hacia delante).
  elbow.quaternion.setFromAxisAngle(X, -a.elbow * DEG)
  // Antebrazo y muñeca: supinación acompañante alrededor del eje del antebrazo (Y local) y una leve
  // inclinación de la mano hacia la palma (Z local). El signo de la supinación es el que lleva la
  // palma hacia arriba con el antebrazo horizontal, en los dos lados.
  wrist.quaternion.setFromAxisAngle(Y, side * a.supination * DEG).multiply(_q2.setFromAxisAngle(Z, -side * a.wristFlex * DEG))
  sk.fingers[K].rotation.set(0, 0, side * -a.fingerCurl * DEG)
  return a
}

// Puntos del brazo en el espacio de la raíz (pruebas y revisión).
export function armPoints(sk, K = 'R') {
  sk.root.updateMatrixWorld(true)
  const side = K === 'L' ? 1 : -1
  const inv = new THREE.Matrix4().copy(sk.root.matrixWorld).invert()
  const at = (o, local = new THREE.Vector3()) => o.localToWorld(local.clone()).applyMatrix4(inv)
  const handQ = sk.hands[K].getWorldQuaternion(new THREE.Quaternion())
  const fingerQ = sk.fingers[K].getWorldQuaternion(new THREE.Quaternion())
  return {
    shoulder: at(sk.joints[`shoulder${K}`]),
    elbow: at(sk.joints[`elbow${K}`]),
    wrist: at(sk.joints[`wrist${K}`]),
    knuckles: at(sk.fingers[K]),
    tip: at(sk.fingers[K], new THREE.Vector3(0, -(HAND - 0.088), 0)),
    palmNormal: new THREE.Vector3(-side, 0, 0).applyQuaternion(handQ),
    fingerDir: new THREE.Vector3(0, -1, 0).applyQuaternion(fingerQ),
    forearmDir: at(sk.joints[`wrist${K}`]).sub(at(sk.joints[`elbow${K}`])).normalize(),
    upperDir: at(sk.joints[`elbow${K}`]).sub(at(sk.joints[`shoulder${K}`])).normalize(),
  }
}

// Ángulo real entre brazo y antebrazo (para comprobar que el rig hace lo que se pide).
export function elbowAngleOf(points) {
  return Math.acos(Math.min(1, Math.max(-1, points.upperDir.dot(points.forearmDir)))) / DEG
}

// Volúmenes simples del cuerpo (los mismos radios del personaje, con la remera): sirven para comprobar
// que la mano nunca entra en el torso, la cabeza ni el muslo.
export const BODY_VOLUMES = [
  { name: 'cabeza', center: [0, 1.65, 0.01], radii: [0.1, 0.13, 0.115] },
  { name: 'cuello', center: [0, 1.51, 0], radii: [0.065, 0.07, 0.06] },
  { name: 'pecho', center: [0, 1.32, 0], radii: [0.16, 0.15, 0.11] },
  { name: 'cintura', center: [0, 1.08, 0], radii: [0.135, 0.14, 0.1] },
  { name: 'cadera', center: [0, 0.9, 0], radii: [0.15, 0.1, 0.11] },
  { name: 'musloR', center: [-0.088, 0.7, 0], radii: [0.085, 0.22, 0.085] },
  { name: 'musloL', center: [0.088, 0.7, 0], radii: [0.085, 0.22, 0.085] },
]
// «Distancia» normalizada a un elipsoide: < 1 adentro, 1 en la superficie.
export function ellipsoidLevel(p, v) {
  const [cx, cy, cz] = v.center
  const [rx, ry, rz] = v.radii
  return Math.sqrt(((p.x - cx) / rx) ** 2 + ((p.y - cy) / ry) ** 2 + ((p.z - cz) / rz) ** 2)
}
