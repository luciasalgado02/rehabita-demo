// Escena 3D del jardín: el mismo personaje del muelle, visto de espaldas, frente a un
// cantero que se llena de flores (A) y mariposas (B). Luz de mañana.
// Las chispas y los trazos siguen a las manos; las flores y las mariposas son independientes
// del archivo de movimiento: el jardín solo escucha «ciclo completo».
import * as THREE from 'three'
import { smootherstep } from './clips.js'
import { disposeObject, disposeThree } from '../shared/disposeThree.js'
import { createSkeleton, applyClipPose, setRest } from './poses.js'
import { livingLayer, springStep, createSpring, createArmSecondary } from '../shared/motion.js'
import { loadCharacter, attachCharacter } from './character.js'
import { fabricBump, contactShadowTexture, windAt, seeded, lawnTexture, soilTexture, wingTexture, glowTexture, skyTexture, woodTexture } from '../shared/environment.js'

const DEG = Math.PI / 180
const COLORS = {
  coral: 0xf2735a,
  gold: 0xf3b53c,
  bud: 0x6e9a4c,
  stem: 0x4f7f3a,
  leaf: 0x5f9445,
  stroke: 0x7fe6dc,
}

function mesh(geometry, material, { x = 0, y = 0, z = 0, castShadow = true } = {}) {
  const m = new THREE.Mesh(geometry, material)
  m.position.set(x, y, z)
  m.castShadow = castShadow
  return m
}

function capsule(radius, length, material) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length, 6, 14), material)
  m.position.y = -length / 2
  m.castShadow = true
  return m
}

// ---------- personaje de piezas (respaldo si el modelo no carga, y fantasmas) ----------
// Mismas medidas y colores que el personaje del muelle. Mira hacia +Z.
function buildPieces(ghost = null) {
  const sk = createSkeleton()
  const bump = ghost ? null : fabricBump()
  const mat = {
    skin: new THREE.MeshStandardMaterial({ color: 0xc68a63, roughness: 0.65 }),
    shirt: new THREE.MeshStandardMaterial({ color: 0xe3b75c, roughness: 0.85, bumpMap: bump, bumpScale: 0.35 }),
    pants: new THREE.MeshStandardMaterial({ color: 0x40548a, roughness: 0.9, bumpMap: bump, bumpScale: 0.35 }),
    shoes: new THREE.MeshStandardMaterial({ color: 0x4a3426, roughness: 0.8 }),
    hair: new THREE.MeshStandardMaterial({ color: 0x2a1d17, roughness: 0.95 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 0.6 }),
  }
  const hips = mesh(new THREE.CapsuleGeometry(0.135, 0.08, 6, 16), mat.pants)
  hips.scale.set(1.12, 1, 0.78)
  sk.pelvis.add(hips)
  const waist = mesh(new THREE.CylinderGeometry(0.13, 0.14, 0.16, 18), mat.shirt, { y: 0.04 })
  waist.scale.z = 0.76
  sk.spine.add(waist)
  const torso = mesh(new THREE.CapsuleGeometry(0.15, 0.2, 6, 18), mat.shirt, { y: 0.1 })
  torso.scale.set(1.12, 1, 0.72)
  sk.chest.add(torso)
  sk.chest.add(mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.1, 12), mat.skin, { y: 0.3 }))
  const skull = mesh(new THREE.SphereGeometry(0.105, 24, 18), mat.skin)
  skull.scale.set(0.9, 1.06, 1)
  sk.head.add(skull)
  const hair = mesh(new THREE.SphereGeometry(0.112, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), mat.hair, { y: 0.02, z: -0.012 })
  hair.scale.set(0.94, 1.05, 1.04)
  hair.rotation.x = -0.45
  sk.head.add(hair)
  const hairBack = mesh(new THREE.SphereGeometry(0.1, 18, 12), mat.hair, { y: -0.01, z: -0.035 })
  hairBack.scale.set(0.95, 0.9, 0.8)
  sk.head.add(hairBack)
  const eyes = []
  for (const side of [-1, 1]) {
    const eye = mesh(new THREE.SphereGeometry(0.011, 10, 8), mat.dark, { x: side * 0.035, y: 0.015, z: 0.093, castShadow: false })
    eyes.push(eye)
    sk.head.add(eye)
  }
  sk.head.add(mesh(new THREE.SphereGeometry(0.016, 10, 8), mat.skin, { y: -0.01, z: 0.104, castShadow: false }))

  for (const [K, side] of [['L', 1], ['R', -1]]) {
    const shoulder = sk.joints[`shoulder${K}`]
    shoulder.add(mesh(new THREE.SphereGeometry(0.058, 16, 12), mat.shirt))
    const sleeve = capsule(0.056, 0.1, mat.shirt)
    sleeve.position.y = -0.07
    shoulder.add(sleeve)
    shoulder.add(capsule(0.042, 0.22, mat.skin))
    const elbow = sk.joints[`elbow${K}`]
    elbow.add(capsule(0.037, 0.21, mat.skin))
    elbow.add(mesh(new THREE.SphereGeometry(0.04, 14, 10), mat.skin))
    sk.joints[`wrist${K}`].add(mesh(new THREE.SphereGeometry(0.032, 12, 8), mat.skin))
    const hand = sk.hands[K]
    hand.add(mesh(new THREE.BoxGeometry(0.026, 0.085, 0.072), mat.skin, { y: -0.045 }))
    const fingerGeo = new THREE.CapsuleGeometry(0.0095, 0.055, 4, 8)
    for (let i = 0; i < 4; i++) {
      sk.fingers[K].add(mesh(fingerGeo, mat.skin, { y: -0.032 + (i === 0 || i === 3 ? 0.006 : 0), z: -0.026 + i * 0.0175 }))
    }
    const thumb = new THREE.Group()
    thumb.position.set(side * -0.006, -0.03, 0.038)
    thumb.rotation.set(0.55, 0, side * -0.25)
    thumb.add(mesh(new THREE.CapsuleGeometry(0.011, 0.04, 4, 8), mat.skin, { y: -0.026 }))
    hand.add(thumb)
    // Punto de referencia en el centro de la palma (para chispas y trazos).
    const palm = new THREE.Object3D()
    palm.name = `palma${K}`
    palm.position.set(0, -0.06, 0)
    hand.add(palm)
    sk.hands[K].userData.palm = palm
  }
  for (const side of [1, -1]) {
    const hip = new THREE.Group()
    hip.position.set(side * 0.088, -0.04, 0)
    sk.pelvis.add(hip)
    hip.add(capsule(0.072, 0.36, mat.pants))
    const knee = new THREE.Group()
    knee.position.y = -0.43
    hip.add(knee)
    knee.add(capsule(0.058, 0.36, mat.pants))
    knee.add(mesh(new THREE.BoxGeometry(0.095, 0.06, 0.25), mat.shoes, { y: -0.425, z: 0.045 }))
  }
  if (ghost) {
    const ghostMat = new THREE.MeshBasicMaterial({ color: ghost, transparent: true, opacity: 0.32, depthWrite: false })
    const arm = new Set()
    for (const K of ['L', 'R']) sk.joints[`clavicle${K}`].traverse((o) => o.isMesh && arm.add(o))
    sk.root.traverse((o) => {
      if (o.isMesh) {
        o.material = ghostMat
        o.castShadow = false
        o.visible = arm.has(o)
      }
    })
  }
  setRest(sk)
  return { ...sk, torso, eyes }
}

