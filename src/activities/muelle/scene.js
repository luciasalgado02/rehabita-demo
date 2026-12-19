// Escena 3D: personaje original con esqueleto articulado, laguna nocturna,
// luciérnagas vinculadas a las manos, barquita y faroles.
import * as THREE from 'three'
import { smootherstep } from './gesture.js'
import { createSecondaryChain, livingLayer, hoverOffset, springStep, createSpring } from '../shared/motion.js'
import { loadCharacter, attachCharacter } from './character.js'
import { disposeObject, disposeThree } from '../shared/disposeThree.js'
import { fabricBump, woodTexture, groundTexture, waterNormals, contactShadowTexture, reflectionTexture, wakeTexture, flicker, windAt, seeded } from './environment.js'

const DEG = Math.PI / 180

// ---------- utilidades ----------
function glowTexture(inner = 'rgba(255,240,170,1)', outer = 'rgba(255,190,80,0)') {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, inner)
  g.addColorStop(0.25, 'rgba(255,220,120,0.55)')
  g.addColorStop(1, outer)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function skyTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, 256)
  g.addColorStop(0, '#06121f')
  g.addColorStop(0.55, '#0d2a3a')
  g.addColorStop(1, '#1b4a55')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 4, 256)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function mesh(geometry, material, { x = 0, y = 0, z = 0, castShadow = true } = {}) {
  const m = new THREE.Mesh(geometry, material)
  m.position.set(x, y, z)
  m.castShadow = castShadow
  return m
}

// Segmento de longitud fija que cuelga desde su articulación (eje -Y).
function capsule(radius, length, material) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 6, 14), material)
  m.position.y = -length / 2
  m.castShadow = true
  return m
}

