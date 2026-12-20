// Personaje modelado del coro (assets/personaje.glb, generado por modelo/crear_personaje.py): el mismo
// personaje del muelle, el jardín, el valle y el puente, con dos clips horneados en Blender:
// FlexoextensionCodo (la vuelta de referencia) y RecorridoCodo (barrido lineal de la flexión). Se
// reproducen con AnimationMixer/AnimationAction, pero el instante lo decide el reloj único de la
// actividad: para cada flexión θ se busca su instante en RecorridoCodo, así el recorrido, la
// permanencia y la velocidad que elige la terapista se respetan sin volver a hornear. El clip está
// hecho con el codo derecho; el izquierdo se dibuja con el personaje en espejo (scene.js).
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { CLIPS } from './clips.js'
import { sweepTimeFor } from './sweep.js'

export const REQUIRED_BONES = [
  'pelvis', 'columna', 'torax', 'cabeza',
  ...['L', 'R'].flatMap((K) => [`clavicula${K}`, `hombroAyuda${K}`, `hombro${K}`, `codoAyuda${K}`, `codo${K}`, `muneca${K}`, `dedos${K}`]),
]

export function loadCharacter(url) {
  return new Promise((resolve, reject) => new GLTFLoader().load(url, resolve, undefined, reject))
}
// Mismo cálculo que en la web, sin DOM: sirve para las pruebas con node.
export function parseCharacter(arrayBuffer) {
  return new Promise((resolve, reject) => new GLTFLoader().parse(arrayBuffer, '', resolve, reject))
}

export function attachCharacter(gltf) {
  const model = gltf.scene
  const bones = {}
  model.traverse((o) => {
    if (o.isBone) bones[o.name] = o
    if (o.isMesh) {
      o.castShadow = true
      o.frustumCulled = false // el brazo sale del volumen de reposo
    }
  })
  const missing = REQUIRED_BONES.filter((name) => !bones[name])
  if (missing.length) throw new Error(`Faltan huesos en el modelo: ${missing.join(', ')}`)
  // Solo rotaciones: las traslaciones del clip son constantes y la escala la maneja la respiración.
  const pick = (name) => {
    const source = gltf.animations.find((a) => a.name === name)
    if (!source) throw new Error(`Falta el clip ${name} en el modelo.`)
    return new THREE.AnimationClip(name, source.duration, source.tracks.filter((tr) => tr.name.endsWith('.quaternion')))
  }
  const clips = { reference: pick(CLIPS.C.clipName), sweep: pick(CLIPS.C.sweepName) }
  const eyes = ['ojoL', 'ojoR'].map((n) => model.getObjectByName(n)).filter(Boolean)
  const eyeRestY = eyes.map((e) => e.scale.y)

  const mixer = new THREE.AnimationMixer(model)
  const action = mixer.clipAction(clips.sweep)
  action.setLoop(THREE.LoopOnce, 1)
  action.clampWhenFinished = true
  action.play()
  action.paused = true // el tiempo lo pone el reloj de la actividad

  function live({ breath = 0, blink = 0 } = {}) {
    // Respiración sutil: el tórax se expande apenas; cabeza y clavículas se compensan para no cambiar
    // de largo (el brazo no se estira).
    const k = 1 + 0.004 * breath
    bones.torax.scale.setScalar(k)
    for (const name of ['cabeza', 'claviculaL', 'claviculaR']) bones[name].scale.setScalar(1 / k)
    eyes.forEach((e, i) => (e.scale.y = eyeRestY[i] * (1 - 0.9 * blink)))
  }

  return {
    model,
    clips,
    mixer,
    action,
    bones,
    // Pose de la flexión θ (grados de la guía) + capas vivas. Devuelve el instante usado del barrido.
    pose(theta, { breath = 0, blink = 0 } = {}) {
      action.time = sweepTimeFor(theta)
      mixer.update(0)
      live({ breath, blink })
      return action.time
    },
  }
}