// Capa viva sobre tronco y cabeza (antes de resolver los brazos: la IK la compensa y
// las manos quedan donde tienen que estar). Con las manos en la cabeza, la cabeza se aquieta.
function applyLiving(sk, living, block, s) {
  const still = block === 'B' ? 1 - 0.8 * s : 1
  sk.torso.scale.set(1.12 * (1 + 0.006 * living.breath), 1 + 0.004 * living.breath, 0.72 * (1 + 0.014 * living.breath))
  sk.chest.rotation.x = -0.5 * DEG * living.breath
  sk.spine.rotation.z = 0.3 * DEG * living.sway
  sk.head.rotation.set((0.5 * living.breath + 0.35 * living.nod) * DEG * still, 0, -0.25 * DEG * living.sway * still)
}

// ---------- flores ----------
// kind: 'amapola' (coral, 5 pétalos anchos) o 'dorada' (12 pétalos finos).
function buildFlower(kind, rand, { decorative = false } = {}) {
  const color = kind === 'amapola' ? COLORS.coral : COLORS.gold
  const group = new THREE.Group()
  const height = decorative ? 0.18 + rand() * 0.1 : 0.42 + rand() * 0.16
  const stemMat = new THREE.MeshStandardMaterial({ color: COLORS.stem, roughness: 0.8 })
  const stem = mesh(new THREE.CylinderGeometry(0.006, 0.009, height, 6), stemMat, { y: height / 2 })
  group.add(stem)
  if (!decorative) {
    const leafGeo = new THREE.SphereGeometry(0.05, 10, 6)
    for (const s of [1, -1]) {
      const leaf = mesh(leafGeo, new THREE.MeshStandardMaterial({ color: COLORS.leaf, roughness: 0.75 }), { x: s * 0.03, y: height * (0.25 + rand() * 0.2) })
      leaf.scale.set(0.9, 0.18, 0.4)
      leaf.rotation.z = s * 0.5
      group.add(leaf)
    }
  }
  const head = new THREE.Group()
  head.position.y = height
  head.rotation.x = -35 * DEG // mira apenas hacia la cámara (que está detrás del personaje)
  group.add(head)
  const size = decorative ? 0.6 : 1
  const petalMat = new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide, emissive: color, emissiveIntensity: 0.06 })
  const count = kind === 'amapola' ? 5 : 12
  const petals = []
  const petalGeo = new THREE.SphereGeometry(kind === 'amapola' ? 0.05 * size : 0.034 * size, 10, 6)
  for (let i = 0; i < count; i++) {
    const pivot = new THREE.Group()
    pivot.rotation.y = (i / count) * Math.PI * 2
    const tilt = new THREE.Group()
    pivot.add(tilt)
    const p = new THREE.Mesh(petalGeo, petalMat)
    p.castShadow = true
    p.scale.set(kind === 'amapola' ? 0.95 : 0.38, 0.12, 1)
    p.position.z = (kind === 'amapola' ? 0.045 : 0.036) * size
    tilt.add(p)
    head.add(pivot)
    petals.push(tilt)
  }
  const centerMat = new THREE.MeshStandardMaterial({ color: kind === 'amapola' ? 0x2b1f2a : 0xc9691d, roughness: 0.7 })
  const center = mesh(new THREE.SphereGeometry(0.018 * size, 10, 8), centerMat, { y: 0.008 })
  center.scale.y = 0.6
  head.add(center)
  const budMat = new THREE.MeshStandardMaterial({ color: COLORS.bud, roughness: 0.7 })
  const bud = mesh(new THREE.SphereGeometry(0.032 * size, 12, 10), budMat, { y: 0.02 })
  bud.scale.set(1, 1.45, 1)
  head.add(bud)
  const flower = {
    group,
    head,
    kind,
    color: new THREE.Color(color),
    budColor: new THREE.Color(COLORS.bud),
    tint: 0,
    open: 0,
    openTarget: 0,
    openStart: -1,
    swaySeed: rand() * 10,
    setTint(k) {
      flower.tint = Math.max(0, Math.min(1, k))
      budMat.color.copy(flower.budColor).lerp(flower.color, flower.tint)
      budMat.emissive.copy(flower.color).multiplyScalar(0.25 * flower.tint)
    },
    setOpen(k) {
      flower.open = k
      const e = smootherstep(k)
      for (const t of petals) t.rotation.x = (-80 + 72 * e) * DEG // de cerrados (hacia arriba) a abiertos
      for (const t of petals) t.scale.setScalar(0.35 + 0.65 * e)
      bud.visible = e < 0.98
      bud.scale.set(1 - 0.5 * e, 1.45 * (1 - 0.6 * e), 1 - 0.5 * e)
      center.visible = e > 0.15
      for (const t of petals) t.visible = e > 0.01
    },
  }
  flower.setOpen(0)
  flower.setTint(0)
  return flower
}

