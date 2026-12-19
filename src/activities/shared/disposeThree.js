// Libera lo que una actividad 3D crea en la GPU cuando el paciente sale del ejercicio.
// Sin esto, cada apertura dejaría geometrías, texturas y un contexto WebGL vivos.

function disposeMaterial(material) {
  for (const value of Object.values(material)) {
    if (value && typeof value === 'object' && value.isTexture) value.dispose()
  }
  material.dispose()
}

export function disposeObject(root) {
  root.traverse((object) => {
    object.geometry?.dispose()
    const materials = Array.isArray(object.material) ? object.material : object.material ? [object.material] : []
    for (const material of materials) disposeMaterial(material)
  })
}

export function disposeThree(scene, renderer) {
  disposeObject(scene)
  for (const value of [scene.background, scene.environment]) {
    if (value?.isTexture) value.dispose()
  }
  renderer.dispose()
  renderer.forceContextLoss()
}
