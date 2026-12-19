// Escena 3D del valle de los globos: el mismo personaje del muelle y del jardín, ahora de
// frente, en un valle al amanecer. Con cada subida se llena un globo en la pradera, a un
// costado; al terminar el regreso despega y se suma al cielo. Las cintas siguen a las manos.
// Los globos son independientes del archivo de movimiento: el valle solo escucha «ciclo
// completo» y el avance de la fase.
import * as THREE from 'three'
import { smootherstep } from './clips.js'
import { createSkeleton, applyClipPose, setRest } from './poses.js'
import { livingLayer, createArmSecondary } from '../shared/motion.js'
import { loadCharacter, attachCharacter } from './character.js'
import { disposeObject, disposeThree } from '../shared/disposeThree.js'
import { fabricBump, contactShadowTexture, windAt, seeded, lawnTexture, glowTexture } from '../shared/environment.js'

const DEG = Math.PI / 180
// Plataforma de despegue: a la derecha de la pantalla (izquierda del personaje) y un poco
// atrás, lejos del arco de las manos y del rostro. En pantallas angostas, más atrás.
const LAUNCH = new THREE.Vector3(1.3, 0, -1.3)
const LAUNCH_NARROW = new THREE.Vector3(0.95, 0, -2.4)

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

// ---------- valle al amanecer ----------
function dawnSkyTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, 256)
  g.addColorStop(0, '#86afd8')
  g.addColorStop(0.45, '#c3d3e4')
  g.addColorStop(0.72, '#f4d6b4')
  g.addColorStop(0.9, '#ffd39a')
  g.addColorStop(1, '#ffe2b0')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 4, 256)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// Cordón de montañas alrededor del valle (un anillo: se ve bien desde las tres cámaras).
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