// ---------- mariposas ----------
let wingTextures = null
const BUTTERFLY_SCALE = 2.4
// Posada, de perfil a la cámara: así las alas levantadas se ven de frente y no de canto.
const landedYaw = (seed) => (seed > 5 ? 1 : -1) * Math.PI / 2 + (seed - 5) * 0.06
function buildButterfly() {
  wingTextures ??= { upper: wingTexture({ upper: true }), lower: wingTexture({ upper: false }) }
  const group = new THREE.Group()
  const body = mesh(new THREE.CapsuleGeometry(0.0045, 0.03, 4, 8), new THREE.MeshStandardMaterial({ color: 0x1c2b2e, roughness: 0.6 }))
  body.rotation.x = Math.PI / 2
  group.add(body)
  const wings = []
  for (const side of [1, -1]) {
    const hinge = new THREE.Group()
    group.add(hinge)
    for (const upper of [true, false]) {
      const mat = new THREE.MeshStandardMaterial({ map: upper ? wingTextures.upper : wingTextures.lower, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, roughness: 0.55, emissive: 0x1a6c6a, emissiveIntensity: 0.25 })
      const geo = new THREE.PlaneGeometry(0.06, 0.06)
      geo.translate(0.03, 0, 0)
      const w = new THREE.Mesh(geo, mat)
      w.castShadow = true
      w.rotation.x = -Math.PI / 2 // el ala queda horizontal: +Y de la textura apunta hacia adelante
      w.position.z = upper ? 0.004 : -0.006
      if (side === -1) w.scale.x = -1
      hinge.add(w)
    }
    wings.push({ hinge, side })
  }
  group.scale.setScalar(BUTTERFLY_SCALE)
  return {
    group,
    flap(angle) {
      for (const { hinge, side } of wings) hinge.rotation.z = side * angle
    },
  }
}

// Curva de Bézier cúbica.
function bezier(p0, p1, p2, p3, t, out) {
  const u = 1 - t
  return out.set(0, 0, 0)
    .addScaledVector(p0, u * u * u)
    .addScaledVector(p1, 3 * u * u * t)
    .addScaledVector(p2, 3 * u * t * t)
    .addScaledVector(p3, t * t * t)
}