// ---------- personaje ----------
// Mira hacia +Z en su espacio local; la raíz se gira para que mire a la izquierda de la pantalla.
// ghost: color de un «papel cebolla» (copia translúcida de un solo color) o null para el personaje.
function buildAvatar(ghost = null) {
  const mat = {
    skin: new THREE.MeshStandardMaterial({ color: 0xc68a63, roughness: 0.65 }),
    shirt: new THREE.MeshStandardMaterial({ color: 0xe3b75c, roughness: 0.85 }),
    pants: new THREE.MeshStandardMaterial({ color: 0x40548a, roughness: 0.9 }),
    shoes: new THREE.MeshStandardMaterial({ color: 0x4a3426, roughness: 0.8 }),
    hair: new THREE.MeshStandardMaterial({ color: 0x2a1d17, roughness: 0.95 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 0.6 }),
  }

  const root = new THREE.Group()
  root.name = 'raiz'

  const pelvis = new THREE.Group()
  pelvis.name = 'pelvis'
  pelvis.position.y = 0.96
  root.add(pelvis)
  const hips = mesh(new THREE.CapsuleGeometry(0.135, 0.08, 6, 16), mat.pants)
  hips.scale.set(1.12, 1, 0.78)
  pelvis.add(hips)

  const spine = new THREE.Group()
  spine.name = 'columna'
  spine.position.y = 0.1
  pelvis.add(spine)
  const waist = mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.16, 18), mat.shirt, { y: 0.04 })
  waist.scale.z = 0.76
  spine.add(waist)

  const chest = new THREE.Group()
  chest.name = 'torax'
  chest.position.y = 0.17
  spine.add(chest)
  const torso = mesh(new THREE.CapsuleGeometry(0.15, 0.2, 6, 18), mat.shirt, { y: 0.1 })
  torso.name = 'torso'
  torso.scale.set(1.12, 1, 0.72)
  chest.add(torso)

  const neck = mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.1, 12), mat.skin, { y: 0.3 })
  chest.add(neck)
  const head = new THREE.Group()
  head.name = 'cabeza'
  head.position.y = 0.43
  chest.add(head)
  const skull = mesh(new THREE.SphereGeometry(0.105, 24, 18), mat.skin)
  skull.scale.set(0.9, 1.06, 1)
  head.add(skull)
  const hair = mesh(new THREE.SphereGeometry(0.112, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), mat.hair, { y: 0.02, z: -0.012 })
  hair.scale.set(0.94, 1.05, 1.04)
  hair.rotation.x = -0.45 // se inclina hacia atrás para dejar la cara despejada
  head.add(hair)
  const hairBack = mesh(new THREE.SphereGeometry(0.1, 18, 12), mat.hair, { y: -0.01, z: -0.035 })
  hairBack.scale.set(0.95, 0.9, 0.8)
  head.add(hairBack)
  // Ojos y nariz simples: solo para que se entienda hacia dónde mira (los ojos parpadean).
  const eyes = []
  for (const side of [-1, 1]) {
    const eye = mesh(new THREE.SphereGeometry(0.011, 10, 8), mat.dark, { x: side * 0.035, y: 0.015, z: 0.093, castShadow: false })
    eyes.push(eye)
    head.add(eye)
  }
  head.add(mesh(new THREE.SphereGeometry(0.016, 10, 8), mat.skin, { y: -0.01, z: 0.104, castShadow: false }))

  // Brazos. side = +1 izquierdo (lado cercano a la cámara), -1 derecho.
  const joints = {}
  const hands = {}
  const fingers = { L: [], R: [] }
  for (const side of [1, -1]) {
    const key = side === 1 ? 'L' : 'R'
    const clavicle = new THREE.Group()
    clavicle.name = `clavicula${key}`
    clavicle.position.set(side * 0.03, 0.2, 0)
    chest.add(clavicle)

    const shoulder = new THREE.Group()
    shoulder.name = `hombro${key}`
    shoulder.position.set(side * 0.175, 0, 0)
    clavicle.add(shoulder)
    shoulder.add(mesh(new THREE.SphereGeometry(0.058, 16, 12), mat.shirt))
    const sleeve = capsule(0.056, 0.1, mat.shirt)
    sleeve.position.y = -0.07
    shoulder.add(sleeve)
    shoulder.add(capsule(0.042, 0.22, mat.skin))

    const elbow = new THREE.Group()
    elbow.name = `codo${key}`
    elbow.position.y = -0.29
    shoulder.add(elbow)
    elbow.add(capsule(0.037, 0.21, mat.skin))
    elbow.add(mesh(new THREE.SphereGeometry(0.04, 14, 10), mat.skin)) // une brazo y antebrazo sin cortes

    const wrist = new THREE.Group()
    wrist.name = `muneca${key}`
    wrist.position.y = -0.26
    elbow.add(wrist)
    wrist.add(mesh(new THREE.SphereGeometry(0.032, 12, 8), mat.skin))

    // Mano abierta, palma hacia el muslo, dedos relajados.
    const hand = new THREE.Group()
    hand.name = `mano${key}`
    wrist.add(hand)
    const palm = mesh(new THREE.BoxGeometry(0.026, 0.085, 0.072), mat.skin, { y: -0.045 })
    hand.add(palm)
    const fingerGeo = new THREE.CapsuleGeometry(0.0095, 0.055, 4, 8)
    for (let i = 0; i < 4; i++) {
      const finger = new THREE.Group()
      finger.position.set(0, -0.088, -0.026 + i * 0.0175)
      finger.rotation.z = side * -0.12 // leve curvatura hacia la palma
      const f = mesh(fingerGeo, mat.skin, { y: -0.032 + (i === 0 || i === 3 ? 0.006 : 0) })
      finger.add(f)
      hand.add(finger)
      fingers[key].push(finger)
    }
    const thumb = new THREE.Group()
    thumb.position.set(side * -0.006, -0.03, 0.038)
    thumb.rotation.set(0.55, 0, side * -0.25)
    thumb.add(mesh(new THREE.CapsuleGeometry(0.011, 0.04, 4, 8), mat.skin, { y: -0.026 }))
    hand.add(thumb)

    joints[`clavicle${key}`] = clavicle
    joints[`shoulder${key}`] = shoulder
    joints[`elbow${key}`] = elbow
    joints[`wrist${key}`] = wrist
    hands[key] = hand
  }

  // Piernas fijas, pies apoyados.
  for (const side of [1, -1]) {
    const hip = new THREE.Group()
    hip.position.set(side * 0.088, -0.04, 0)
    pelvis.add(hip)
    hip.add(capsule(0.072, 0.36, mat.pants))
    const knee = new THREE.Group()
    knee.position.y = -0.43
    hip.add(knee)
    knee.add(capsule(0.058, 0.36, mat.pants))
    const foot = mesh(new THREE.BoxGeometry(0.095, 0.06, 0.25), mat.shoes, { y: -0.425, z: 0.045 })
    knee.add(foot)
  }

  if (ghost) {
    const ghostMat = new THREE.MeshBasicMaterial({ color: ghost, transparent: true, opacity: 0.35, depthWrite: false })
    // Solo se ven los brazos: el resto del cuerpo no se mueve y taparía al personaje.
    const armMeshes = new Set()
    for (const key of ['clavicleL', 'clavicleR']) joints[key].traverse((o) => o.isMesh && armMeshes.add(o))
    root.traverse((o) => {
      if (o.isMesh) {
        o.material = ghostMat
        o.castShadow = false
        o.visible = armMeshes.has(o)
      }
    })
  }
  return { root, joints, hands, fingers, spine, chest, torso, head, eyes }
}

// Pose: rotación de cada brazo en su hombro local (cinemática directa) más la capa
// secundaria (codo, muñeca, dedos, omóplatos) y la capa viva (respiración, balanceo, parpadeo).
const REST_ABDUCTION = 5 * DEG // separación mínima para que las manos no atraviesen la cadera

