// Muñeca modelada de la bufanda del zorro (assets/muneca.glb, generado por modelo/crear_muneca.py):
// una sola mano derecha abierta con su tramo de antebrazo y dos clips horneados en Blender:
// DesviacionesMuneca (una vuelta de la ficha a 1×, la animación de referencia) y RecorridoMuneca (la
// desviación de −25° a +40° en línea recta durante 1 s). Se reproduce con AnimationMixer, pero el
// instante lo decide el reloj único de la actividad: cada desviación δ del plan cae en un instante
// de RecorridoMuneca. Así la velocidad, los dos extremos y la permanencia de la terapista se aplican
// al modelo articulado sin volver a hornear, y no se aplica nunca un segundo vaivén sobre el clip.
// La izquierda es la misma mano espejada en X (scene.js).
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { CLIPS, RANGE_LIMITS } from './clips.js'
import { boneSpecs } from './arm.js'

export const CLIP_NAME = CLIPS.M.clipName
export const POSE_CLIP = 'RecorridoMuneca'
export const POSE_SECONDS = 1
export const REQUIRED_BONES = boneSpecs().map((b) => b.name)

export function loadArm(url) {
  return new Promise((resolve, reject) => new GLTFLoader().load(url, resolve, undefined, reject))
}

// Mismo cálculo que en la web, sin DOM: sirve para las pruebas con node.
export function parseArm(arrayBuffer) {
  return new Promise((resolve, reject) => new GLTFLoader().parse(arrayBuffer, '', resolve, reject))
}

// Instante de RecorridoMuneca cuya desviación es δ (grados, + hacia el meñique).
export function clipTimeFor(deviation) {
  const { radialMax, ulnarMax } = RANGE_LIMITS
  const d = Math.min(Math.max(deviation, -radialMax), ulnarMax)
  return ((d + radialMax) / (radialMax + ulnarMax)) * POSE_SECONDS
}

export function attachArm(gltf) {
  const model = gltf.scene
  const bones = {}
  const meshes = []
  model.traverse((o) => {
    if (o.isBone) bones[o.name] = o
    if (o.isMesh) {
      o.frustumCulled = false
      meshes.push(o)
      // Piel mate con un brillo suave de terciopelo (igual que la mano de la actividad 05); uñas
      // apenas satinadas.
      const src = o.material
      const nail = /una/.test(src.name)
      o.material = new THREE.MeshPhysicalMaterial({
        name: src.name,
        color: src.color,
        vertexColors: src.vertexColors,
        roughness: nail ? 0.42 : 0.72,
        metalness: 0,
        sheen: nail ? 0 : 0.45,
        sheenRoughness: 0.75,
        sheenColor: new THREE.Color(0xffc2a0),
      })
    }
  })
  const missing = REQUIRED_BONES.filter((name) => !bones[name])
  if (missing.length) throw new Error(`Faltan huesos en el modelo: ${missing.join(', ')}`)

  for (const name of [CLIP_NAME, POSE_CLIP]) {
    if (!gltf.animations.some((a) => a.name === name)) throw new Error(`Falta el clip ${name} en el modelo.`)
  }
  const source = gltf.animations.find((a) => a.name === POSE_CLIP)
  // Solo rotaciones: los largos de los huesos no cambian nunca.
  const clip = new THREE.AnimationClip(POSE_CLIP, source.duration, source.tracks.filter((tr) => tr.name.endsWith('.quaternion')))
  const mixer = new THREE.AnimationMixer(model)
  const action = mixer.clipAction(clip)
  action.setLoop(THREE.LoopOnce, 1)
  action.clampWhenFinished = true
  action.play()
  action.paused = true // el tiempo lo pone el reloj de la actividad
  let deviation = 0

  function pose(next) {
    deviation = Math.min(Math.max(next, -RANGE_LIMITS.radialMax), RANGE_LIMITS.ulnarMax)
    action.time = clipTimeFor(deviation)
    mixer.update(0)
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
    get deviation() {
      return deviation
    },
  }
}
