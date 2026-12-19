// Escena 3D del puente de colores: el mismo personaje del muelle, del jardín y del valle, de
// frente, junto a un río del bosque. En la franja de abajo (delante de los pies, lejos del arco
// de las manos) un zorro quiere cruzar el río hasta su refugio: con cada vuelta completa se pinta
// un tramo del puente y el zorro avanza. Dos estelas de luz siguen a las manos y dibujan el arco.
// El puente es independiente del archivo de movimiento: solo escucha «ciclo completo» y el
// avance de la fase.
import * as THREE from 'three'
import { smootherstep } from './clips.js'
import { createSkeleton, applyClipPose, setRest } from './poses.js'
import { livingLayer, createArmSecondary } from '../shared/motion.js'
import { loadCharacter, attachCharacter } from './character.js'
import { fabricBump, contactShadowTexture, windAt, seeded, lawnTexture, glowTexture } from '../shared/environment.js'
import { disposeObject, disposeThree } from '../shared/disposeThree.js'
import { createDiorama, riverDistance, RIVER_HALF_WIDTH, EXTENT } from './bridge.js'

const DEG = Math.PI / 180
// Diorama del río: delante del personaje, en el piso. Se achica lo necesario para que el zorro
// y el refugio entren siempre a lo ancho (teléfono vertical incluido).
export const DIORAMA_Z = 2.0
const DIORAMA_SCALES = [1, 0.85, 0.7, 0.58, 0.47, 0.38, 0.3]
function dioramaScaleFor(depth, aspect, fov) {
  const halfVisible = depth * Math.tan((fov / 2) * DEG) * aspect
  return Math.min(1, Math.max(0.3, (0.93 * halfVisible) / (EXTENT.half * 1.04)))
}
// ¿Cae en el agua (o la orilla) con alguna de las escalas posibles del diorama?
function nearRiver(x, z, margin = 0.12) {
  return DIORAMA_SCALES.some((k) => {
    const lx = (x + EXTENT.center * k) / k
    const lz = (z - DIORAMA_Z) / k
    return riverDistance(lx, lz) < RIVER_HALF_WIDTH + 0.14 + margin / k
  })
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
// las manos quedan donde tienen que estar). Con los brazos arriba, la cabeza se aquieta.
function applyLiving(sk, living, s) {
  const still = 1 - 0.6 * s
  sk.torso.scale.set(1.12 * (1 + 0.006 * living.breath), 1 + 0.004 * living.breath, 0.72 * (1 + 0.014 * living.breath))
  sk.chest.rotation.x = -0.5 * DEG * living.breath
  sk.spine.rotation.z = 0.3 * DEG * living.sway
  sk.head.rotation.set((0.5 * living.breath + 0.35 * living.nod) * DEG * still, 0, -0.25 * DEG * living.sway * still)
}

// ---------- cielo: amanecer o atardecer (lo elige el paciente) ----------
export const SKIES = {
  amanecer: {
    stops: [[0, '#86afd8'], [0.45, '#c3d3e4'], [0.72, '#f4d6b4'], [0.9, '#ffd39a'], [1, '#ffe2b0']],
    fog: 0xf1dcc0, hemi: [0xdbe6f5, 0x7a8a56, 1.05], sun: [0xffd9a0, 2.3, [2.8, 3.0, 5.0]], rim: 0xffc977,
    disc: [9, 6, -70], discColor: ['rgba(255,248,220,1)', 'rgba(255,200,120,0.55)'], cloud: 0xffe6d0,
  },
  atardecer: {
    stops: [[0, '#4d5a96'], [0.4, '#9a7fb0'], [0.66, '#ef9f8a'], [0.86, '#ffb36b'], [1, '#ffcf86']],
    fog: 0xf0c2a0, hemi: [0xe9cfe0, 0x6e7a4c, 0.95], sun: [0xffb070, 2.1, [-2.8, 2.6, 5.0]], rim: 0xff9f6a,
    disc: [-11, 4.5, -70], discColor: ['rgba(255,236,200,1)', 'rgba(255,150,90,0.6)'], cloud: 0xffc9b8,
  },
}
function skyTextureFor(name) {
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, 256)
  for (const [k, c] of SKIES[name].stops) g.addColorStop(k, c)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 4, 256)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// Cordón de montañas alrededor del paisaje (un anillo: se ve bien desde las tres cámaras).