// Gajos del globo: rayas verticales o rombos. colors = [fondo, dibujo, detalle].
function balloonTexture(pattern, colors) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  const [c0, c1, c2] = colors
  ctx.fillStyle = c0
  ctx.fillRect(0, 0, 512, 256)
  if (pattern === 'rombos') {
    // Una fila de rombos alrededor del ecuador, con un borde fino, y una corona arriba.
    const n = 8
    const w = 512 / n
    for (let i = 0; i < n; i++) {
      const x = i * w + w / 2
      ctx.beginPath()
      ctx.moveTo(x, 150)
      ctx.lineTo(x + w / 2, 205)
      ctx.lineTo(x, 252)
      ctx.lineTo(x - w / 2, 205)
      ctx.closePath()
      ctx.fillStyle = c1
      ctx.fill()
      ctx.lineWidth = 5
      ctx.strokeStyle = c2
      ctx.stroke()
    }
    ctx.fillStyle = c2
    ctx.fillRect(0, 138, 512, 8)
    ctx.fillStyle = c1
    ctx.fillRect(0, 0, 512, 34)
  } else {
    // 12 gajos alternados con una franja fina de detalle.
    const n = 12
    const w = 512 / n
    for (let i = 0; i < n; i += 2) {
      ctx.fillStyle = c1
      ctx.fillRect(i * w, 0, w, 256)
    }
    ctx.fillStyle = c2
    for (let i = 0; i < n; i++) ctx.fillRect(i * w - 2, 0, 4, 256)
  }
  // Sombreado suave hacia la boca del globo.
  const g = ctx.createLinearGradient(0, 0, 0, 256)
  g.addColorStop(0, 'rgba(0,0,0,0.18)')
  g.addColorStop(0.3, 'rgba(0,0,0,0)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 512, 256)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

const PALETTES = [
  ['#f6e7c8', '#e8604c', '#f2b33d'],
  ['#f6e7c8', '#2f9c95', '#f2b33d'],
  ['#f6e7c8', '#7d6bb3', '#e8604c'],
  ['#f2b33d', '#e8604c', '#f6e7c8'],
  ['#f6e7c8', '#4f8fc9', '#e8604c'],
  ['#e8604c', '#f6e7c8', '#2f9c95'],
]
const ENVELOPE_PROFILE = (() => {
  // Perfil clásico: boca angosta, cono que se abre y cúpula. Alto 1 m, radio 0,43 m.
  const pts = []
  for (let i = 0; i <= 28; i++) {
    const y = i / 28
    let r
    if (y <= 0.45) r = 0.075 + 0.355 * Math.sin((y / 0.45) * (Math.PI / 2)) ** 1.15
    else r = 0.43 * Math.sqrt(Math.max(0, 1 - ((y - 0.45) / 0.55) ** 2))
    pts.push(new THREE.Vector2(Math.max(r, i === 28 ? 0 : 0.001), y))
  }
  return pts
})()
const GREY = new THREE.Color(0x9b958c)
const WHITE = new THREE.Color(0xffffff)

function buildBalloon(pattern, index) {
  const group = new THREE.Group()
  const palette = PALETTES[index % PALETTES.length]
  const envMat = new THREE.MeshStandardMaterial({ map: balloonTexture(pattern, palette), roughness: 0.75, side: THREE.DoubleSide })
  const envelope = new THREE.Mesh(new THREE.LatheGeometry(ENVELOPE_PROFILE, 32), envMat)
  envelope.castShadow = true
  const env = new THREE.Group() // pivote en la boca del globo
  env.add(envelope)
  group.add(env)
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.9 })
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.07, 0.15, 10), wood)
  basket.position.y = 0.075
  basket.castShadow = true
  group.add(basket)
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.012, 6, 16), new THREE.MeshStandardMaterial({ color: 0x5b3a22, roughness: 0.9 }))
  rim.rotation.x = Math.PI / 2
  rim.position.y = 0.15
  group.add(rim)
  const ropeGeo = new THREE.BufferGeometry()
  ropeGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(4 * 2 * 3), 3))
  const ropes = new THREE.LineSegments(ropeGeo, new THREE.LineBasicMaterial({ color: 0x4a3426 }))
  ropes.frustumCulled = false
  group.add(ropes)
  const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => new THREE.Vector3(a * 0.06, 0.15, b * 0.06))
  const mouth = new THREE.Vector3()
  const tmp = new THREE.Vector3()
  let fill = -1
  // fill 0: plegado sobre el pasto junto a la canasta. 1: lleno, de pie y listo.
  function setFill(f) {
    if (Math.abs(f - fill) < 1e-4) return
    fill = f
    const inflate = smootherstep(f / 0.65)
    const up = smootherstep((f - 0.4) / 0.6)
    env.position.set(0.02 * (1 - up), 0.1 + 0.3 * up, 0)
    env.rotation.z = -(Math.PI / 2) * 0.94 * (1 - up)
    // Plegado: chato contra el piso (el X local queda vertical al estar acostado).
    env.scale.set(0.16 + 0.84 * inflate, 0.72 + 0.28 * inflate, 0.5 + 0.5 * inflate)
    envMat.color.lerpColors(GREY, WHITE, inflate ** 0.8)
    env.updateMatrix()
    const pos = ropeGeo.attributes.position
    corners.forEach((c, i) => {
      mouth.set(c.x * 1.1, 0.03, c.z * 1.1).applyMatrix4(env.matrix)
      pos.setXYZ(i * 2, c.x, c.y, c.z)
      pos.setXYZ(i * 2 + 1, mouth.x, mouth.y, mouth.z)
    })
    pos.needsUpdate = true
    ropes.visible = up > 0.2
    tmp.set(0, 0, 0)
  }
  setFill(0)
  return { group, env, setFill, get fill() { return fill } }
}

function bezier(p0, p1, p2, p3, t, out) {
  const u = 1 - t
  return out
    .set(0, 0, 0)
    .addScaledVector(p0, u * u * u)
    .addScaledVector(p1, 3 * u * u * t)
    .addScaledVector(p2, 3 * u * t * t)
    .addScaledVector(p3, t * t * t)
}

