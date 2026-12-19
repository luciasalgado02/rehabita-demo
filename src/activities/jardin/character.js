// Personaje modelado del jardín (personaje-flores.glb con el clip A_Espalda y
// personaje-mariposas.glb con B_Cabeza, generados con Blender en los prototipos del jardín):
// el mismo personaje del muelle. Cada ejercicio carga solo el modelo de su recorrido. Se reproducen con AnimationMixer/AnimationAction, pero el tiempo del clip lo
// decide el reloj único de la actividad: para cada avance s se busca el instante del clip
// con ese avance (así la velocidad, la amplitud y la permanencia elegidas por la terapista
// se respetan sin volver a hornear). Encima del clip corren las capas vivas.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { CLIPS, progressAt } from './clips.js'

export const CLIP_NAMES = Object.fromEntries(Object.entries(CLIPS).map(([k, c]) => [k, c.clipName]))
export const REQUIRED_BONES = [
  'pelvis', 'columna', 'torax', 'cabeza',
  ...['L', 'R'].flatMap((K) => [`clavicula${K}`, `hombroAyuda${K}`, `hombro${K}`, `codo${K}`, `muneca${K}`, `dedos${K}`]),
]
const DEG = Math.PI / 180

export function loadCharacter(url) {
  return new Promise((resolve, reject) => new GLTFLoader().load(url, resolve, undefined, reject))
}

// Mismo cálculo que en la web, sin DOM: sirve para las pruebas con node.
export function parseCharacter(arrayBuffer) {
  return new Promise((resolve, reject) => new GLTFLoader().parse(arrayBuffer, '', resolve, reject))
}

// Instante del clip horneado (perfil del video, tiempos base) cuyo avance es s.
// Ida y permanencia buscan en la ida; el regreso, en el regreso. Con s = 1 se usa el
// centro de la permanencia. La búsqueda es por bisección sobre la curva monótona.
export function clipTimeFor(block, phase, s, phaseProgress = 0) {
  const t = CLIPS[block].timing
  const t0 = t.prep
  const t1 = t.prep + t.out
  const t2 = t1 + t.hold
  const t3 = t2 + t.back
  const level = (tau) => progressAt(block, tau, { timing: t, profile: 'video' }).s
  const target = Math.min(Math.max(s, 0), 1)
  if (phase === 'prep') return t0 * Math.min(Math.max(phaseProgress, 0), 1)
  if (phase === 'back') {
    if (target >= 1) return t2
    if (target <= 0) return t3
    let lo = t2
    let hi = t3
    for (let i = 0; i < 28; i++) {
      const mid = (lo + hi) / 2
      if (level(mid) > target) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  }
  if (target >= 1) return t1 + t.hold / 2
  if (target <= 0) return 0
  let lo = t0
  let hi = t1
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2
    if (level(mid) < target) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

// blocks: los recorridos que trae este modelo (cada ejercicio carga solo el suyo).
export function attachCharacter(gltf, { blocks = Object.keys(CLIP_NAMES) } = {}) {
  const model = gltf.scene
  model.updateMatrixWorld(true)
  const rootInv = new THREE.Quaternion()
  model.getWorldQuaternion(rootInv).invert()
  const restOf = (obj) => rootInv.clone().multiply(obj.getWorldQuaternion(new THREE.Quaternion()))

  const bones = {}
  model.traverse((o) => {
    if (o.isBone) bones[o.name] = o
    if (o.isMesh) {
      o.castShadow = true
      o.frustumCulled = false // los brazos salen del volumen de reposo
    }
  })
  const missing = REQUIRED_BONES.filter((name) => !bones[name])
  if (missing.length) throw new Error(`Faltan huesos en el modelo: ${missing.join(', ')}`)

  // Solo rotaciones: las traslaciones del clip son constantes y la escala la maneja la
  // respiración en vivo.
  const clips = {}
  for (const block of blocks) {
    const name = CLIP_NAMES[block]
    const source = gltf.animations.find((a) => a.name === name)
    if (!source) throw new Error(`Falta el clip ${name} en el modelo.`)
    clips[block] = new THREE.AnimationClip(name, source.duration, source.tracks.filter((tr) => tr.name.endsWith('.quaternion')))
  }

  // Centro de la palma: un nodo hijo de cada muñeca para que las partículas lean su posición.
  const hands = {}
  for (const [K, side] of [['L', 1], ['R', -1]]) {
    const palm = new THREE.Object3D()
    palm.name = `palma${K}`
    const point = new THREE.Vector3(side * 0.205, 0.826, 0.002).applyMatrix4(model.matrixWorld)
    bones[`muneca${K}`].add(palm)
    palm.position.copy(bones[`muneca${K}`].worldToLocal(point))
    hands[K] = palm
  }

  // Eje de flexión de la muñeca en el espacio del hueso (el X del rig de control).
  const wristAxis = {}
  for (const K of ['L', 'R']) {
    const r0 = restOf(bones[`muneca${K}`])
    wristAxis[K] = new THREE.Vector3(1, 0, 0).applyQuaternion(r0.clone().invert()).normalize()
  }
  const eyes = ['ojoL', 'ojoR'].map((n) => model.getObjectByName(n)).filter(Boolean)
  const eyeRestY = eyes.map((e) => e.scale.y)

  const mixer = new THREE.AnimationMixer(model)
  const actions = {}
  for (const block of Object.keys(clips)) {
    const action = mixer.clipAction(clips[block])
    action.setLoop(THREE.LoopOnce, 1)
    action.clampWhenFinished = true
    action.play()
    action.paused = true // el tiempo lo pone el reloj de la actividad
    action.setEffectiveWeight(0)
    actions[block] = action
  }
  let current = null
  const q = new THREE.Quaternion()

  // Nunca se interpola de A a B: el cambio de clip se hace en reposo (s = 0), donde los dos
  // clips tienen exactamente la misma pose.
  function selectClip(block) {
    if (block === current) return
    if (current) actions[current].setEffectiveWeight(0)
    actions[block].setEffectiveWeight(1)
    current = block
  }

  function live({ breath = 0, blink = 0, wristDeg = 0 } = {}) {
    // Respiración: el tórax se expande apenas; cabeza y brazos se compensan para no cambiar de largo.
    const k = 1 + 0.004 * breath
    bones.torax.scale.setScalar(k)
    for (const name of ['cabeza', 'claviculaL', 'claviculaR']) bones[name].scale.setScalar(1 / k)
    eyes.forEach((e, i) => (e.scale.y = eyeRestY[i] * (1 - 0.9 * blink)))
    if (wristDeg) {
      for (const K of ['L', 'R']) bones[`muneca${K}`].quaternion.multiply(q.setFromAxisAngle(wristAxis[K], wristDeg * DEG))
    }
  }

  return {
    model,
    clips,
    mixer,
    actions,
    hands,
    bones,
    get block() {
      return current
    },
    // Pose del clip del bloque en la fase y el avance s (0 reposo, 1 contacto) + capas vivas.
    pose(block, phase, s, { breath = 0, blink = 0, wristDeg = 0, phaseProgress = 0 } = {}) {
      selectClip(block)
      actions[block].time = clipTimeFor(block, phase, s, phaseProgress)
      mixer.update(0)
      live({ breath, blink, wristDeg })
      return actions[block].time
    },
    // Reposo (mismo cuadro inicial de los dos clips) + capas vivas.
    rest({ breath = 0, blink = 0 } = {}) {
      selectClip(current ?? Object.keys(clips)[0])
      actions[current].time = 0
      mixer.update(0)
      live({ breath, blink })
    },
  }
}
