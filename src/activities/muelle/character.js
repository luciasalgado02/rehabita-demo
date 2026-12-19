// Personaje modelado (assets/personaje.glb, generado por modelo/crear_personaje.py).
// El rig de piezas de scene.js sigue siendo el rig de CONTROL: las capas de movimiento lo
// mueven como siempre y acá se copian sus rotaciones a los huesos de la malla continua.
// Así el reloj, la cadena secundaria, la capa viva, las luciérnagas y la revisión no cambian.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// Hueso del modelo → articulación del rig de control.
const BONE_MAP = {
  columna: (a) => a.spine,
  torax: (a) => a.chest,
  cabeza: (a) => a.head,
  claviculaL: (a) => a.joints.clavicleL,
  hombroL: (a) => a.joints.shoulderL,
  codoL: (a) => a.joints.elbowL,
  munecaL: (a) => a.joints.wristL,
  dedosL: (a) => a.fingers.L[0],
  claviculaR: (a) => a.joints.clavicleR,
  hombroR: (a) => a.joints.shoulderR,
  codoR: (a) => a.joints.elbowR,
  munecaR: (a) => a.joints.wristR,
  dedosR: (a) => a.fingers.R[0],
}
export const REQUIRED_BONES = ['pelvis', ...Object.keys(BONE_MAP)]

export function loadCharacter(url) {
  return new Promise((resolve, reject) => new GLTFLoader().load(url, (gltf) => resolve(gltf.scene), undefined, reject))
}

// Las articulaciones del rig de control parten de rotación nula; los huesos de Blender no
// (su eje Y va a lo largo del hueso). Para cada hueso: local = inv(R0 padre) · R control · R0 hueso,
// con R0 = rotación de reposo relativa a la raíz del modelo. Resultado: el hueso gira lo
// mismo y alrededor de los mismos ejes que la articulación de control.
export function attachCharacter(avatar, model) {
  model.updateMatrixWorld(true)
  const rootInv = new THREE.Quaternion()
  model.getWorldQuaternion(rootInv).invert()
  const restOf = (obj) => {
    const q = new THREE.Quaternion()
    obj.getWorldQuaternion(q)
    return rootInv.clone().multiply(q)
  }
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

  const links = Object.entries(BONE_MAP).map(([name, driverOf]) => {
    const bone = bones[name]
    return { bone, driver: driverOf(avatar), pre: restOf(bone.parent).invert(), post: restOf(bone) }
  })
  const eyes = ['ojoL', 'ojoR'].map((n) => model.getObjectByName(n)).filter(Boolean)
  const eyeRestY = eyes.map((e) => e.scale.y)

  avatar.root.add(model)
  const q = new THREE.Quaternion()

  return {
    model,
    // Copia la pose del rig de control (llamar después de applyPose).
    sync({ breath = 0, blink = 0 } = {}) {
      for (const { bone, driver, pre, post } of links) {
        bone.quaternion.copy(pre).multiply(q.copy(driver.quaternion)).multiply(post)
      }
      // Respiración: el tórax se expande apenas; cabeza y brazos se compensan para no cambiar de largo.
      const s = 1 + 0.004 * breath
      bones.torax.scale.setScalar(s)
      for (const name of ['cabeza', 'claviculaL', 'claviculaR']) bones[name].scale.setScalar(1 / s)
      eyes.forEach((e, i) => (e.scale.y = eyeRestY[i] * (1 - 0.9 * blink)))
    },
  }
}