// Lugares en el cielo para los globos que despegan, en coordenadas de la pantalla frontal
// (u horizontal, v vertical, de -1 a 1) y a una distancia d: a los costados y por encima de
// las manos, nunca delante del rostro ni debajo de los carteles. Del 15 en adelante se
// agrupan a lo lejos (el contador numérico sigue siendo exacto).
const SKY_SLOTS = [
  [-0.6, 0.3, 18], [0.62, 0.42, 20], [-0.8, 0.24, 24], [0.8, 0.32, 26], [-0.36, 0.58, 30],
  [0.36, 0.64, 28], [-0.9, 0.46, 34], [0.92, 0.56, 36], [-0.12, 0.78, 40], [0.56, 0.3, 42],
  [-0.56, 0.22, 44], [0.18, 0.84, 48], [-0.68, 0.6, 50], [0.76, 0.8, 52],
]
const SKY_SCALE = 1.6
const ENVELOPE_CENTER = 0.95 // altura del centro del globo sobre la canasta (a escala 1)
export const SKY_SLOT_COUNT = SKY_SLOTS.length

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
  scene.background = dawnSkyTexture()
  scene.fog = new THREE.Fog(0xf1dcc0, 24, 120)
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 160)

  // Luz dorada de amanecer: sol bajo, por delante y a la derecha del personaje (le ilumina
  // la cara), cielo de relleno y un contraluz cálido que recorta la silueta.
  scene.add(new THREE.HemisphereLight(0xdbe6f5, 0x7a8a56, 1.05))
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
  const sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,248,220,1)', 'rgba(255,200,120,0.55)'), transparent: true, depthWrite: false, fog: false }))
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

  // Camino que serpentea hacia las montañas (detrás del personaje).
  {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.6, 0, -1.6), new THREE.Vector3(0.8, 0, -4.5), new THREE.Vector3(-1.5, 0, -8.5),
      new THREE.Vector3(1.2, 0, -13), new THREE.Vector3(-0.8, 0, -18), new THREE.Vector3(0.6, 0, -23),
    ])
    const pts = curve.getPoints(120)
    const pos = []
    const idx = []
    pts.forEach((p, i) => {
      const t = curve.getTangent(i / 120)
      const n = new THREE.Vector3(-t.z, 0, t.x).normalize()
      const w = 0.55 * (1 - (i / 120) * 0.6)
      pos.push(p.x + n.x * w, 0.008, p.z + n.z * w, p.x - n.x * w, 0.008, p.z - n.z * w)
      if (i < 120) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    })
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    const path = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xe6c68a, roughness: 1 }))
    path.receiveShadow = true
    scene.add(path)
  }

  // Pinos en grupos, lejos del recorrido de las manos.
  {
    const rand = seeded(21)
    const leaf = new THREE.MeshStandardMaterial({ color: 0x3f6f4a, roughness: 1 })
    const leafDark = new THREE.MeshStandardMaterial({ color: 0x31593d, roughness: 1 })
    const trunk = new THREE.MeshStandardMaterial({ color: 0x5a3e2a, roughness: 1 })
    const spots = []
    for (const [cx, cz, n] of [[-6.5, -9, 6], [7, -11, 7], [-11, -16, 8], [12, -18, 6], [-4, -19, 5], [4.5, -21, 5], [-15, -9, 5], [15, -8, 5]]) {
      for (let i = 0; i < n; i++) spots.push([cx + (rand() - 0.5) * 4, cz + (rand() - 0.5) * 3])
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
  {
    const rand = seeded(33)
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffe6d0, emissiveIntensity: 0.35 })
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
      } while (Math.hypot(x, z) < 0.35 || Math.hypot(x - LAUNCH.x, z - LAUNCH.z) < 0.35)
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
        } while (Math.hypot(x, z) < 0.6)
        m.makeTranslation(x, 0.1 + r2() * 0.04, z)
        flowers.setMatrixAt(i, m)
      }
      scene.add(flowers)
    }
  }

  // Sombra de contacto bajo los pies y la plataforma de despegue.
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), new THREE.MeshBasicMaterial({ map: contactShadowTexture(), transparent: true, depthWrite: false, opacity: 0.55 }))
  contact.rotation.x = -Math.PI / 2
  contact.position.set(0, 0.004, 0.02)
  scene.add(contact)
  const pad = new THREE.Mesh(new THREE.CircleGeometry(0.42, 32), new THREE.MeshStandardMaterial({ color: 0xd9bf8a, roughness: 1 }))
  pad.rotation.x = -Math.PI / 2
  pad.receiveShadow = true
  scene.add(pad)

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

  // ---------- cintas ligadas a las manos ----------
  // Dos cintas cortas que siguen a cada palma con su propio rastro: siempre detrás de la
  // mano (nunca se adelantan) y se afinan hacia la cola.
  const RIBBON_SAMPLES = 16
  const ribbons = [['L', 0xf2b33d], ['R', 0xe8604c]].map(([K, color]) => {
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

  // ---------- globos ----------
  let pattern = 'rayas'
  let total = 0
  const balloons = [] // los que ya despegaron o están en la pradera
  let padBalloon = null
  let padIndex = 0
  let padFill = 0
  let launchSpot = LAUNCH.clone()
  let balloonScale = 1
  function clearValley() {
    for (const b of balloons) scene.remove(b.group)
    if (padBalloon) scene.remove(padBalloon.group)
    balloons.length = 0
    padBalloon = null
  }
  function placePad() {
    pad.position.set(launchSpot.x, 0.006, launchSpot.z)
    pad.scale.setScalar(balloonScale)
    if (padBalloon) {
      padBalloon.group.position.copy(launchSpot)
      padBalloon.group.scale.setScalar(balloonScale * (padBalloon.appear ?? 1))
    }
  }
  function newPadBalloon(index) {
    if (index >= total) {
      padBalloon = null
      return
    }
    padBalloon = buildBalloon(pattern, index)
    padBalloon.appear = 0
    padBalloon.group.rotation.y = -0.5
    padIndex = index
    padFill = 0
    scene.add(padBalloon.group)
    placePad()
  }
  // count: globos de la rutina (S × R). pattern: 'rayas' o 'rombos'.
  function setValley({ balloons: count = 0, pattern: p = 'rayas' } = {}) {
    clearValley()
    pattern = p === 'rombos' ? 'rombos' : 'rayas'
    total = Math.max(0, count)
    newPadBalloon(0)
    if (padBalloon) padBalloon.appear = 1
    placePad()
  }
  function skySlot(index, scale) {
    const narrow = camera.aspect < 0.8
    let u
    let v
    let d
    if (index < SKY_SLOTS.length) [u, v, d] = SKY_SLOTS[index]
    else {
      const r = seeded(500 + index)
      u = (index % 2 ? 1 : -1) * (0.8 + r() * 0.15)
      v = 0.18 + r() * 0.3
      d = 62 + r() * 10
    }
    // Pantalla angosta: los carteles ocupan el tercio de arriba; los globos van a los costados
    // del personaje, entre los carteles y la consigna.
    if (narrow) {
      u = Math.sign(u || 1) * (0.6 + 0.24 * Math.abs(u))
      v = -0.05 + 0.35 * Math.max(0, v)
    }
    // Siempre respecto de la cámara frontal (aunque se esté revisando otra vista).
    const cam = desiredCamera(camera.aspect, 'frontal')
    const forward = cam.look.clone().sub(cam.pos).normalize()
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize()
    const up = new THREE.Vector3().crossVectors(right, forward)
    const halfH = d * Math.tan((camera.fov / 2) * DEG)
    const center = cam.pos.clone().addScaledVector(forward, d).addScaledVector(right, u * halfH * camera.aspect).addScaledVector(up, v * halfH)
    return center.addScaledVector(new THREE.Vector3(0, 1, 0), -ENVELOPE_CENTER * scale)
  }
  // Despega el globo «index» (al terminar el regreso). instant: restaurar sin animación.
  function launchBalloon(index, { instant = false } = {}) {
    if (index >= total) return
    let b = padBalloon && padIndex === index ? padBalloon : null
    if (!b) {
      b = buildBalloon(pattern, index)
      scene.add(b.group)
    }
    b.setFill(1)
    b.index = index
    b.slotScale = SKY_SCALE
    const to = skySlot(index, b.slotScale)
    b.from = b.group.position.clone()
    b.to = to
    b.c1 = b.from.clone().add(new THREE.Vector3(0.2, 2.2, 0))
    b.c2 = to.clone().add(new THREE.Vector3(0, -2.5, 3))
    b.seed = index * 1.7
    balloons.push(b)
    if (instant) {
      b.state = 'floating'
      b.group.position.copy(to)
      b.group.scale.setScalar(b.slotScale)
    } else {
      b.state = 'flying'
      b.t = 0
    }
    newPadBalloon(index + 1)
  }
  function restoreValley({ launched = 0 } = {}) {
    for (let i = 0; i < launched; i++) launchBalloon(i, { instant: true })
  }

  // ---------- cámara ----------
  // Frontal fija (la de la guía). Oblicua y lateral, para que la terapista compruebe que los
  // brazos viajan por delante del cuerpo.
  let view = 'frontal'
  let reducedMotion = false
  const camLook = new THREE.Vector3()
  let camTween = null
  function desiredCamera(aspect, which = view) {
    const t = Math.tan((camera.fov / 2) * DEG)
    const narrow = aspect < 0.8
    // Cuerpo completo, lugar sobre las manos (arriba llegan a ~2,1 m) y abajo para la consigna.
    const Y_MIN = narrow ? -0.75 : -0.55
    const Y_MAX = narrow ? 3.05 : 2.75
    const halfHeight = (Y_MAX - Y_MIN) / 2
    const centerY = (Y_MAX + Y_MIN) / 2
    const halfWidth = narrow ? 0.85 : 1.7 // la plataforma del globo, a un costado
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
    // En pantallas angostas la plataforma queda más atrás y el globo un poco más chico.
    const narrow = camera.aspect < 0.8
    launchSpot = narrow ? LAUNCH_NARROW.clone() : LAUNCH.clone()
    balloonScale = narrow ? 0.72 : 1
    placePad()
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
  let lastPose = { block: 'F', phase: 'prep', s: 0 }

  // Punto de la palma un poco hacia la cámara, para que las cintas no queden tapadas.
  function palmPoint(K, out) {
    const node = characterKind === 'modelado' && modeled ? modeled.hands[K] : avatar.hands[K].userData.palm
    node.getWorldPosition(out)
    toCam.copy(camera.position).sub(out).normalize()
    return out.addScaledVector(toCam, 0.03)
  }

  // block, phase, s: pose de la guía (s = avance del recorrido 0..1).
  // effects: mostrar las cintas. fill: cuánto se llenó el globo de la pradera (0..1), según
  // la fase de la vuelta (no según la altura: con amplitud baja se llena igual).
  // frozen: revisión cuadro a cuadro (la capa viva y la secundaria se detienen).
  function update(dt, { block = 'F', phase = 'prep', s = 0, phaseProgress = 0, effects = false, fill = 0, frozen = false } = {}) {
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

    // Cintas: rastro corto de cada palma (sin efectos decorativos con movimiento reducido).
    const ribbonOn = effects && !reducedMotion && phase !== 'prep'
    for (const rb of ribbons) {
      palmPoint(rb.K, tmp)
      const head = tmp.clone()
      if (!rb.trail.length) rb.trail.push(head)
      const lastP = rb.trail[0]
      if (lastP.distanceTo(head) > 0.006 || rb.trail.length < 2) rb.trail.unshift(head)
      else rb.trail[0] = head
      if (rb.trail.length > RIBBON_SAMPLES) rb.trail.length = RIBBON_SAMPLES
      // Quieta: la cola se recoge hacia la mano.
      if (!ribbonOn || phase === 'hold') {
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
        const w = 0.022 * (1 - i / RIBBON_SAMPLES)
        rb.pos.set([p.x + side.x * w, p.y + side.y * w, p.z + side.z * w, p.x - side.x * w, p.y - side.y * w, p.z - side.z * w], i * 6)
      }
      rb.geo.attributes.position.needsUpdate = true
      const target = ribbonOn ? 0.9 : 0
      rb.opacity += (target - rb.opacity) * Math.min(1, dt * 5)
      rb.mat.opacity = rb.opacity
      rb.mat.visible = rb.opacity > 0.01
    }

    // Globo de la pradera: aparece plegado, se llena con la subida y espera de pie. Si la
    // vuelta se interrumpe, se desinfla despacio (no despega).
    if (padBalloon) {
      padBalloon.appear = Math.min(1, padBalloon.appear + dt / (reducedMotion ? 0.2 : 0.6))
      const goal = Math.min(Math.max(fill, 0), 1)
      if (goal >= padFill) padFill = goal
      else padFill = Math.max(goal, padFill - dt / 0.9)
      padBalloon.setFill(padFill)
      padBalloon.group.scale.setScalar(balloonScale * smootherstep(padBalloon.appear))
      padBalloon.env.rotation.x = reducedMotion ? 0 : 0.02 * Math.sin(time * 1.3) * padFill
    }
    // Globos que despegaron: suben en una curva suave y se quedan flotando en su lugar.
    for (const b of balloons) {
      if (b.state === 'flying') {
        b.t += dt / (reducedMotion ? 3 : 6.5)
        const u = Math.min(1, b.t)
        const k = smootherstep(u)
        if (reducedMotion) b.group.position.lerpVectors(b.from, b.to, k)
        else bezier(b.from, b.c1, b.c2, b.to, k, b.group.position)
        b.group.scale.setScalar(balloonScale + (b.slotScale - balloonScale) * k)
        if (u >= 1) b.state = 'floating'
      } else if (b.state === 'floating' && !reducedMotion) {
        b.group.position.y = b.to.y + 0.12 * Math.sin(time * 0.6 + b.seed)
      }
      b.group.rotation.y = reducedMotion ? 0 : 0.15 * Math.sin(time * 0.2 + b.seed)
    }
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
      applyClipPose(probe, 'F', (k / 40) * amplitude)
      probe.root.updateMatrixWorld(true)
      for (const K of ['L', 'R']) {
        const p = probe.hands[K].getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.12, 0)).project(camera)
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
    setValley,
    launchBalloon,
    restoreValley,
    get valleyCounts() {
      return {
        total,
        launched: balloons.length,
        flying: balloons.filter((b) => b.state === 'flying').length,
        floating: balloons.filter((b) => b.state === 'floating').length,
        waiting: padBalloon ? 1 : 0,
        padFill: +padFill.toFixed(3),
        pattern,
      }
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