function applyPose(avatar, { extDeg, secondary, living, blink }) {
  const ext = extDeg * DEG
  for (const [key, side] of [['L', 1], ['R', -1]]) {
    const { [`shoulder${key}`]: shoulder, [`elbow${key}`]: elbow, [`wrist${key}`]: wrist, [`clavicle${key}`]: clavicle } = avatar.joints
    // Orden XYZ: primero la leve separación (Z) y después la extensión en el plano sagital (X).
    shoulder.rotation.set(ext, 0, side * REST_ABDUCTION)
    elbow.rotation.set(-secondary.elbowFlexDeg * DEG, 0, 0)
    wrist.rotation.set(secondary.wristDeg * DEG, 0, 0)
    // Omóplatos: retracción en el último tercio del recorrido + leve elevación al inspirar.
    clavicle.rotation.set(0, side * secondary.girdleDeg * DEG, side * living.breath * 0.6 * DEG)
    for (const finger of avatar.fingers[key]) finger.rotation.z = side * -secondary.fingerCurlDeg * DEG
  }
  // Respiración: el tórax se expande apenas (solo la malla, para no cambiar el largo de los brazos).
  avatar.torso.scale.set(1.12 * (1 + 0.006 * living.breath), 1 + 0.004 * living.breath, 0.72 * (1 + 0.014 * living.breath))
  avatar.chest.rotation.x = -0.5 * DEG * living.breath
  // Balanceo de peso muy lento; la cabeza compensa para mantener la mirada estable.
  avatar.spine.rotation.z = 0.3 * DEG * living.sway
  avatar.head.rotation.set((0.5 * living.breath + 0.35 * living.nod) * DEG, 0, -0.25 * DEG * living.sway)
  for (const eye of avatar.eyes) eye.scale.y = 1 - 0.9 * blink
}

// ---------- escenario ----------
let boatWoodTex = null
function boatWood() {
  boatWoodTex ??= woodTexture(0x7a4f2c, [3, 1])
  return boatWoodTex
}

function buildBoat(kind) {
  const group = new THREE.Group()
  const wood = new THREE.MeshStandardMaterial({ color: 0xffffff, map: boatWood(), roughness: 0.8 })
  const hull = mesh(new THREE.SphereGeometry(0.5, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), wood)
  hull.scale.set(1.25, 0.5, 0.48)
  group.add(hull)
  const rim = mesh(new THREE.TorusGeometry(0.5, 0.025, 6, 28), new THREE.MeshStandardMaterial({ color: 0x5a3820 }))
  rim.rotation.x = Math.PI / 2
  rim.scale.set(1.25, 0.48, 1)
  group.add(rim)
  if (kind === 'bote') {
    const oarMat = new THREE.MeshStandardMaterial({ color: 0xa57a4a, roughness: 0.8 })
    for (const side of [1, -1]) {
      const oar = mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.9, 6), oarMat, { y: 0.02, z: side * 0.3 })
      oar.rotation.set(side * 1.2, 0, 0.3)
      group.add(oar)
    }
  } else {
    const mast = mesh(new THREE.CylinderGeometry(0.018, 0.022, 1.0, 8), wood, { y: 0.5 })
    group.add(mast)
    const sailGeo = new THREE.BufferGeometry()
    sailGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.12, 0, 0, 0.98, 0, 0.5, 0.12, 0], 3))
    sailGeo.computeVertexNormals()
    const sail = new THREE.Mesh(sailGeo, new THREE.MeshStandardMaterial({ color: 0xf2e6c8, side: THREE.DoubleSide, roughness: 0.9 }))
    sail.position.x = 0.03
    group.add(sail)
  }
  // Farolito de proa.
  const lamp = mesh(new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd27a }), { x: -0.58, y: 0.12, castShadow: false })
  group.add(lamp)
  return group
}

