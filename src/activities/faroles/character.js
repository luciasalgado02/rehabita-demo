// Mano modelada de la noche de los faroles (assets/mano.glb, generada por modelo/crear_mano.py):
// una sola mano derecha articulada con el clip PunoAbrirCerrar horneado en Blender. Se reproduce
// con AnimationMixer, pero el instante del clip lo decide el reloj único de la actividad: para cada
// apertura o se busca el instante del clip con esa apertura (así la velocidad, las amplitudes y la
// permanencia elegidas por la terapista se respetan sin volver a hornear). Las correcciones de
// forma (nudillos y base del pulgar) se aplican según la apertura.
// La mano izquierda es la misma mano espejada en X (scene.js).
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { CLIPS, progressAt } from './clips.js'
import { boneSpecs, shapeWeights } from './hand.js'

export const CLIP_NAME = CLIPS.P.clipName
export const REQUIRED_BONES = boneSpecs().map((b) => b.name)
export const MORPHS = ['Nudillos', 'BaseDelPulgar']

export function loadHand(url) {
  return new Promise((resolve, reject) => new GLTFLoader().load(url, resolve, undefined, reject))
}

// Mismo cálculo que en la web, sin DOM: sirve para las pruebas con node.
export function parseHand(arrayBuffer) {
  return new Promise((resolve, reject) => new GLTFLoader().parse(arrayBuffer, '', resolve, reject))
}

// Instante del clip horneado (perfil del video, tiempos base) cuya apertura es o. La pose depende
// solo de la apertura, así que se busca siempre en la apertura del clip (bisección sobre la curva
// monótona); o = 1 cae en el centro de la mano abierta.
export function clipTimeFor(o) {
  const t = CLIPS.P.timing
  const t0 = t.prep
  const t1 = t.prep + t.out
  const target = Math.min(Math.max(o, 0), 1)
  if (target <= 0) return 0
  if (target >= 1) return t1 + t.hold / 2
  const level = (tau) => progressAt('P', tau, { timing: t, profile: 'video' }).s
  let lo = t0
  let hi = t1
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2
    if (level(mid) < target) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

export function attachHand(gltf) {
  const model = gltf.scene
  const bones = {}
  const meshes = []
  model.traverse((o) => {
    if (o.isBone) bones[o.name] = o
    if (o.isMesh) {
      o.frustumCulled = false // los dedos salen del volumen de la pose de unión
      meshes.push(o)
      // Piel mate con un brillo suave de terciopelo; las uñas, apenas satinadas.
      const src = o.material
      const nail = /una/.test(src.name)
      o.material = new THREE.MeshPhysicalMaterial({
        name: src.name,
        color: src.color,
        vertexColors: src.vertexColors,
        roughness: nail ? 0.42 : 0.74,
        metalness: 0,
        sheen: nail ? 0 : 0.45,
        sheenRoughness: 0.75,
        sheenColor: new THREE.Color(0xffc2a0),
      })
    }
  })
  const missing = REQUIRED_BONES.filter((name) => !bones[name])
  if (missing.length) throw new Error(`Faltan huesos en el modelo: ${missing.join(', ')}`)
  const morphMeshes = meshes.filter((m) => m.morphTargetDictionary && MORPHS.every((k) => k in m.morphTargetDictionary))
  if (!morphMeshes.length) throw new Error('Faltan las correcciones de forma (Nudillos, BaseDelPulgar) en el modelo.')

  const source = gltf.animations.find((a) => a.name === CLIP_NAME)
  if (!source) throw new Error(`Falta el clip ${CLIP_NAME} en el modelo.`)
  // Solo rotaciones: los largos de los huesos no cambian nunca.
  const clip = new THREE.AnimationClip(CLIP_NAME, source.duration, source.tracks.filter((tr) => tr.name.endsWith('.quaternion')))
  const mixer = new THREE.AnimationMixer(model)
  const action = mixer.clipAction(clip)
  action.setLoop(THREE.LoopOnce, 1)
  action.clampWhenFinished = true
  action.play()
  action.paused = true // el tiempo lo pone el reloj de la actividad
  let openness = 0

  function pose(o) {
    openness = Math.min(Math.max(o, 0), 1)
    action.time = clipTimeFor(openness)
    mixer.update(0)
    const w = shapeWeights(openness)
    for (const m of morphMeshes) {
      for (const k of MORPHS) m.morphTargetInfluences[m.morphTargetDictionary[k]] = w[k]
    }
    return action.time
  }
  pose(0)

  return {
    model,
    bones,
    meshes,
    clip,
    mixer,
    action,
    pose,
    get openness() {
      return openness
    },
  }
}