// ---------- escenario ----------
export function createStage(canvas, { characterUrl, blocks } = {}) {
  let disposed = false
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  scene.background = skyTexture()
  scene.fog = new THREE.Fog(0xdfeadf, 12, 40)
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 120)

  // Luz de mañana: sol cálido y bajo detrás de la cámara (ilumina la espalda y proyecta
  // sombras largas hacia el jardín), cielo celeste de relleno y un contraluz dorado suave.
  scene.add(new THREE.HemisphereLight(0xcfe6f5, 0x6b8a4a, 1.1))
  const sun = new THREE.DirectionalLight(0xffe2b0, 2.2)
  sun.position.set(-2.6, 3.2, -4.2)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.radius = 3
  sun.shadow.camera.left = -3
  sun.shadow.camera.right = 3
  sun.shadow.camera.top = 3
  sun.shadow.camera.bottom = -2
  sun.shadow.camera.far = 20
  sun.shadow.bias = -0.0008
  scene.add(sun)
  const rim = new THREE.DirectionalLight(0xffd27a, 0.7)
  rim.position.set(2, 2.5, 5)
  scene.add(rim)

  // Césped y cantero.
  const lawn = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0xffffff, map: lawnTexture([30, 30]), roughness: 1 }))
  lawn.rotation.x = -Math.PI / 2
  lawn.receiveShadow = true
  scene.add(lawn)
  const bed = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.MeshStandardMaterial({ color: 0xffffff, map: soilTexture([3, 2]), roughness: 1 }))
  bed.rotation.x = -Math.PI / 2
  bed.scale.set(2.5, 1.05, 1)
  bed.position.set(0, 0.006, 1.75)
  bed.receiveShadow = true
  scene.add(bed)
  // Borde de piedritas del cantero.
  {
    const rand = seeded(5)
    const stoneGeo = new THREE.SphereGeometry(0.05, 8, 6)
    const stones = new THREE.InstancedMesh(stoneGeo, new THREE.MeshStandardMaterial({ color: 0xd8cfbf, roughness: 0.9 }), 90)
    const m = new THREE.Matrix4()
    for (let i = 0; i < 90; i++) {
      const a = (i / 90) * Math.PI * 2
      const s = 0.8 + rand() * 0.5
      m.compose(new THREE.Vector3(Math.cos(a) * 2.52, 0.015, 1.75 + Math.sin(a) * 1.07), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rand() * 3, 0)), new THREE.Vector3(s * 1.3, s * 0.55, s))
      stones.setMatrixAt(i, m)
    }
    stones.receiveShadow = true
    stones.castShadow = true
    scene.add(stones)
  }

  // Seto, árboles y lomas lejanas: fondo verde suave, lejos del recorrido de las manos.
  {
    const rand = seeded(11)
    const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x4f7d40, roughness: 0.95 })
    const hedge = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 12, 10), hedgeMat, 26)
    const m = new THREE.Matrix4()
    for (let i = 0; i < 26; i++) {
      const x = -6.5 + i * 0.52
      const s = 0.85 + rand() * 0.3
      m.compose(new THREE.Vector3(x, 0.35 * s, 4.6 + rand() * 0.2), new THREE.Quaternion(), new THREE.Vector3(s, s * 0.95, s * 0.8))
      hedge.setMatrixAt(i, m)
    }
    hedge.castShadow = true
    hedge.receiveShadow = true
    scene.add(hedge)
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: woodTexture(0x6a4b33, [1, 2]), roughness: 1 })
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x6c9a4e, roughness: 0.95 })
    for (const [x, z, h] of [[-4.2, 7.5, 2.6], [3.8, 8.5, 3.0], [-1.2, 11, 3.2], [6.5, 6.2, 2.2]]) {
      const tree = new THREE.Group()
      tree.position.set(x, 0, z)
      tree.add(mesh(new THREE.CylinderGeometry(0.1, 0.16, h, 8), trunkMat, { y: h / 2 }))
      for (let k = 0; k < 5; k++) {
        const r = 0.7 + rand() * 0.4
        const c = mesh(new THREE.SphereGeometry(r, 14, 10), leafMat, { x: (rand() - 0.5) * 1.1, y: h + (rand() - 0.2) * 0.8, z: (rand() - 0.5) * 0.9 })
        tree.add(c)
      }
      scene.add(tree)
    }
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x9cbf7c, roughness: 1 })
    for (const [x, z, sx, sy] of [[-14, 26, 14, 3.5], [8, 30, 18, 4.5], [24, 24, 10, 3]]) {
      const hill = mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), hillMat, { x, z, castShadow: false })
      hill.scale.set(sx, sy, 6)
      scene.add(hill)
    }
  }

  // Pasto y margaritas del césped (se mecen con el viento; quietos con movimiento reducido).
  const rand = seeded(7)
  const tufts = []
  {
    const tuftGeo = new THREE.ConeGeometry(0.012, 0.12, 4)
    tuftGeo.translate(0, 0.06, 0)
    const tuftMat = new THREE.MeshStandardMaterial({ color: 0x5d8c45, roughness: 1 })
    const count = 520
    const grass = new THREE.InstancedMesh(tuftGeo, tuftMat, count)
    for (let i = 0; i < count; i++) {
      let x
      let z
      do {
        x = (rand() - 0.5) * 9
        z = -1.2 + rand() * 6
      } while ((x / 2.6) ** 2 + ((z - 1.75) / 1.15) ** 2 < 1 || Math.hypot(x, z) < 0.35)
      tufts.push({ x, z, yaw: rand() * Math.PI, s: 0.7 + rand() * 0.8 })
    }
    grass.userData.tufts = tufts
    grass.receiveShadow = true
    scene.add(grass)
    tufts.mesh = grass
  }
  const daisies = []
  {
    const r2 = seeded(19)
    for (let i = 0; i < 26; i++) {
      let x
      let z
      do {
        x = (r2() - 0.5) * 8
        z = -0.8 + r2() * 4.5
      } while ((x / 2.7) ** 2 + ((z - 1.75) / 1.25) ** 2 < 1 || Math.hypot(x, z) < 0.6)
      const f = buildFlower(r2() < 0.5 ? 'dorada' : 'amapola', r2, { decorative: true })
      f.group.position.set(x, 0, z)
      f.setOpen(1)
      f.setTint(1)
      scene.add(f.group)
      daisies.push(f)
    }
  }

  // Sombra de contacto bajo los pies.
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), new THREE.MeshBasicMaterial({ map: contactShadowTexture(), transparent: true, depthWrite: false, opacity: 0.55 }))
  contact.rotation.x = -Math.PI / 2
  contact.position.set(0, 0.004, 0.02)
  scene.add(contact)

  // ---------- personaje ----------
  const avatar = buildPieces()
  scene.add(avatar.root)
  const pieceMeshes = []
  avatar.root.traverse((o) => o.isMesh && pieceMeshes.push(o))
  const probe = buildPieces('#ffffff')
  probe.root.visible = false
  scene.add(probe.root)
  let modeled = null
  let characterKind = 'piezas'
  let characterReady = Promise.resolve(false)
  function showCharacter(kind) {
    characterKind = kind === 'modelado' && modeled ? 'modelado' : 'piezas'
    for (const m of pieceMeshes) m.visible = characterKind === 'piezas'
    if (modeled) modeled.model.visible = characterKind === 'modelado'
    return characterKind
  }
  characterReady = loadCharacter(characterUrl)
    .then((gltf) => {
      if (disposed) {
        disposeObject(gltf.scene)
        return false
      }
      modeled = attachCharacter(gltf, { blocks })
      scene.add(modeled.model)
      modeled.model.visible = false
      return true
    })
    .catch((err) => {
      console.warn('No se pudo cargar el personaje modelado; se usa el de piezas.', err)
      return false
    })

  // Fantasmas (papel cebolla) y trayectorias de las manos, para revisar.
  const GHOST_COLORS = ['#7fb4ff', '#9fd0ff', '#c4e3ff', '#e6f3ff']
  const ghosts = GHOST_COLORS.map((c) => {
    const g = buildPieces(c)
    g.root.visible = false
    scene.add(g.root)
    return g
  })
  const pathLines = ['L', 'R'].map(() => {
    const line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x338ced, transparent: true, opacity: 0.9, depthTest: false }))
    line.renderOrder = 5
    line.visible = false
    scene.add(line)
    return line
  })

  // ---------- efectos ligados a las manos ----------
  const glow = glowTexture()
  const sparkMat = () => new THREE.SpriteMaterial({ map: glow, color: 0xffe9a8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })
  // Dos chispas (una por mano) que siguen a las palmas con un resorte (sin rebotes).
  const sparks = ['L', 'R'].map((K, i) => {
    const sprite = new THREE.Sprite(sparkMat())
    sprite.scale.setScalar(0.11)
    sprite.renderOrder = 6
    scene.add(sprite)
    return { K, sprite, sx: createSpring(0), sy: createSpring(0), sz: createSpring(0), seed: i * 3.1, ready: false }
  })
  // Chispas que viajan de las manos a la flor al completar un ciclo de A.
  const flyingSparks = []
  // Dos trazos suaves (uno por mano) que dibujan las alas durante la ida de B.
  const STROKE_POINTS = 90
  const strokes = ['L', 'R'].map(() => {
    const positions = new Float32Array(STROKE_POINTS * 3)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setDrawRange(0, 0)
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: COLORS.stroke, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }))
    line.renderOrder = 6
    line.frustumCulled = false
    scene.add(line)
    // Puntitos brillantes a lo largo del trazo para que se vea más grueso y suave.
    const dots = new THREE.Points(geo, new THREE.PointsMaterial({ color: COLORS.stroke, size: 0.03, map: glow, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }))
    dots.renderOrder = 6
    dots.frustumCulled = false
    scene.add(dots)
    return { positions, geo, line, dots, count: 0, opacity: 0 }
  })

  // ---------- jardín de recompensas ----------
  const flowers = []
  const butterflies = []
  function clearGarden() {
    // Al rearmar el jardín (vista previa → sesión) se libera lo anterior.
    for (const f of flowers) {
      scene.remove(f.group)
      disposeObject(f.group)
    }
    for (const b of butterflies) {
      scene.remove(b.group)
      disposeObject(b.group)
    }
    flowers.length = 0
    butterflies.length = 0
  }
  // Lugares en el cantero: medialuna frente al personaje, alternando lados, de cerca a lejos.
  function bedSlots(count) {
    const slots = []
    const r = seeded(101)
    const rows = [
      { z: 1.05, xs: [-0.75, 0.75, -1.3, 1.3, -1.8, 1.8] },
      { z: 1.65, xs: [-0.5, 0.5, -1.05, 1.05, -1.6, 1.6, -2.1, 2.1] },
      { z: 2.25, xs: [-0.25, 0.25, -0.8, 0.8, -1.35, 1.35, -1.85, 1.85] },
      { z: 2.6, xs: [-0.55, 0.55, -1.1, 1.1, 0] },
    ]
    for (const row of rows) for (const x of row.xs) slots.push(new THREE.Vector3(x + (r() - 0.5) * 0.12, 0, row.z + (r() - 0.5) * 0.12))
    while (slots.length < count) slots.push(new THREE.Vector3((r() - 0.5) * 4.2, 0, 1.0 + r() * 1.6))
    return slots.slice(0, count)
  }
  // flowers: flores que va a abrir A. butterflies: mariposas que va a traer B.
  // preOpen: si solo hay mariposas, el jardín ya tiene flores (abiertas) donde posarse.
  function setGarden({ flowers: nFlowers = 0, butterflies: nButterflies = 0, preOpen = false } = {}) {
    clearGarden()
    const total = Math.max(nFlowers, preOpen ? Math.max(6, nButterflies) : 0)
    const slots = bedSlots(Math.min(total, 30))
    const r = seeded(77)
    slots.forEach((p, i) => {
      const f = buildFlower(i % 2 === 0 ? 'amapola' : 'dorada', r)
      f.group.position.copy(p)
      f.group.rotation.y = (r() - 0.5) * 0.6
      if (preOpen) {
        f.setTint(1)
        f.setOpen(1)
      }
      scene.add(f.group)
      flowers.push(f)
    })
    for (let i = 0; i < Math.min(nButterflies, 30); i++) {
      const b = buildButterfly()
      b.group.visible = false
      scene.add(b.group)
      butterflies.push({ ...b, state: 'hidden', t: 0, from: null, spot: null, seed: r() * 10 })
    }
  }

  function flowerHead(index, out = new THREE.Vector3()) {
    const f = flowers[index]
    if (!f) return null
    f.group.updateMatrixWorld(true)
    return f.head.getWorldPosition(out)
  }

  // Abre la flor «index» (al terminar el regreso de A). instant: restaurar sin animación.
  function openFlower(index, { instant = false } = {}) {
    const f = flowers[index]
    if (!f) return
    if (instant || reducedMotion) {
      f.setTint(1)
      f.openTarget = 1
      f.openStart = instant ? -1 : time
      if (instant) f.setOpen(1)
      return
    }
    // Las chispas de las manos viajan hasta el pimpollo y lo abren.
    const target = flowerHead(index)
    for (const s of sparks) {
      if (!s.ready) continue
      const sprite = new THREE.Sprite(sparkMat())
      sprite.scale.setScalar(0.1)
      sprite.material.opacity = 0.95
      scene.add(sprite)
      const from = new THREE.Vector3(s.sx.x, s.sy.x, s.sz.x)
      const mid = from.clone().lerp(target, 0.5)
      mid.y += 0.9
      flyingSparks.push({ sprite, from, c1: from.clone().add(new THREE.Vector3(0, 0.7, 0)), c2: mid, to: target.clone(), t: 0, duration: 1.1, flower: f })
    }
    f.pendingOpen = true
  }

  function burst(at) {
    for (let i = 0; i < 6; i++) {
      const sprite = new THREE.Sprite(sparkMat())
      sprite.scale.setScalar(0.05)
      sprite.material.opacity = 0.9
      scene.add(sprite)
      const a = (i / 6) * Math.PI * 2
      flyingSparks.push({ sprite, burst: true, from: at.clone(), dir: new THREE.Vector3(Math.cos(a), 0.6, Math.sin(a)).multiplyScalar(0.28), t: 0, duration: 0.8 })
    }
  }

  // Mariposa «index»: nace entre los dos trazos (sobre la cabeza) y se posa en una flor.
  function releaseButterfly(index, { instant = false } = {}) {
    const b = butterflies[index]
    if (!b) return
    const openOnes = flowers.filter((f) => f.open > 0.5 || f.openTarget === 1)
    const pool = openOnes.length ? openOnes : flowers.length ? flowers : daisies
    const host = pool[index % pool.length]
    host.group.updateMatrixWorld(true)
    const spot = host.head.getWorldPosition(new THREE.Vector3())
    spot.y += 0.035
    // Si hay más mariposas que flores, se reparten alrededor de la cabezuela.
    const around = Math.floor(index / pool.length)
    if (around > 0) {
      spot.x += Math.cos(around * 2.1) * 0.05
      spot.z += Math.sin(around * 2.1) * 0.05
    }
    b.spot = spot
    b.group.visible = true
    if (instant || reducedMotion) {
      b.state = 'landed'
      b.group.position.copy(spot)
      b.group.rotation.set(0, landedYaw(b.seed), 0)
      b.fade = instant ? 1 : 0
      return
    }
    const from = new THREE.Vector3()
    let n = 0
    for (const s of strokes) {
      if (s.count) {
        from.add(new THREE.Vector3().fromArray(s.positions, (s.count - 1) * 3))
        n++
      }
    }
    if (n) from.divideScalar(n)
    else from.set(0, 1.95, -0.1)
    from.y += 0.12
    b.from = from
    b.c1 = from.clone().add(new THREE.Vector3((b.seed - 5) * 0.15, 0.6, 0.4))
    b.c2 = spot.clone().add(new THREE.Vector3(0, 0.7, -0.3))
    b.state = 'flying'
    b.t = 0
    b.fade = 0
    b.group.position.copy(from)
  }

  // Restaurar el jardín (por ejemplo, al reanudar): sin animaciones.
  function restoreGarden({ opened = 0, landed = 0 } = {}) {
    for (let i = 0; i < opened; i++) openFlower(i, { instant: true })
    for (let i = 0; i < landed; i++) releaseButterfly(i, { instant: true })
  }

  // ---------- cámara ----------
  let view = 'posterior'
  let reducedMotion = false
  const camLook = new THREE.Vector3()
  let camTween = null
  function desiredCamera(aspect) {
    const t = Math.tan((camera.fov / 2) * DEG)
    // Cuerpo completo con lugar arriba para los carteles y abajo para la consigna.
    const Y_MIN = -0.55
    const Y_MAX = aspect < 0.8 ? 2.85 : 2.3
    const halfHeight = (Y_MAX - Y_MIN) / 2
    const centerY = (Y_MAX + Y_MIN) / 2
    const halfWidth = 1.05 // brazos abiertos en B (±0,72 m) con margen
    const distance = Math.max(halfHeight / t, halfWidth / (t * aspect))
    const look = new THREE.Vector3(0, centerY, 0)
    if (view === 'oblicua') {
      const angle = 40 * DEG // desde atrás y al costado izquierdo: separa las dos manos en pantalla
      return { pos: new THREE.Vector3(Math.sin(angle) * distance, centerY + 0.3, -Math.cos(angle) * distance), look }
    }
    return { pos: new THREE.Vector3(0, centerY + 0.25, -distance), look }
  }
  function frameCamera(animate = false) {
    const width = canvas.clientWidth || 1
    const height = canvas.clientHeight || 1
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    const goal = desiredCamera(camera.aspect)
    if (animate === true && !reducedMotion) {
      camTween = { fromPos: camera.position.clone(), fromLook: camLook.clone(), goal, t: 0 }
    } else {
      camTween = null
      camera.position.copy(goal.pos)
      camLook.copy(goal.look)
      camera.lookAt(camLook)
    }
  }

  // ---------- bucle ----------
  let time = 0
  let livingTime = 0
  let nextBlink = 2.5
  let blinkStart = -1
  const armSecondary = createArmSecondary()
  const tmp = new THREE.Vector3()
  const tmp2 = new THREE.Vector3()
  const toCam = new THREE.Vector3()
  let lastBlock = 'A'
  let lastPhase = 'prep'
  let lastPose = { block: 'A', phase: 'prep', s: 0 }

  // Punto de la palma un poco hacia la cámara, para que chispas y trazos no queden tapados.
  function palmPoint(K, out) {
    const node = characterKind === 'modelado' && modeled ? modeled.hands[K] : avatar.hands[K].userData.palm
    node.getWorldPosition(out)
    toCam.copy(camera.position).sub(out).normalize()
    return out.addScaledVector(toCam, 0.035)
  }

  // block, phase, s: pose de la guía (s = avance del recorrido 0..1).
  // effects: mostrar chispas/trazos. budIndex: pimpollo que se colorea en este ciclo.
  // frozen: revisión cuadro a cuadro (la capa viva y la secundaria se detienen).
  function update(dt, { block = 'A', phase = 'prep', s = 0, phaseProgress = 0, effects = false, budIndex = -1, frozen = false } = {}) {
    time += dt
    if (!frozen) livingTime += dt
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
    const living = reducedMotion ? { breath: 0.5, sway: 0, nod: 0 } : livingLayer(livingTime)
    if (block !== lastBlock && s === 0) armSecondary.reset(0)
    const secondary = frozen ? { wristDeg: 0, fingerCurlDeg: 10 } : armSecondary.step(dt, s)
    lastBlock = block
    lastPose = { block, phase, s }

    applyLiving(avatar, living, block, s)
    for (const eye of avatar.eyes) eye.scale.y = 1 - 0.9 * blink
    applyClipPose(avatar, block, s, secondary)
    if (modeled && characterKind === 'modelado') {
      modeled.pose(block, phase, s, { breath: living.breath, blink, wristDeg: secondary.wristDeg, phaseProgress })
    }
    avatar.root.updateMatrixWorld(true)
    if (modeled) modeled.model.updateMatrixWorld(true)

    // Chispas de A: aparecen con la ida, siguen a las palmas y se apagan al volver.
    const sparkOn = effects && block === 'A' && phase !== 'prep'
    for (const sp of sparks) {
      palmPoint(sp.K, tmp)
      if (!sp.ready) {
        sp.sx.x = tmp.x
        sp.sy.x = tmp.y
        sp.sz.x = tmp.z
        sp.ready = true
      }
      const omega = reducedMotion ? 40 : 16
      springStep(sp.sx, tmp.x, omega, dt)
      springStep(sp.sy, tmp.y, omega, dt)
      springStep(sp.sz, tmp.z, omega, dt)
      const tw = reducedMotion ? 0 : 0.004 * Math.sin(time * 6 + sp.seed)
      sp.sprite.position.set(sp.sx.x, sp.sy.x + tw, sp.sz.x)
      const target = sparkOn ? Math.max(0.25, Math.min(1, s * 1.6)) : 0
      sp.sprite.material.opacity += (target - sp.sprite.material.opacity) * Math.min(1, dt * 8)
      const pulse = reducedMotion ? 1 : 1 + 0.12 * Math.sin(time * 5 + sp.seed)
      sp.sprite.scale.setScalar(0.1 * pulse)
    }
    // El pimpollo de este ciclo toma color a medida que las manos llegan a la espalda.
    if (budIndex >= 0 && flowers[budIndex] && block === 'A' && effects && phase !== 'prep') {
      const f = flowers[budIndex]
      f.setTint(Math.max(f.tint, Math.min(1, s)))
    }

    // Trazos de B: se dibujan en la ida, quedan en la permanencia y se desvanecen al volver.
    for (const [i, st] of strokes.entries()) {
      const K = i === 0 ? 'L' : 'R'
      if (!(effects && block === 'B') || phase === 'prep') {
        if (phase === 'prep' || !effects || block !== 'B') {
          st.opacity = Math.max(0, st.opacity - dt * 1.5)
          if (st.opacity === 0) {
            st.count = 0
            st.geo.setDrawRange(0, 0)
          }
        }
      } else if (phase === 'out') {
        if (lastPhase !== 'out') {
          st.count = 0 // trazo nuevo en cada ida
          st.geo.setDrawRange(0, 0)
        }
        palmPoint(K, tmp)
        const last = st.count ? tmp2.fromArray(st.positions, (st.count - 1) * 3) : null
        if (!last || last.distanceTo(tmp) > 0.012) {
          if (st.count >= STROKE_POINTS) {
            st.positions.copyWithin(0, 3)
            st.count = STROKE_POINTS - 1
          }
          tmp.toArray(st.positions, st.count * 3)
          st.count++
          st.geo.attributes.position.needsUpdate = true
          st.geo.setDrawRange(0, st.count)
          st.geo.computeBoundingSphere()
        }
        st.opacity = Math.min(0.85, st.opacity + dt * 2)
      } else if (phase === 'back') {
        st.opacity = 0.85 * Math.max(0.15, s)
      }
      st.line.material.opacity = st.opacity
      st.dots.material.opacity = st.opacity * 0.9
    }
    lastPhase = phase

    // Chispas en viaje hacia la flor y destellos.
    for (let k = flyingSparks.length - 1; k >= 0; k--) {
      const f = flyingSparks[k]
      f.t += dt / f.duration
      const u = Math.min(1, f.t)
      if (f.burst) {
        f.sprite.position.copy(f.from).addScaledVector(f.dir, smootherstep(u))
        f.sprite.material.opacity = 0.9 * (1 - u)
      } else {
        bezier(f.from, f.c1, f.c2, f.to, smootherstep(u), f.sprite.position)
        if (u >= 1 && f.flower?.pendingOpen) {
          f.flower.pendingOpen = false
          f.flower.openTarget = 1
          f.flower.openStart = time
          burst(f.to)
        }
      }
      if (u >= 1) {
        scene.remove(f.sprite)
        f.sprite.material.dispose()
        flyingSparks.splice(k, 1)
      }
    }
    // Flores: apertura suave (1,4 s; 0,4 s con movimiento reducido). Viento leve.
    for (const f of flowers) {
      if (f.pendingOpen && !flyingSparks.some((x) => x.flower === f)) {
        f.pendingOpen = false
        f.openTarget = 1
        f.openStart = time
      }
      if (f.openTarget === 1 && f.open < 1 && f.openStart >= 0) {
        f.setTint(1)
        f.setOpen(Math.min(1, (time - f.openStart) / (reducedMotion ? 0.4 : 1.4)))
      }
      const w = reducedMotion ? 0 : windAt(time, f.group.position.x)
      f.group.rotation.z = 0.025 * w
      f.group.rotation.x = 0.015 * Math.sin(time * 1.1 + f.swaySeed)
    }
    for (const d of daisies) {
      const w = reducedMotion ? 0 : windAt(time, d.group.position.x)
      d.group.rotation.z = 0.04 * w
    }
    // Mariposas.
    for (const b of butterflies) {
      if (b.state === 'flying') {
        b.t += dt / 3.2
        const u = Math.min(1, b.t)
        const prev = tmp.copy(b.group.position)
        bezier(b.from, b.c1, b.c2, b.spot, smootherstep(u), b.group.position)
        b.group.position.y += 0.03 * Math.sin(u * Math.PI * 6) * (1 - u)
        if (b.group.position.distanceToSquared(prev) > 1e-8) b.group.lookAt(tmp2.copy(b.group.position).add(b.group.position.clone().sub(prev)))
        b.flap((Math.sin(time * 40 + b.seed) * 0.5 + 0.5) * 1.1 + 0.1)
        b.fade = Math.min(1, b.fade + dt * 3)
        b.group.scale.setScalar(BUTTERFLY_SCALE * Math.min(1, 0.3 + b.fade))
        if (u >= 1) {
          b.state = 'landed'
          b.group.rotation.set(0, landedYaw(b.seed), 0)
        }
      } else if (b.state === 'landed') {
        b.fade = Math.min(1, (b.fade ?? 1) + dt * 2)
        b.group.scale.setScalar(BUTTERFLY_SCALE * b.fade)
        // En reposo abre y cierra las alas despacio.
        const slow = reducedMotion ? 1.0 : 0.95 + 0.3 * Math.sin(time * 1.6 + b.seed)
        b.flap(slow)
      }
    }

    // Pasto con viento.
    if (tufts.mesh) {
      const m = new THREE.Matrix4()
      const q = new THREE.Quaternion()
      const e = new THREE.Euler()
      const sc = new THREE.Vector3()
      const pos = new THREE.Vector3()
      const limit = quality === 'liviana' ? Math.floor(tufts.length / 2) : tufts.length
      tufts.mesh.count = limit
      for (let i = 0; i < limit; i++) {
        const t = tufts[i]
        const w = reducedMotion ? 0 : windAt(time, t.x)
        e.set(0.06 * w, t.yaw, 0.12 * w)
        q.setFromEuler(e)
        sc.set(t.s, t.s, t.s)
        m.compose(pos.set(t.x, 0, t.z), q, sc)
        tufts.mesh.setMatrixAt(i, m)
      }
      tufts.mesh.instanceMatrix.needsUpdate = true
    }

    // Cámara.
    if (camTween) {
      camTween.t = Math.min(1, camTween.t + dt / 0.8)
      const k = smootherstep(camTween.t)
      camera.position.lerpVectors(camTween.fromPos, camTween.goal.pos, k)
      camLook.lerpVectors(camTween.fromLook, camTween.goal.look, k)
      camera.lookAt(camLook)
      if (camTween.t >= 1) camTween = null
    }
    renderer.render(scene, camera)
  }

  // ---------- revisión ----------
  // Fantasmas en avances del recorrido (por ejemplo [0.25, 0.5, 0.75, 1]).
  function setGhosts(block, list = []) {
    ghosts.forEach((g, i) => {
      const s = list[i]
      g.root.visible = s != null
      if (s != null) applyClipPose(g, block, s)
    })
  }
  // Trayectoria de las dos palmas a lo largo del recorrido.
  function setHandPath(block, on) {
    for (const [i, line] of pathLines.entries()) {
      line.visible = !!on
      if (!on) continue
      const K = i === 0 ? 'L' : 'R'
      const pts = []
      for (let k = 0; k <= 80; k++) {
        applyClipPose(probe, block, k / 80)
        probe.root.updateMatrixWorld(true)
        pts.push(probe.hands[K].userData.palm.getWorldPosition(new THREE.Vector3()))
      }
      line.geometry.dispose()
      line.geometry = new THREE.BufferGeometry().setFromPoints(pts)
    }
  }

  // Puntos de referencia en pantalla (para superponer el video): mitad de los hombros y tobillos.
  function projectLandmarks() {
    const toScreen = (v) => {
      const p = v.clone().project(camera)
      return { x: ((p.x + 1) / 2) * canvas.clientWidth, y: ((1 - p.y) / 2) * canvas.clientHeight }
    }
    return { shoulder: toScreen(new THREE.Vector3(0, 1.43, 0)), ankle: toScreen(new THREE.Vector3(0, 0.07, 0)), view }
  }

  let quality = 'alta'
  function setQuality(level) {
    quality = level === 'liviana' ? 'liviana' : 'alta'
    renderer.setPixelRatio(quality === 'alta' ? Math.min(window.devicePixelRatio || 1, 2) : 1)
    const size = quality === 'alta' ? 2048 : 1024
    sun.shadow.mapSize.set(size, size)
    sun.shadow.radius = quality === 'alta' ? 3 : 1.5
    if (sun.shadow.map) {
      sun.shadow.map.dispose()
      sun.shadow.map = null
    }
    frameCamera()
    return quality
  }

  const onResize = () => frameCamera()
  window.addEventListener('resize', onResize)
  frameCamera()

  return {
    update,
    setView(next) {
      view = next
      frameCamera(true)
    },
    setReducedMotion(value) {
      reducedMotion = !!value
    },
    setQuality,
    resize: () => frameCamera(),
    get quality() {
      return quality
    },
    setGarden,
    openFlower,
    releaseButterfly,
    restoreGarden,
    get gardenCounts() {
      return { flowers: flowers.length, opened: flowers.filter((f) => f.openTarget === 1).length, butterflies: butterflies.length, landed: butterflies.filter((b) => b.state === 'landed').length, flying: butterflies.filter((b) => b.state === 'flying').length }
    },
    resetSecondary() {
      armSecondary.reset(lastPose.s)
    },
    characterReady,
    setCharacter: (kind) => characterReady.then(() => showCharacter(kind)),
    // Libera la escena al salir del ejercicio: geometrías, materiales, texturas y el contexto WebGL.
    dispose() {
      disposed = true
      window.removeEventListener('resize', onResize)
      disposeThree(scene, renderer)
    },
    get character() {
      return characterKind
    },
    setGhosts,
    setHandPath,
    projectLandmarks,
    debugHands() {
      const out = {}
      for (const K of ['L', 'R']) out[K] = palmPoint(K, new THREE.Vector3()).toArray().map((v) => +v.toFixed(3))
      return { pose: lastPose, palms: out, strokes: strokes.map((s) => s.count), sparks: sparks.map((s) => +s.sprite.material.opacity.toFixed(2)) }
    },
  }
}
