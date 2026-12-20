// Mano modelada del telar del sol (assets/mano.glb, generado por modelo/crear_mano.py): una sola mano
// derecha con el arranque del antebrazo y cuatro acciones horneadas en Blender, una por pareja
// (PinzaIndice, PinzaMedio, PinzaAnular, PinzaMenique: una pinza completa a 1× con H = 0,5 s). Se
// reproducen con AnimationMixer, pero el instante lo decide el reloj único de la actividad: la
// anticipación usa su tramo de la acción y el resto de la pinza cae en el instante de la acción cuyo
// cierre es el del momento. Así la permanencia, la velocidad y el rango de cada pareja (hasta dónde se
// acercan las yemas) se aplican al modelo articulado sin volver a hornear. Si en Blender se retoca una
// acción, la web la toma tal cual. La izquierda es la misma mano espejada en X (scene.js).
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { PINCHES, FINGERS, BASE_TIMING, smootherstep } from './clips.js'
import { boneSpecs } from './hand.js'

export const ACTION_HOLD = 0.5
export const REQUIRED_BONES = boneSpecs().map((b) => b.name)
export const CLIP_NAMES = FINGERS.map((f) => PINCHES[f].clipName)

export function loadHand(url) {
  return new Promise((resolve, reject) => new GLTFLoader().load(url, resolve, undefined, reject))
}
export function parseHand(arrayBuffer) {
  return new Promise((resolve, reject) => new GLTFLoader().parse(arrayBuffer, '', resolve, reject))
}

// Inversa de smootherstep en [0, 1] (bisección).
function inverseSmooth(y) {
  const v = Math.min(Math.max(y, 0), 1)
  let lo = 0
  let hi = 1
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (smootherstep(mid) < v) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

// Instante de la acción (pinza completa a 1×, H = 0,5) para el estado de la pinza (clips.js, pinchAt).
export function actionTimeFor(state) {
  const { anticipation: A, approach: B, open: O } = BASE_TIMING
  if (!state || !state.phase) return 0
  if (state.phase === 'anticipation') return A * Math.min(Math.max(state.progress, 0), 1)
  if (state.phase === 'open') return A + B + ACTION_HOLD + O * inverseSmooth(1 - state.k)
  return A + B * inverseSmooth(state.k)
}

export function attachHand(gltf) {
  const model = gltf.scene
  const bones = {}
  const meshes = []
  model.traverse((o) => {
    if (o.isBone) bones[o.name] = o
    if (o.isMesh) {
      o.frustumCulled = false
      meshes.push(o)
      const src = o.material
      const nail = /una/.test(src.name)
      o.material = new THREE.MeshPhysicalMaterial({
        name: src.name,
        color: src.color,
        vertexColors: src.vertexColors,
        roughness: nail ? 0.42 : 0.7,
        metalness: 0,
        sheen: nail ? 0 : 0.45,
        sheenRoughness: 0.75,
        sheenColor: new THREE.Color(0xffc2a0),
      })
    }
  })
  const missing = REQUIRED_BONES.filter((name) => !bones[name])
  if (missing.length) throw new Error(`Faltan huesos en el modelo: ${missing.join(', ')}`)
  const mixer = new THREE.AnimationMixer(model)
  const actions = {}
  for (const finger of FINGERS) {
    const name = PINCHES[finger].clipName
    const source = gltf.animations.find((a) => a.name === name)
    if (!source) throw new Error(`Falta la acción ${name} en el modelo.`)
    const clip = new THREE.AnimationClip(name, source.duration, source.tracks.filter((tr) => tr.name.endsWith('.quaternion')))
    const action = mixer.clipAction(clip)
    action.setLoop(THREE.LoopOnce, 1)
    action.clampWhenFinished = true
    action.play()
    action.paused = true
    action.weight = 0
    actions[finger] = action
  }
  let current = FINGERS[0]

  // finger = pareja activa (o null: reposo), state = pinchAt(...) del momento.
  function pose(finger, state) {
    const f = finger ?? current
    current = f
    for (const key of FINGERS) actions[key].weight = key === f ? 1 : 0
    actions[f].time = finger ? actionTimeFor(state) : 0
    mixer.update(0)
    return actions[f].time
  }
  pose(null)
  return { model, bones, meshes, mixer, actions, pose }
}