export function createStage(canvas, { characterUrl } = {}) {
  let disposed = false
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap // admite radio: sombras de borde suave

  const scene = new THREE.Scene()
  scene.background = skyTexture()
  scene.fog = new THREE.Fog(0x12333f, 9, 34)

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 120)

  // Luces: noche azulada + luz ámbar cálida que deja ver bien al personaje.
  scene.add(new THREE.HemisphereLight(0x6f90b0, 0x1c2a22, 0.7))
  const moon = new THREE.DirectionalLight(0xa9c2e6, 0.5)
  moon.position.set(-6, 9, -8)
  scene.add(moon)
  const key = new THREE.DirectionalLight(0xffc98a, 2.1)
  key.position.set(-2.2, 3.4, 4.2)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.radius = 3
  key.shadow.camera.left = -2
  key.shadow.camera.right = 3
  key.shadow.camera.top = 3
  key.shadow.camera.bottom = -1
  key.shadow.bias = -0.0008
  scene.add(key)
  const rim = new THREE.DirectionalLight(0x7fd0d6, 1.15) // contorno: separa la silueta de la noche
  rim.position.set(3, 2.4, -3)
  scene.add(rim)

  // Orilla en primer plano.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(16, 5), new THREE.MeshStandardMaterial({ color: 0xffffff, map: groundTexture([6, 2]), roughness: 1 }))
  ground.rotation.x = -Math.PI / 2
  ground.position.set(0, 0, 1.3)
  ground.receiveShadow = true
  scene.add(ground)
  const bank = new THREE.Mesh(new THREE.BoxGeometry(16, 0.12, 0.3), new THREE.MeshStandardMaterial({ color: 0xffffff, map: woodTexture(0x3a3226, [12, 1]), roughness: 1 }))
  bank.position.set(0, -0.04, -1.15)
  scene.add(bank)

  // Laguna azul petróleo.
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 60),
    new THREE.MeshStandardMaterial({ color: 0x0d3b46, roughness: 0.2, metalness: 0.15, normalMap: waterNormals([30, 20]), normalScale: new THREE.Vector2(0.35, 0.35) }),
  )
  water.rotation.x = -Math.PI / 2
  water.position.set(0, -0.06, -31)
  scene.add(water)
  const moonPath = new THREE.Mesh(
    new THREE.PlaneGeometry(1.2, 22),
    new THREE.MeshBasicMaterial({ color: 0x5f8fa8, transparent: true, opacity: 0.18, depthWrite: false }),
  )
  moonPath.rotation.x = -Math.PI / 2
  moonPath.position.set(-5.5, -0.04, -20)
  scene.add(moonPath)

  // Costa lejana y luna.
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x0b2026, roughness: 1 })
  for (const [x, s] of [[-14, 7], [-5, 5], [4, 8], [14, 6]]) {
    const hill = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10), hillMat)
    hill.scale.set(s, s * 0.32, 3)
    hill.position.set(x, -0.2, -34)
    scene.add(hill)
  }
  // Sin disco de luna: según el encuadre quedaba detrás de la cabeza. La luz de luna se mantiene.

  // Estrellas (estáticas).
  const starPositions = []
  for (let i = 0; i < 260; i++) {
    const x = (Math.random() - 0.5) * 120
    const y = 4 + Math.random() * 30
    starPositions.push(x, y, -45 - Math.random() * 5)
  }
  const stars = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3)),
    new THREE.PointsMaterial({ color: 0xdfe8ff, size: 0.12, fog: false }),
  )
  scene.add(stars)

  // Vegetación discreta (fuera del recorrido de las manos).
  const reedMat = new THREE.MeshStandardMaterial({ color: 0x2c4a33, roughness: 1 })
  const reeds = new THREE.Group()
  const reedList = []
  const rand = seeded(17)
  for (const [cx, cz, n] of [[-2.6, -1.0, 9], [-1.4, -1.05, 5], [3.2, -1.1, 8], [-6, -1.0, 10]]) {
    for (let i = 0; i < n; i++) {
      const h = 0.45 + rand() * 0.45
      const geo = new THREE.CylinderGeometry(0.006, 0.012, h, 5)
      geo.translate(0, h / 2, 0) // pivote en la base: el viento lo dobla desde abajo
      const reed = new THREE.Mesh(geo, reedMat)
      reed.position.set(cx + (rand() - 0.5) * 0.6, -0.05, cz + (rand() - 0.5) * 0.25)
      const lean = (rand() - 0.5) * 0.25
      reed.rotation.z = lean
      reeds.add(reed)
      reedList.push({ reed, lean, sway: 0.035 + 0.03 * (h - 0.45) / 0.45 })
    }
  }
  scene.add(reeds)

  // Muelle (zona secundaria, a la izquierda y al fondo).
  const DOCK_X = -4.6
  const PATH_Z = -6
  const deckMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: woodTexture(0x6b4a2e, [2, 1]), roughness: 0.9 })
  const dock = new THREE.Group()
  dock.add(mesh(new THREE.BoxGeometry(2.2, 0.08, 0.9), deckMat, { x: -1.1, y: 0.28 }))
  for (const px of [-2, -1.1, -0.15]) {
    for (const pz of [-0.4, 0.4]) dock.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 8), deckMat, { x: px, y: 0.05, z: pz }))
  }
  const dockLampMat = new THREE.MeshStandardMaterial({ color: 0x3b3425, emissive: 0xffb347, emissiveIntensity: 0.15 })
  const dockLamp = mesh(new THREE.SphereGeometry(0.09, 14, 10), dockLampMat, { x: -0.1, y: 0.95, castShadow: false })
  dock.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.6, 8), deckMat, { x: -0.1, y: 0.6 }))
  dock.add(dockLamp)
  const glowTex = glowTexture()
  const dockGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.15 }))
  dockGlow.scale.setScalar(1.4)
  dockGlow.position.set(-0.1, 0.95, 0)
  dock.add(dockGlow)
  dock.position.set(DOCK_X, 0, PATH_Z)
  scene.add(dock)

  // Reflejos de las luces sobre el agua (franjas que se alargan hacia la cámara).
  const reflTex = reflectionTexture()
  function reflection(x, z, width = 0.22, length = 1.3) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(width, length),
      new THREE.MeshBasicMaterial({ map: reflTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: true }),
    )
    m.rotation.x = -Math.PI / 2
    m.position.set(x, -0.045, z + length / 2 - 0.05)
    m.renderOrder = 1
    return m
  }
  const dockReflection = reflection(DOCK_X - 0.1, PATH_Z + 0.45, 0.3, 1.6)
  scene.add(dockReflection)

  // Estela de la barca: aparece solo mientras avanza.
  const wake = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 0.75),
    new THREE.MeshBasicMaterial({ map: wakeTexture(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
  )
  wake.rotation.x = -Math.PI / 2
  wake.renderOrder = 1
  scene.add(wake)
  let boatSpeed = 0

  // Barquita.
  const BOAT_START_X = -0.4
  const BOAT_END_X = DOCK_X + 0.9
  let boat = buildBoat('velero')
  boat.position.set(BOAT_START_X, 0.02, PATH_Z)
  scene.add(boat)
  let boatTargetX = BOAT_START_X

  // Faroles a lo largo del camino.
  const lanternGroup = new THREE.Group()
  scene.add(lanternGroup)
  let lanterns = []

  function setLanterns(count) {
    // Al rearmar los faroles (vista previa → sesión) se libera lo anterior.
    disposeObject(lanternGroup)
    lanternGroup.clear()
    lanterns = []
    const postMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.9 })
    for (let i = 0; i < count; i++) {
      const x = count === 1 ? (BOAT_START_X + BOAT_END_X) / 2 : THREE.MathUtils.lerp(BOAT_START_X - 0.3, BOAT_END_X + 0.3, i / (count - 1))
      const g = new THREE.Group()
      g.position.set(x, 0, PATH_Z + 0.85)
      g.add(mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.55, 6), postMat, { y: 0.22, castShadow: false }))
      const lampMat = new THREE.MeshStandardMaterial({ color: 0x2b2a24, emissive: 0xffb347, emissiveIntensity: 0 })
      const lamp = mesh(new THREE.SphereGeometry(0.06, 12, 8), lampMat, { y: 0.52, castShadow: false })
      g.add(lamp)
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }))
      glow.scale.setScalar(0.9)
      glow.position.y = 0.52
      g.add(glow)
      lanternGroup.add(g)
      const refl = reflection(x, PATH_Z + 0.85)
      lanternGroup.add(refl)
      lanterns.push({ lampMat, glow, refl, level: 0, target: 0, seed: i * 2.3 + 1 })
    }
  }

  // level: 0..1 (con faroles agrupados por tramo puede ser parcial).
  function setLanternLevel(index, level) {
    if (lanterns[index]) lanterns[index].target = level
  }

  function resetJourney() {
    for (const l of lanterns) {
      l.target = 0
      l.level = 0
    }
    boatTargetX = BOAT_START_X
    boat.position.x = BOAT_START_X
    dockLampMat.emissiveIntensity = 0.15
    dockGlow.material.opacity = 0.15
    dockLit = false
  }

  function setBoatProgress(fraction) {
    boatTargetX = THREE.MathUtils.lerp(BOAT_START_X, BOAT_END_X, Math.min(Math.max(fraction, 0), 1))
  }

  function setBoatKind(kind) {
    const x = boat.position.x
    scene.remove(boat)
    boat = buildBoat(kind === 'bote' ? 'bote' : 'velero')
    boat.position.set(x, 0.02, PATH_Z)
    scene.add(boat)
  }

  function lightDock(on) {
    dockLampMat.emissiveIntensity = on ? 2.5 : 0.15
    dockGlow.material.opacity = on ? 0.9 : 0.15
    dockLit = on
  }
  let dockLit = false

  // Personaje.
  const AVATAR_X = 0.8
  const avatar = buildAvatar()
  avatar.root.position.set(AVATAR_X, 0, 0)
  avatar.root.rotation.y = -Math.PI / 2 // mira hacia la izquierda de la pantalla
  scene.add(avatar.root)
  // Sombra de contacto bajo los pies (asienta al personaje en el piso).
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 0.42),
    new THREE.MeshBasicMaterial({ map: contactShadowTexture(), transparent: true, depthWrite: false, opacity: 0.85 }),
  )
  contact.rotation.x = -Math.PI / 2
  contact.position.set(AVATAR_X - 0.03, 0.004, 0)
  contact.rotation.z = Math.PI / 2 // el largo del pie va en X (el personaje mira a la izquierda)
  scene.add(contact)
  // Papel cebolla: pose anterior (fría) y siguiente (cálida), solo para revisar.
  const ghosts = [buildAvatar(0x7fb8ff), buildAvatar(0xffb36b)]
  for (const g of ghosts) {
    g.root.position.copy(avatar.root.position)
    g.root.rotation.copy(avatar.root.rotation)
    g.root.visible = false
    scene.add(g.root)
  }
  // Muñeco invisible para calcular la trayectoria de la mano sin tocar el personaje.
  const probe = buildAvatar(0xffffff)
  probe.root.position.copy(avatar.root.position)
  probe.root.rotation.copy(avatar.root.rotation)
  probe.root.visible = false
  scene.add(probe.root)
  const handPath = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x7fe0cf, transparent: true, opacity: 0.85, depthTest: false }))
  const handTicks = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: 0xffffff, size: 6, sizeAttenuation: false, depthTest: false }))
  handPath.renderOrder = handTicks.renderOrder = 10
  handPath.frustumCulled = handTicks.frustumCulled = false
  handPath.visible = handTicks.visible = false
  scene.add(handPath, handTicks)
  const HAND_TIP = new THREE.Vector3(0, -0.16, 0) // punta de los dedos, en el espacio de la mano

  function handWorld(pose, target) {
    applyPose(probe, { extDeg: pose.extDeg, secondary: pose.secondary, living: livingLayer(0), blink: 0 })
    probe.root.updateMatrixWorld(true)
    return probe.hands.L.localToWorld(target.copy(HAND_TIP))
  }

  const chain = createSecondaryChain()
  const restLiving = livingLayer(0)
  applyPose(avatar, { extDeg: 0, secondary: chain.output, living: restLiving, blink: 0 })

  // Personaje modelado: la malla continua se mueve copiando el rig de piezas, que queda
  // invisible como rig de control. Si el modelo no carga, se ve el personaje de piezas.
  const pieceMeshes = []
  avatar.root.traverse((o) => o.isMesh && pieceMeshes.push(o))
  let modeled = null
  let characterKind = 'piezas'
  function showCharacter(kind) {
    characterKind = kind === 'modelado' && modeled ? 'modelado' : 'piezas'
    for (const m of pieceMeshes) m.visible = characterKind === 'piezas'
    if (modeled) modeled.model.visible = characterKind === 'modelado'
    return characterKind
  }
  const characterReady = loadCharacter(characterUrl)
    .then((model) => {
      if (disposed) {
        disposeObject(model)
        return characterKind
      }
      modeled = attachCharacter(avatar, model)
      // Tela: relieve fino en remera y pantalón (la piel queda lisa).
      const weave = fabricBump()
      model.traverse((o) => {
        if (!o.isMesh) return
        for (const mat of [o.material].flat()) {
          if (mat.name === 'remera' || mat.name === 'pantalon') {
            mat.bumpMap = weave
            mat.bumpScale = 0.35
            mat.needsUpdate = true
          }
        }
      })
      modeled.sync({ breath: restLiving.breath })
      return showCharacter('modelado')
    })
    .catch((error) => {
      console.warn('No se pudo cargar el personaje modelado; se usa el de piezas.', error)
      return showCharacter('piezas')
    })

  // Luciérnagas: viven en el mundo y siguen a un ancla en cada mano con un resorte
  // (leve retraso, nunca se adelantan), más un vuelo suave de 1-2 cm.
  const fireflies = []
  const TRAIL = 22
  for (const [key, side] of [['L', 1], ['R', -1]]) {
    const anchor = new THREE.Object3D()
    anchor.position.set(side * 0.06, -0.1, 0.0)
    avatar.hands[key].add(anchor)
    const body = new THREE.Group()
    scene.add(body)
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff3a8 }))
    body.add(core)
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 }))
    glow.scale.setScalar(0.16)
    body.add(glow)
    const light = new THREE.PointLight(0xffd56b, 0.35, 0.9, 2)
    body.add(light)

    // Estela continua: una cinta que mira a la cámara y se afina hacia la cola.
    const positions = new Float32Array(TRAIL * 2 * 3)
    const colors = new Float32Array(TRAIL * 2 * 3)
    const index = []
    for (let i = 0; i < TRAIL - 1; i++) {
      const a = i * 2
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    const ribbonGeo = new THREE.BufferGeometry()
    ribbonGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    ribbonGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    ribbonGeo.setIndex(index)
    const ribbon = new THREE.Mesh(
      ribbonGeo,
      new THREE.MeshBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, side: THREE.DoubleSide }),
    )
    ribbon.frustumCulled = false
    scene.add(ribbon)
    fireflies.push({
      anchor, body, glow, light, ribbon, positions, colors, history: [],
      springs: [createSpring(), createSpring(), createSpring()], seed: side === 1 ? 0.3 : 2.1, hover: createSpring(1), placed: false,
    })
  }

  // Cámara fija casi lateral, o vista oblicua opcional. El cambio de vista es un
  // desplazamiento suave de 0,8 s (instantáneo con movimiento reducido).
  let view = 'lateral'
  let reducedMotion = false
  const camLook = new THREE.Vector3()
  let camTween = null
  const CAMERA_TWEEN_SECONDS = 0.8

  function desiredCamera(aspect) {
    const t = Math.tan((camera.fov / 2) * DEG)
    // Cuerpo completo visible, con lugar arriba para los carteles y abajo para la consigna.
    const Y_MIN = -0.8
    const Y_MAX = aspect < 0.8 ? 2.75 : 2.1 // en pantallas angostas los carteles ocupan dos filas
    const halfHeight = (Y_MAX - Y_MIN) / 2
    const centerY = (Y_MAX + Y_MIN) / 2
    const center = new THREE.Vector3(aspect >= 1.25 ? 0.15 : AVATAR_X + 0.15, centerY, 0)
    // Y espacio detrás del cuerpo para ver los dedos.
    const halfWidthNeeded = Math.max(AVATAR_X + 0.95 - center.x, center.x - (AVATAR_X - 0.65))
    if (view === 'oblicua') {
      const look = new THREE.Vector3(AVATAR_X + 0.15, centerY + 0.1, 0)
      const angle = 38 * DEG // desde atrás y al costado: separa los dos brazos en pantalla
      const distance = Math.max(halfHeight / t, 1.0 / (t * aspect))
      return { pos: new THREE.Vector3(look.x + Math.sin(angle) * distance, centerY + 0.35, Math.cos(angle) * distance), look }
    }
    const distance = Math.max(halfHeight / t, halfWidthNeeded / (t * aspect))
    return { pos: new THREE.Vector3(center.x, centerY + 0.25, distance), look: center }
  }

  function frameCamera(animate = false) {
    const width = canvas.clientWidth || 1
    const height = canvas.clientHeight || 1
    const aspect = width / height
    renderer.setSize(width, height, false)
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    const goal = desiredCamera(aspect)
    if (animate === true && !reducedMotion) {
      camTween = { fromPos: camera.position.clone(), fromLook: camLook.clone(), goal, t: 0 }
    } else {
      camTween = null
      camera.position.copy(goal.pos)
      camLook.copy(goal.look)
      camera.lookAt(camLook)
    }
  }

  let lastLevel = 0
  let time = 0
  let livingTime = 0
  let nextBlink = 2.5
  let blinkStart = -1
  const tmp = new THREE.Vector3()
  const viewDir = new THREE.Vector3()
  const side = new THREE.Vector3()
  const dir = new THREE.Vector3()

  // extDeg: extensión del hombro que marca la guía. frozen: revisión cuadro a cuadro
  // (la capa viva se detiene y la secundaria viene calculada en `secondary`).
  function update(dt, { extDeg = 0, amplitudeDeg = 40, hold = false, frozen = false, secondary = null } = {}) {
    time += dt
    if (!frozen) livingTime += dt

    // Parpadeo cada 3 a 6 s (0,15 s).
    if (!frozen && livingTime >= nextBlink && blinkStart < 0) blinkStart = livingTime
    let blink = 0
    if (blinkStart >= 0) {
      const p = (livingTime - blinkStart) / 0.15
      blink = p < 0.5 ? smootherstep(p * 2) : 1 - smootherstep((p - 0.5) * 2)
      if (p >= 1) {
        blinkStart = -1
        blink = 0
        nextBlink = livingTime + 3 + Math.random() * 3
      }
    }

    const sec = secondary ?? chain.step(dt, extDeg, amplitudeDeg)
    const living = livingLayer(livingTime)
    applyPose(avatar, { extDeg, secondary: sec, living, blink })
    if (modeled && characterKind === 'modelado') modeled.sync({ breath: living.breath, blink })
    lastLevel = amplitudeDeg > 0 ? extDeg / amplitudeDeg : 0

    if (camTween) {
      camTween.t += dt
      const k = smootherstep(camTween.t / CAMERA_TWEEN_SECONDS)
      camera.position.lerpVectors(camTween.fromPos, camTween.goal.pos, k)
      camLook.lerpVectors(camTween.fromLook, camTween.goal.look, k)
      camera.lookAt(camLook)
      if (camTween.t >= CAMERA_TWEEN_SECONDS) camTween = null
    }

    avatar.root.updateMatrixWorld(true)
    camera.getWorldDirection(viewDir)
    for (const f of fireflies) {
      // Brillo estable en la permanencia; pulso suave en el resto.
      const pulse = reducedMotion || hold ? 1 : 0.88 + 0.12 * Math.sin(time * 3 + f.seed)
      f.glow.material.opacity = 0.85 * pulse
      f.light.intensity = 0.35 * pulse

      // Seguimiento con retraso + vuelo (más quieto en la permanencia, nulo con movimiento reducido).
      f.anchor.getWorldPosition(tmp)
      const snap = frozen || !f.placed
      springStep(f.hover, reducedMotion ? 0 : hold ? 0.3 : 1, 4, dt)
      const h = hoverOffset(time, f.seed)
      const target = [tmp.x + h.x * f.hover.x, tmp.y + h.y * f.hover.x, tmp.z + h.z * f.hover.x]
      for (let i = 0; i < 3; i++) {
        if (snap) {
          f.springs[i].x = target[i]
          f.springs[i].v = 0
        } else {
          springStep(f.springs[i], target[i], 18, dt)
        }
      }
      f.placed = true
      f.body.position.set(f.springs[0].x, f.springs[1].x, f.springs[2].x)

      // Estela continua.
      if (snap) f.history.length = 0
      f.history.unshift(f.body.position.clone())
      if (f.history.length > TRAIL) f.history.pop()
      const n = f.history.length
      for (let i = 0; i < TRAIL; i++) {
        const p = f.history[Math.min(i, n - 1)]
        const q = f.history[Math.min(i + 1, n - 1)]
        dir.subVectors(i === 0 ? p : f.history[Math.min(i - 1, n - 1)], q)
        side.crossVectors(dir, viewDir)
        if (side.lengthSq() < 1e-12) side.set(0, 0, 0)
        else side.normalize()
        const fade = 1 - i / (TRAIL - 1)
        const width = 0.016 * fade
        f.positions.set([p.x + side.x * width, p.y + side.y * width, p.z + side.z * width], i * 6)
        f.positions.set([p.x - side.x * width, p.y - side.y * width, p.z - side.z * width], i * 6 + 3)
        const a = reducedMotion || i >= n - 1 ? 0 : fade * fade * 0.6
        f.colors.set([a, a * 0.85, a * 0.42, a, a * 0.85, a * 0.42], i * 6)
      }
      f.ribbon.geometry.attributes.position.needsUpdate = true
      f.ribbon.geometry.attributes.color.needsUpdate = true
    }

    // Faroles: encendido suave y un titilar muy leve (quieto con movimiento reducido).
    for (const l of lanterns) {
      l.level += (l.target - l.level) * Math.min(1, dt * (reducedMotion ? 20 : 4))
      const f = reducedMotion ? 0 : flicker(time, l.seed)
      l.lampMat.emissiveIntensity = 2.6 * l.level * (1 + 0.06 * f)
      l.glow.material.opacity = 0.9 * l.level * (1 + 0.05 * f)
      l.refl.material.opacity = 0.5 * l.level * (1 + 0.12 * f)
      l.refl.scale.x = reducedMotion ? 1 : 1 + 0.12 * Math.sin(time * 1.7 + l.seed)
    }
    dockReflection.material.opacity = (dockLit ? 0.6 : 0.08) * (1 + 0.1 * (reducedMotion ? 0 : flicker(time, 9)))

    // Ambiente: agua con ondas, juncos al viento.
    if (!reducedMotion) {
      water.material.normalMap.offset.x += dt * 0.012
      water.material.normalMap.offset.y += dt * 0.007
      for (const r of reedList) r.reed.rotation.z = r.lean + r.sway * windAt(time, r.reed.position.x)
    } else {
      for (const r of reedList) r.reed.rotation.z = r.lean
    }

    // Barquita: avanza sin bloquear el bucle.
    const k = Math.min(1, dt * (reducedMotion ? 6 : 1.6))
    const before = boat.position.x
    boat.position.x += (boatTargetX - boat.position.x) * k
    const speed = dt > 0 ? Math.abs(boat.position.x - before) / dt : 0
    boatSpeed += (speed - boatSpeed) * Math.min(1, dt * 3)
    wake.position.set(boat.position.x + 0.95, -0.045, PATH_Z)
    wake.material.opacity = reducedMotion ? 0 : Math.min(1, boatSpeed / 0.25) * 0.7
    boat.position.y = 0.02 + (reducedMotion ? 0 : Math.sin(time * 1.3) * 0.012)
    boat.rotation.z = reducedMotion ? 0 : Math.sin(time * 1.1) * 0.02

    renderer.render(scene, camera)
  }

  function setView(next) {
    view = next
    frameCamera(true)
  }

  // Calidad: «alta» (pantalla nítida y sombras finas) o «liviana» (para equipos lentos).
  // Solo cambia la nitidez y las sombras; el movimiento y el ambiente son los mismos.
  let quality = 'alta'
  function setQuality(level) {
    quality = level === 'liviana' ? 'liviana' : 'alta'
    renderer.setPixelRatio(quality === 'alta' ? Math.min(window.devicePixelRatio || 1, 2) : 1)
    const size = quality === 'alta' ? 2048 : 1024
    key.shadow.mapSize.set(size, size)
    key.shadow.radius = quality === 'alta' ? 3 : 1.5
    if (key.shadow.map) {
      key.shadow.map.dispose()
      key.shadow.map = null
    }
    frameCamera()
    return quality
  }

  function setReducedMotion(value) {
    reducedMotion = value
  }

  const onResize = () => frameCamera()
  window.addEventListener('resize', onResize)
  frameCamera()

  return {
    update,
    setView,
    setReducedMotion,
    setQuality,
    get quality() {
      return quality
    },
    setLanterns,
    setLanternLevel,
    resetJourney,
    setBoatProgress,
    setBoatKind,
    lightDock,
    resize: () => frameCamera(),
    characterReady,
    debugCharacter: () => ({ avatar, modeled }),
    setCharacter: (kind) => showCharacter(kind),
    // Libera la escena al salir del ejercicio: geometrías, materiales, texturas y el contexto WebGL.
    dispose() {
      disposed = true
      window.removeEventListener('resize', onResize)
      disposeThree(scene, renderer)
    },
    get character() {
      return characterKind
    },
    // Para la revisión cuadro a cuadro: la cadena secundaria calculada desde el inicio del ciclo.
    resetSecondary: (extDeg, amplitudeDeg) => chain.reset(extDeg, amplitudeDeg),
    get lastLevel() {
      return lastLevel
    },
    debugSecondary: () => ({ ...chain.output }),
    // Hombro cercano y tobillo del personaje en píxeles del lienzo (para alinear el video superpuesto).
    projectLandmarks() {
      const toScreen = (v) => {
        const p = v.clone().project(camera)
        return { x: ((p.x + 1) / 2) * canvas.clientWidth, y: ((1 - p.y) / 2) * canvas.clientHeight }
      }
      const shoulder = new THREE.Vector3()
      avatar.joints.shoulderL.getWorldPosition(shoulder)
      const ankle = new THREE.Vector3(avatar.root.position.x, 0.08, shoulder.z)
      return { shoulder: toScreen(shoulder), ankle: toScreen(ankle), view }
    },
    // poses: [{ extDeg, secondary }] o null para ocultar.
    setGhosts(poses) {
      ghosts.forEach((g, i) => {
        const pose = poses?.[i]
        g.root.visible = Boolean(pose)
        if (pose) applyPose(g, { extDeg: pose.extDeg, secondary: pose.secondary, living: livingLayer(0), blink: 0 })
      })
    },
    // Trayectoria de la mano cercana: línea + marcas cada 0,1 s (el espaciado muestra la aceleración).
    setHandPath(pathPoses, tickPoses) {
      if (!pathPoses) {
        handPath.visible = handTicks.visible = false
        return
      }
      const v = new THREE.Vector3()
      const line = []
      for (const p of pathPoses) line.push(...handWorld(p, v).toArray())
      const ticks = []
      for (const p of tickPoses) ticks.push(...handWorld(p, v).toArray())
      handPath.geometry.dispose()
      handPath.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(line, 3))
      handTicks.geometry.dispose()
      handTicks.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(ticks, 3))
      handPath.visible = handTicks.visible = true
    },
    // Para pruebas visuales: posición de las manos en pantalla.
    debugHandScreen() {
      return ['L', 'R'].map((k) => {
        avatar.hands[k].getWorldPosition(tmp)
        const p = tmp.clone().project(camera)
        return { x: (p.x + 1) / 2, y: (1 - p.y) / 2, world: tmp.toArray().map((v) => +v.toFixed(3)) }
      })
    },
  }
}
