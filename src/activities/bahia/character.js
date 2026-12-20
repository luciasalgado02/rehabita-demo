// Antebrazo modelado de la bahía de los delfines (assets/antebrazo.glb, generado por
// modelo/crear_antebrazo.py): un solo antebrazo derecho con la mano abierta y el clip
// Pronosupinacion horneado en Blender. Se reproduce con AnimationMixer, pero el instante del clip lo
// decide el reloj único de la actividad: para cada giro θ se busca el instante de la supinación del
// clip con ese giro (así la velocidad, los extremos y la permanencia de la terapista se respetan sin
// volver a hornear, y el giro nunca toma el arco contrario ni acumula vueltas).
// El izquierdo es el mismo antebrazo espejado en X (scene.js).
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { CLIPS, progressAt } from './clips.js'
import { boneSpecs } from './arm.js'

export const CLIP_NAME = CLIPS.D.clipName
export const REQUIRED_BONES = boneSpecs().map((b) => b.name)

export function loadArm(url) {
  return new Promise((resolve, reject) => new GLTFLoader().load(url, resolve, undefined, reject))
}

// Mismo cálculo que en la web, sin DOM: sirve para las pruebas con node.
export function parseArm(arrayBuffer) {
  return new Promise((resolve, reject) => new GLTFLoader().parse(arrayBuffer, '', resolve, reject))
}

// Instante del clip horneado (tiempos base, recorrido completo) cuyo giro es θ. La pose depende
// solo del giro, así que se busca siempre en la supinación del clip (bisección sobre una curva
// monótona); θ = 180° cae en el centro de la palma arriba.
export function clipTimeFor(theta) {
  const t = CLIPS.D.timing
  const t0 = t.prep
  const t1 = t.prep + t.out
  const target = Math.min(Math.max(theta, 0), 180)
  if (target <= 0) return 0
  if (target >= 180) return t1 + t.hold / 2
  const at = (tau) => progressAt('D', tau, { timing: t, profile: 'guia' }).theta
  let lo = t0
  let hi = t1
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2
    if (at(mid) < target) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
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
  let theta = 0

  function pose(next) {
    theta = Math.min(Math.max(next, 0), 180)
    action.time = clipTimeFor(theta)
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
    get theta() {
      return theta
    },
  }
}