function ridgeRing(radius, height, color, seed, { base = -0.5, opacity = 1 } = {}) {
  const rand = seeded(seed)
  const phases = Array.from({ length: 5 }, () => rand() * Math.PI * 2)
  const segs = 220
  const pos = []
  const idx = []
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2
    const h =
      height *
      (0.62 +
        0.22 * Math.sin(a * 3 + phases[0]) +
        0.12 * Math.sin(a * 7 + phases[1]) +
        0.06 * Math.sin(a * 13 + phases[2]) +
        0.03 * Math.sin(a * 29 + phases[3]))
    const x = Math.sin(a) * radius
    const z = -Math.cos(a) * radius
    pos.push(x, base, z, x, Math.max(0.4, h), z)
    if (i < segs) {
      const k = i * 2
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setIndex(idx)
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: opacity < 1, opacity })
  return new THREE.Mesh(geo, mat)
}

export function createStage(canvas, { characterUrl } = {}) {
  let disposed = false
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  const skyTex = { amanecer: skyTextureFor('amanecer'), atardecer: skyTextureFor('atardecer') }
  scene.background = skyTex.amanecer
  scene.fog = new THREE.Fog(0xf1dcc0, 24, 120)
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 160)

  // Luz dorada: sol bajo, por delante y a un costado del personaje (le ilumina la cara), cielo de
  // relleno y un contraluz cálido que recorta la silueta. El cielo elegido cambia los tonos.
  const hemi = new THREE.HemisphereLight(0xdbe6f5, 0x7a8a56, 1.05)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(0xffd9a0, 2.3)
  sun.position.set(2.8, 3.0, 5.0)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.radius = 3
  sun.shadow.camera.left = -3.5
  sun.shadow.camera.right = 3.5
  sun.shadow.camera.top = 3.5
  sun.shadow.camera.bottom = -2
  sun.shadow.camera.far = 20
  sun.shadow.bias = -0.0008
  scene.add(sun)
  const rim = new THREE.DirectionalLight(0xffc977, 0.9)
  rim.position.set(-2, 2.5, -5)
  scene.add(rim)

  // Pradera.
  const lawn = new THREE.Mesh(new THREE.CircleGeometry(80, 64), new THREE.MeshStandardMaterial({ color: 0xffffff, map: lawnTexture([40, 40]), roughness: 1 }))
  lawn.rotation.x = -Math.PI / 2
  lawn.receiveShadow = true
  scene.add(lawn)

  // Sol bajo detrás de las montañas.
  const discTex = { amanecer: glowTexture(...SKIES.amanecer.discColor), atardecer: glowTexture(...SKIES.atardecer.discColor) }
  const sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: discTex.amanecer, transparent: true, depthWrite: false, fog: false }))
  sunDisc.position.set(9, 6, -70)
  sunDisc.scale.setScalar(22)
  scene.add(sunDisc)

  // Montañas en capas: de la más lejana (lavanda) a la más cercana (verde).
  for (const [r, h, color, seed] of [
    [72, 30, 0xb9b6d2, 3],
    [55, 21, 0xa3b2c9, 5],
    [40, 13, 0x93b08f, 7],
    [27, 6.5, 0x76a266, 9],
  ]) {
    scene.add(ridgeRing(r, h, color, seed))
  }

  // Pinos en grupos, lejos del recorrido de las manos.
  {
    const rand = seeded(21)
    const leaf = new THREE.MeshStandardMaterial({ color: 0x3f6f4a, roughness: 1 })
    const leafDark = new THREE.MeshStandardMaterial({ color: 0x31593d, roughness: 1 })
    const trunk = new THREE.MeshStandardMaterial({ color: 0x5a3e2a, roughness: 1 })
    const spots = []
    // Bosque detrás del personaje, del que baja el río (el arroyo pasa entre los árboles).
    for (const [cx, cz, n] of [[-6.5, -9, 8], [7, -11, 8], [-11, -16, 8], [12, -18, 6], [-4, -19, 6], [4.5, -21, 5], [-15, -9, 6], [15, -8, 6], [3.6, -4.5, 5], [-3.8, -5.5, 4], [6, -3, 4]]) {
      for (let i = 0; i < n; i++) {
        const x = cx + (rand() - 0.5) * 4
        const z = cz + (rand() - 0.5) * 3
        if (!nearRiver(x, z, 0.6)) spots.push([x, z])
      }
    }
    for (const [x, z] of spots) {
      const h = 1.6 + rand() * 1.6
      const tree = new THREE.Group()
      tree.position.set(x, 0, z)
      tree.add(mesh(new THREE.CylinderGeometry(0.06, 0.09, h * 0.3, 6), trunk, { y: h * 0.15 }))
      const m = rand() < 0.5 ? leaf : leafDark
      for (let k = 0; k < 3; k++) {
        const c = mesh(new THREE.ConeGeometry(h * (0.32 - k * 0.07), h * 0.45, 8), m, { y: h * (0.38 + k * 0.2) })
        tree.add(c)
      }
      scene.add(tree)
    }
  }

  // Nubes suaves (derivan despacio; quietas con movimiento reducido).
  const clouds = []
  const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffe6d0, emissiveIntensity: 0.35 })
  {
    const rand = seeded(33)
    const mat = cloudMat
    for (const [x, y, z, s] of [[-14, 12, -45, 0.9], [9, 15, -50, 1.1], [21, 11, -44, 0.8], [-26, 16, -58, 1.2], [1, 19, -62, 1], [30, 17, -64, 1.2]]) {
      const c = new THREE.Group()
      for (let k = 0; k < 6; k++) {
        const r = 0.9 + rand() * 0.9
        const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), mat)
        puff.position.set((k - 2.5) * 1.1 + (rand() - 0.5) * 0.6, (rand() - 0.3) * 0.5, (rand() - 0.5) * 0.8)
        puff.scale.y = 0.55
        c.add(puff)
      }
      c.position.set(x, y, z)
      c.scale.setScalar(s)
      scene.add(c)
      clouds.push({ group: c, x0: x, speed: 0.08 + rand() * 0.07 })
    }
  }

  // Pasto y florcitas de la pradera (se mecen con el viento; quietos con movimiento reducido).
  const rand = seeded(7)
  const tufts = []
  {
    const tuftGeo = new THREE.ConeGeometry(0.012, 0.12, 4)
    tuftGeo.translate(0, 0.06, 0)
    const tuftMat = new THREE.MeshStandardMaterial({ color: 0x5d8c45, roughness: 1 })
    const count = 560
    const grass = new THREE.InstancedMesh(tuftGeo, tuftMat, count)
    for (let i = 0; i < count; i++) {
      let x
      let z
      do {
        x = (rand() - 0.5) * 10
        z = -4 + rand() * 7
      } while (Math.hypot(x, z) < 0.35 || nearRiver(x, z))
      tufts.push({ x, z, yaw: rand() * Math.PI, s: 0.7 + rand() * 0.8 })
    }
    grass.receiveShadow = true
    scene.add(grass)
    tufts.mesh = grass
  }
  {
    const r2 = seeded(19)
    const dot = new THREE.SphereGeometry(0.022, 6, 5)
    for (const color of [0xfff1b8, 0xf6c443, 0xffffff]) {
      const n = 70
      const flowers = new THREE.InstancedMesh(dot, new THREE.MeshStandardMaterial({ color, roughness: 0.8 }), n)
      const m = new THREE.Matrix4()
      for (let i = 0; i < n; i++) {
        let x
        let z
        do {
          x = (r2() - 0.5) * 12
          z = -6 + r2() * 8
        } while (Math.hypot(x, z) < 0.6 || nearRiver(x, z, 0.2))
        m.makeTranslation(x, 0.1 + r2() * 0.04, z)
        flowers.setMatrixAt(i, m)
      }
      scene.add(flowers)
    }
  }

  // Sombra de contacto bajo los pies.
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), new THREE.MeshBasicMaterial({ map: contactShadowTexture(), transparent: true, depthWrite: false, opacity: 0.55 }))
  contact.rotation.x = -Math.PI / 2
  contact.position.set(0, 0.004, 0.02)
  scene.add(contact)

  // Río, puente, zorro y refugio.
  const diorama = createDiorama()
  scene.add(diorama.group)
  let sky = 'amanecer'
  function setSky(name) {
    sky = SKIES[name] ? name : 'amanecer'
    const k = SKIES[sky]
    scene.background = skyTex[sky]
    scene.fog.color.setHex(k.fog)
    hemi.color.setHex(k.hemi[0])
    hemi.groundColor.setHex(k.hemi[1])
    hemi.intensity = k.hemi[2]
    sun.color.setHex(k.sun[0])
    sun.intensity = k.sun[1]
    sun.position.set(...k.sun[2])
    rim.color.setHex(k.rim)
    sunDisc.material.map = discTex[sky]
    sunDisc.material.needsUpdate = true
    sunDisc.position.set(...k.disc)
    cloudMat.emissive.setHex(k.cloud)
    return sky
  }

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
      modeled = attachCharacter(gltf)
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

  // ---------- estelas de luz ligadas a las manos ----------
  // Dos estelas que siguen a cada palma con su propio rastro y dibujan el arco del recorrido:
  // siempre detrás de la mano (nunca se adelantan) y se afinan hacia la cola.
  const RIBBON_SAMPLES = 64
  const RIBBON_STEP = 0.03
  const ribbons = [['L', 0xffb020], ['R', 0x2fb0e6]].map(([K, color]) => {
    const pos = new Float32Array(RIBBON_SAMPLES * 2 * 3)
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const idx = []
    for (let i = 0; i < RIBBON_SAMPLES - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    geo.setIndex(idx)
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
    const strip = new THREE.Mesh(geo, mat)
    strip.frustumCulled = false
    strip.renderOrder = 6
    scene.add(strip)
    return { K, geo, pos, mat, trail: [], opacity: 0 }
  })

  // ---------- puente ----------
  let dioramaScale = 1
  function placeDiorama() {
    diorama.group.position.set(-EXTENT.center * dioramaScale, 0, DIORAMA_Z)
    diorama.group.scale.setScalar(dioramaScale)
  }
  // segments: tramos de la rutina (S × R). sky: 'amanecer' o 'atardecer'.
  function setBridge({ segments = 1, sky: name = sky } = {}) {
    setSky(name)
    diorama.setup(segments)
  }
  function paintSegment(index, opts) {
    diorama.paint(index, opts)
  }
  function restoreBridge({ painted = 0 } = {}) {
    diorama.restore(painted)
  }

  // ---------- cámara ----------
  // Frontal fija (la de la guía), encuadrada con la máxima separación de las manos (brazos en
  // la horizontal) más el margen de los dedos, también en un teléfono vertical. Oblicua y
  // lateral, para que la terapista compruebe que los brazos van por los costados.
  let view = 'frontal'
  let reducedMotion = false
  const camLook = new THREE.Vector3()
  let camTween = null
  function desiredCamera(aspect, which = view) {
    const t = Math.tan((camera.fov / 2) * DEG)
    const narrow = aspect < 0.8
    // Cuerpo completo; arriba, lugar sobre las manos (los dedos llegan a ~2,2 m) para los
    // carteles; abajo, la franja del río con el puente, el zorro y el refugio, y debajo una
    // banda libre para los botones (nunca tapan al zorro ni al puente).
    const Y_MIN = narrow ? -1.35 : -1.25
    const Y_MAX = narrow ? 3.45 : 2.95
    const halfHeight = (Y_MAX - Y_MIN) / 2
    const centerY = (Y_MAX + Y_MIN) / 2
    // Brazos en la horizontal: las puntas de los dedos quedan a ±0,92 m; +0,2 m de margen.
    const halfWidth = narrow ? 1.12 : 1.9
    const distance = Math.max(halfHeight / t, halfWidth / (t * aspect))
    const look = new THREE.Vector3(0, centerY, 0)
    if (which === 'oblicua') {
      const angle = 50 * DEG // desde adelante y a la izquierda del personaje
      return { pos: new THREE.Vector3(-Math.sin(angle) * distance, centerY + 0.35, Math.cos(angle) * distance), look }
    }
    if (which === 'lateral') return { pos: new THREE.Vector3(-distance, centerY + 0.1, 0.15), look: look.clone().setZ(0.15) }
    return { pos: new THREE.Vector3(0, centerY + 0.15, distance), look }
  }
  function frameCamera(animate = false) {
    const width = canvas.clientWidth || 1
    const height = canvas.clientHeight || 1
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    // El diorama del río se achica para que entre a lo ancho (siempre medido con la cámara frontal).
    const front = desiredCamera(camera.aspect, 'frontal')
    dioramaScale = dioramaScaleFor(front.pos.z - DIORAMA_Z, camera.aspect, camera.fov)
    placeDiorama()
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
  const toCam = new THREE.Vector3()
  const side = new THREE.Vector3()
  let lastPose = { block: 'L', phase: 'prep', s: 0 }

  // Punto de la palma un poco hacia la cámara, para que las cintas no queden tapadas.
  function palmPoint(K, out) {
    const node = characterKind === 'modelado' && modeled ? modeled.hands[K] : avatar.hands[K].userData.palm
    node.getWorldPosition(out)
    toCam.copy(camera.position).sub(out).normalize()
    return out.addScaledVector(toCam, 0.03)
  }

  // block, phase, s: pose de la guía (s = avance del recorrido 0..1).
  // effects: mostrar las estelas. fill: cuánto brilla el tramo que viene (0..1), según la fase
  // de la vuelta (no según la altura: con amplitud baja brilla igual).
  // frozen: revisión cuadro a cuadro (la capa viva y la secundaria se detienen).
  function update(dt, { block = 'L', phase = 'prep', s = 0, phaseProgress = 0, effects = false, fill = 0, frozen = false } = {}) {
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
    const secondary = frozen ? { wristDeg: 0, fingerCurlDeg: 10 } : armSecondary.step(dt, s)
    lastPose = { block, phase, s }

    applyLiving(avatar, living, s)
    for (const eye of avatar.eyes) eye.scale.y = 1 - 0.9 * blink
    applyClipPose(avatar, block, s, secondary)
    if (modeled && characterKind === 'modelado') {
      modeled.pose(block, phase, s, { breath: living.breath, blink, wristDeg: secondary.wristDeg, phaseProgress })
    }
    avatar.root.updateMatrixWorld(true)
    if (modeled) modeled.model.updateMatrixWorld(true)

    // Estelas: rastro de cada palma (sin efectos decorativos con movimiento reducido).
    const ribbonOn = effects && !reducedMotion && phase !== 'prep'
    for (const rb of ribbons) {
      palmPoint(rb.K, tmp)
      const head = tmp.clone()
      // La punta sigue a la mano; un punto nuevo queda fijo cada RIBBON_STEP de recorrido.
      if (rb.trail.length < 2) rb.trail.unshift(head)
      else if (rb.trail[1].distanceTo(head) > RIBBON_STEP) rb.trail.unshift(head)
      else rb.trail[0] = head
      if (rb.trail.length > RIBBON_SAMPLES) rb.trail.length = RIBBON_SAMPLES
      // Sin guía, la cola se recoge hacia la mano. En la permanencia el arco queda dibujado.
      if (!ribbonOn) {
        for (let i = 1; i < rb.trail.length; i++) rb.trail[i].lerp(rb.trail[i - 1], Math.min(1, dt * 6))
      }
      const n = rb.trail.length
      for (let i = 0; i < RIBBON_SAMPLES; i++) {
        const p = rb.trail[Math.min(i, n - 1)]
        const q = rb.trail[Math.min(i + 1, n - 1)]
        side.copy(p).sub(q)
        if (side.lengthSq() < 1e-10) side.set(0, 1, 0)
        toCam.copy(camera.position).sub(p).normalize()
        side.cross(toCam).normalize()
        const w = 0.028 * (1 - i / RIBBON_SAMPLES) ** 0.7
        rb.pos.set([p.x + side.x * w, p.y + side.y * w, p.z + side.z * w, p.x - side.x * w, p.y - side.y * w, p.z - side.z * w], i * 6)
      }
      rb.geo.attributes.position.needsUpdate = true
      const target = ribbonOn ? 0.85 : 0
      rb.opacity += (target - rb.opacity) * Math.min(1, dt * 5)
      rb.mat.opacity = rb.opacity
      rb.mat.visible = rb.opacity > 0.01
    }

    // Río, puente (brillo del tramo que viene), zorro y refugio.
    diorama.update(dt, { time, fill, reduced: reducedMotion })
    // Nubes.
    for (const c of clouds) c.group.position.x = reducedMotion ? c.x0 : c.x0 + Math.sin(time * c.speed * 0.25 + c.x0) * 3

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
  function setHandPath(block, on, amplitude = 1) {
    for (const [i, line] of pathLines.entries()) {
      line.visible = !!on
      if (!on) continue
      const K = i === 0 ? 'L' : 'R'
      const pts = []
      for (let k = 0; k <= 80; k++) {
        applyClipPose(probe, block, (k / 80) * amplitude)
        probe.root.updateMatrixWorld(true)
        pts.push(probe.hands[K].userData.palm.getWorldPosition(new THREE.Vector3()))
      }
      line.geometry.dispose()
      line.geometry = new THREE.BufferGeometry().setFromPoints(pts)
    }
  }

  // Puntos de referencia en pantalla (para superponer el video en la vista frontal): contorno
  // de los hombros izquierdo y derecho del personaje.
  function projectLandmarks() {
    const toScreen = (v) => {
      const p = v.clone().project(camera)
      return { x: ((p.x + 1) / 2) * canvas.clientWidth, y: ((1 - p.y) / 2) * canvas.clientHeight }
    }
    return { shoulderL: toScreen(new THREE.Vector3(0.25, 1.43, 0)), shoulderR: toScreen(new THREE.Vector3(-0.25, 1.43, 0)), view }
  }

  // ¿Entra todo el arco de las manos (con margen) en la pantalla? Para las pruebas.
  function arcFits(amplitude = 1) {
    let worst = Infinity
    for (let k = 0; k <= 40; k++) {
      applyClipPose(probe, 'L', (k / 40) * amplitude)
      probe.root.updateMatrixWorld(true)
      for (const K of ['L', 'R']) {
        // Punta de los dedos (la mano mide ~0,17 m) en la dirección del brazo, más un margen.
        const hand = probe.hands[K].getWorldPosition(new THREE.Vector3())
        const shoulder = new THREE.Vector3(K === 'L' ? 0.205 : -0.205, 1.43, 0)
        const p = hand.clone().addScaledVector(hand.clone().sub(shoulder).normalize(), 0.2).project(camera)
        worst = Math.min(worst, 1 - Math.abs(p.x), 1 - Math.abs(p.y))
      }
    }
    return +worst.toFixed(3)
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
    // Libera la escena al salir del ejercicio: geometrías, materiales, texturas y el contexto WebGL.
    dispose() {
      disposed = true
      window.removeEventListener('resize', onResize)
      disposeThree(scene, renderer)
    },
    setView(next) {
      view = ['frontal', 'oblicua', 'lateral'].includes(next) ? next : 'frontal'
      frameCamera(true)
    },
    get view() {
      return view
    },
    setReducedMotion(value) {
      reducedMotion = !!value
    },
    setQuality,
    resize: () => frameCamera(),
    get quality() {
      return quality
    },
    setBridge,
    setSky,
    paintSegment,
    restoreBridge,
    get bridgeCounts() {
      return { ...diorama.counts, sky, scale: +dioramaScale.toFixed(3) }
    },
    resetSecondary() {
      armSecondary.reset(lastPose.s)
    },
    characterReady,
    setCharacter: (kind) => characterReady.then(() => showCharacter(kind)),
    get character() {
      return characterKind
    },
    setGhosts,
    setHandPath,
    projectLandmarks,
    arcFits,
    debugHands() {
      const out = {}
      for (const K of ['L', 'R']) out[K] = palmPoint(K, new THREE.Vector3()).toArray().map((v) => +v.toFixed(3))
      return { pose: lastPose, palms: out, ribbons: ribbons.map((r) => +r.mat.opacity.toFixed(2)) }
    },
  }
}
