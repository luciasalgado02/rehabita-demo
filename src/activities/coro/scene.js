// Escena 3D del coro del amanecer: el mismo personaje del muelle, el jardín, el valle y el puente, de
// pie y de perfil estricto en un claro de montaña al salir el sol. La cámara queda fija, del lado del
// codo que trabaja (framing.js); con el codo izquierdo el personaje se dibuja en espejo. En el rincón
// de al lado (delante de la cara, lejos de la mano) un pájaro azul de pecho amarillo canta con cada
// vuelta y deja una nota en la rama (chorus.js). El rincón no depende del archivo de movimiento.
import * as THREE from 'three'
import { createSkeleton, applyElbowPose, setRest, armPoints } from './rig.js'
import { loadCharacter, attachCharacter } from './character.js'
import { computeFraming, chorusLayout, FOV } from './framing.js'
import { createChorus } from './chorus.js'
import { normalizeRange } from './clips.js'
import { fabricBump, contactShadowTexture, lawnTexture } from '../shared/environment.js'
import { disposeObject, disposeThree } from '../shared/disposeThree.js'

const DEG = Math.PI / 180
const BACK_FACTOR = 6 // el fondo pintado, bien lejos detrás de la figura
const CHORUS_FACTOR = 0.82 // el rincón del pájaro, apenas delante de la figura (nunca la tapa)

// Respiración tranquila (ciclo de 4 s) y parpadeo cada ~4 s. Valores de 0 a 1.
export function livingLayer(time) {
  const k = time % 4.3
  return {
    breath: 0.5 - 0.5 * Math.cos((2 * Math.PI * time) / 4),
    blink: k < 0.14 ? Math.sin((k / 0.14) * Math.PI) : 0,
  }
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

// ---------- personaje de piezas (respaldo si el modelo no carga, y fantasmas de revisión) ----------
// Mismas medidas y colores que el personaje de la serie. Mira hacia +Z.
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
    for (let i = 0; i < 4; i++) sk.fingers[K].add(mesh(fingerGeo, mat.skin, { y: -0.032 + (i === 0 || i === 3 ? 0.006 : 0), z: -0.026 + i * 0.0175 }))
    const thumb = new THREE.Group()
    thumb.position.set(side * -0.006, -0.03, 0.038)
    thumb.rotation.set(0.55, 0, side * -0.25)
    thumb.add(mesh(new THREE.CapsuleGeometry(0.011, 0.04, 4, 8), mat.skin, { y: -0.026 }))
    hand.add(thumb)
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
    // Fantasma: solo el brazo derecho (el que trabaja en el clip), translúcido.
    const ghostMat = new THREE.MeshBasicMaterial({ color: ghost, transparent: true, opacity: 0.3, depthWrite: false })
    const arm = new Set()
    sk.joints.clavicleR.traverse((o) => o.isMesh && arm.add(o))
    sk.root.traverse((o) => {
      if (o.isMesh) {
        o.material = ghostMat
        o.castShadow = false
        o.visible = arm.has(o)
      }
    })
  }
  setRest(sk)
  return {
    ...sk,
    torso,
    eyes,
    pose(theta, { breath = 0, blink = 0 } = {}) {
      applyElbowPose(sk, theta, 'R')
      torso.scale.set(1.12 * (1 + 0.006 * breath), 1 + 0.004 * breath, 0.72 * (1 + 0.014 * breath))
      for (const e of eyes) e.scale.y = 1 - 0.9 * blink
    },
  }
}

// ---------- fondo pintado: claro de montaña al amanecer ----------
// Cielo de durazno a celeste, el sol apenas asomando detrás de las montañas, cordones violáceos y
// pinos en los costados. El horizonte queda en la mitad de la pantalla (la cámara mira derecho).
function paintBackdrop(canvas, { aspect, sunSide = 1 }) {
  const H = 1024
  const W = Math.max(256, Math.round(H * aspect))
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  const hy = H / 2
  const sky = ctx.createLinearGradient(0, 0, 0, hy)
  sky.addColorStop(0, '#7fb2d9')
  sky.addColorStop(0.5, '#c9d7e0')
  sky.addColorStop(0.82, '#f7d3ad')
  sky.addColorStop(1, '#f6b98a')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, W, hy + 2)
  let seed = 11
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  // Sol que asoma, del lado de la espalda del personaje (lejos del rincón del pájaro).
  const sx = sunSide > 0 ? W * 0.18 : W * 0.82
  const sy = hy - H * 0.11
  const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, H * 0.42)
  glow.addColorStop(0, 'rgba(255,236,190,0.9)')
  glow.addColorStop(0.25, 'rgba(255,214,160,0.45)')
  glow.addColorStop(1, 'rgba(255,200,150,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, hy)
  ctx.fillStyle = '#fff2cf'
  ctx.beginPath()
  ctx.arc(sx, sy, H * 0.055, 0, Math.PI * 2)
  ctx.fill()
  // Nubes finas.
  ctx.fillStyle = 'rgba(255,240,228,0.5)'
  for (let i = 0; i < 5; i++) {
    const cx = rand() * W
    const cy = H * (0.08 + rand() * 0.22)
    for (let k = 0; k < 4; k++) {
      ctx.beginPath()
      ctx.ellipse(cx + k * H * 0.04, cy + Math.sin(k) * 6, H * 0.06, H * 0.014, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  const ridge = (base, amp, color, n, shift) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, H)
    for (let i = 0; i <= n; i++) {
      const x = (W * i) / n
      const y = base - amp * (0.3 + 0.7 * Math.abs(Math.sin(i * 1.3 + shift + rand() * 0.5)))
      ctx.lineTo(x, y)
    }
    ctx.lineTo(W, H)
    ctx.closePath()
    ctx.fill()
  }
  ridge(hy, H * 0.2, '#a693b5', Math.max(6, Math.round(W / 150)), 0.2)
  ridge(hy + 2, H * 0.12, '#7f7aa3', Math.max(8, Math.round(W / 110)), 1.4)
  ridge(hy + 4, H * 0.06, '#5f7a7a', Math.max(10, Math.round(W / 80)), 2.1)
  // Pradera lejana: el mismo verde que el pasto 3D cerca del horizonte (la niebla los une).
  const ground = ctx.createLinearGradient(0, hy, 0, H)
  ground.addColorStop(0, '#9fb07f')
  ground.addColorStop(1, '#7d9a5e')
  ctx.fillStyle = ground
  ctx.fillRect(0, hy, W, H - hy)
  // Pinos en los bordes, del tono de las montañas cercanas.
  const pine = (x, base, h, color) => {
    ctx.fillStyle = color
    ctx.fillRect(x - h * 0.03, base - h * 0.12, h * 0.06, h * 0.14)
    for (let k = 0; k < 4; k++) {
      const y0 = base - h * 0.1 - h * (k / 4.4)
      const w = h * 0.3 * (1 - k * 0.2)
      ctx.beginPath()
      ctx.moveTo(x - w, y0)
      ctx.lineTo(x, y0 - h * 0.36)
      ctx.lineTo(x + w, y0)
      ctx.closePath()
      ctx.fill()
    }
  }
  for (let i = 0; i < Math.max(8, Math.round(W / 90)); i++) {
    const edge = rand() < 0.5 ? rand() * 0.16 : 0.84 + rand() * 0.16
    pine(edge * W, hy + H * (0.005 + rand() * 0.02), H * (0.1 + rand() * 0.08), rand() < 0.5 ? '#3f5f57' : '#4b6b5f')
  }
}

export function createStage(canvas, { characterUrl } = {}) {
  let disposed = false
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xc9d7e0)
  scene.fog = new THREE.Fog(0x9fb07f, 10, 36)
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200)

  // Luz del amanecer: cielo celeste arriba y rebote del pasto abajo; el sol bajo y cálido, de frente
  // al personaje y un poco de lado (marca el brazo sin sombras duras sobre la cara).
  scene.add(new THREE.HemisphereLight(0xdfe9f5, 0x6d7f4c, 1.15))
  const sun = new THREE.DirectionalLight(0xffe0bd, 2.2)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 1.8, bottom: -1.6, near: 0.5, far: 14 })
  sun.shadow.bias = -0.0005
  sun.shadow.normalBias = 0.02
  scene.add(sun, sun.target)
  const rim = new THREE.DirectionalLight(0xffc8a0, 0.6)
  scene.add(rim, rim.target)

  const backCanvas = document.createElement('canvas')
  let backTex = new THREE.CanvasTexture(backCanvas)
  backTex.colorSpace = THREE.SRGBColorSpace
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: backTex, depthWrite: false, toneMapped: false, fog: false }))
  backdrop.renderOrder = -10
  scene.add(backdrop)

  // Pasto del claro.
  const lawn = lawnTexture([30, 30])
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ map: lawn, roughness: 1, color: 0xd8e6c2 }))
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  scene.add(ground)
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.5), new THREE.MeshBasicMaterial({ map: contactShadowTexture(), transparent: true, depthWrite: false, opacity: 0.55 }))
  contact.rotation.x = -Math.PI / 2
  contact.position.set(0, 0.002, 0.03)
  scene.add(contact)
  // Algunas matas y flores en el claro, lejos del personaje y nunca entre él y la cámara.
  const tufts = new THREE.Group()
  const tuftMat = new THREE.MeshStandardMaterial({ color: 0x5f8a44, roughness: 1 })
  const flowerMats = [0xf4d35e, 0xf6f1e9, 0xc9a7e8].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }))
  let fseed = 5
  const frand = () => ((fseed = (fseed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < 70; i++) {
    const x = 1.2 + frand() * 9 // del lado del fondo (detrás del plano de la figura)
    const z = -6 + frand() * 12
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.05 + frand() * 0.05, 0.12 + frand() * 0.1, 5), tuftMat)
    tuft.position.set(x, 0.06, z)
    tufts.add(tuft)
    if (frand() < 0.4) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), flowerMats[i % 3])
      f.position.set(x + 0.03, 0.16, z)
      tufts.add(f)
    }
  }
  scene.add(tufts)

  // Personaje: modelo de Blender (o piezas). «outer» lo espeja para el codo izquierdo.
  const outer = new THREE.Group()
  outer.name = 'personaje_espejo'
  scene.add(outer)
  const pieces = buildPieces()
  outer.add(pieces.root)
  let character = null
  const characterReady = loadCharacter(characterUrl)
    .then((gltf) => {
      if (disposed) {
        disposeObject(gltf.scene)
        return false
      }
      character = attachCharacter(gltf)
      outer.add(character.model)
      pieces.root.visible = false
      return true
    })
    .catch((err) => {
      console.warn('No se pudo cargar el personaje modelado; se usan piezas.', err)
      return false
    })

  // Revisión de la terapista: brazos fantasma en flexiones fijas y recorrido de la punta de los dedos.
  const ghosts = [0, 1, 2, 3].map(() => {
    const g = buildPieces(0xfff6e0)
    g.root.visible = false
    outer.add(g.root)
    return g
  })
  const pathSk = createSkeleton()
  const tipPath = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false }))
  tipPath.geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(3 * 41), 3))
  tipPath.renderOrder = 5
  tipPath.visible = false
  outer.add(tipPath)

  const chorus = createChorus()
  scene.add(chorus.group)

  let side = 'derecha'
  let insets = { top: 0, bottom: 0 }
  let range = normalizeRange()
  let framing = null
  let layout = null
  let total = 1
  let reduced = false
  let time = 0
  let lastTheta = range.extension
  let charKind = 'modelo'

  function planePoint(x, y, dist) {
    const t = Math.tan((FOV / 2) * DEG)
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion)
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion)
    return camera.position.clone().addScaledVector(fwd, dist).addScaledVector(right, x * dist * t * framing.aspect).addScaledVector(up, y * dist * t)
  }

  function setupChorus() {
    layout = chorusLayout(framing, { total })
    const dist = framing.distance * CHORUS_FACTOR
    const t = Math.tan((FOV / 2) * DEG)
    chorus.setup({ total, layout, toWorld: (x, y) => planePoint(x, y, dist), unit: dist * t, aspect: framing.aspect, cameraQuaternion: camera.quaternion })
  }

  function placeBackdrop() {
    const t = Math.tan((FOV / 2) * DEG)
    const D = framing.distance * BACK_FACTOR
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion)
    // El fondo se apoya en la línea del horizonte (a la altura de la cámara) y mira a la cámara.
    backdrop.position.copy(camera.position).addScaledVector(fwd, D)
    backdrop.quaternion.copy(camera.quaternion)
    backdrop.scale.set(2 * D * t * framing.aspect * 1.02, 2 * D * t * 1.02, 1)
    const oldW = backCanvas.width
    paintBackdrop(backCanvas, { aspect: framing.aspect, sunSide: framing.sign })
    if (backCanvas.width !== oldW) {
      backTex.dispose()
      backTex = new THREE.CanvasTexture(backCanvas)
      backTex.colorSpace = THREE.SRGBColorSpace
      backdrop.material.map = backTex
      backdrop.material.needsUpdate = true
    } else backTex.needsUpdate = true
  }

  function placeLights() {
    // Sol de la mañana, delante del personaje (+Z), alto y un poco del lado de la cámara: la sombra
    // queda corta, a los pies y dentro del cuadro; contraluz suave de atrás.
    const toCam = framing.camDir > 0 ? -1 : 1
    sun.position.set(toCam * 1.6, 5.5, 2.4)
    sun.target.position.set(0, 0.9, 0)
    rim.position.set(-toCam * 2, 2.5, -3)
    rim.target.position.set(0, 1.2, 0)
  }

  function frameCamera() {
    const w = canvas.clientWidth || 1280
    const h = canvas.clientHeight || 720
    renderer.setSize(w, h, false)
    framing = computeFraming({ width: w, height: h, side, insets, range })
    const c = framing.camera
    camera.fov = FOV
    camera.aspect = framing.aspect
    camera.position.copy(c.position)
    camera.quaternion.copy(c.quaternion)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld(true)
    outer.scale.x = side === 'izquierda' ? -1 : 1
    tufts.scale.x = side === 'izquierda' ? -1 : 1 // siempre del lado del fondo
    setupChorus()
    placeBackdrop()
    placeLights()
    // Cambiar el tamaño borra el lienzo: se vuelve a dibujar enseguida, así nunca queda vacío aunque
    // el bucle esté quieto (pestaña en segundo plano o reloj manual de las pruebas).
    renderer.render(scene, camera)
  }

  function setGhosts(list = []) {
    ghosts.forEach((g, i) => {
      const th = list[i]
      g.root.visible = th != null
      if (th != null) g.pose(th)
    })
  }

  function setTipPath(on, r = range) {
    const { extension, flexion } = normalizeRange(r)
    tipPath.visible = !!on
    if (!on) return
    const pos = tipPath.geometry.attributes.position
    for (let i = 0; i <= 40; i++) {
      applyElbowPose(pathSk, extension + ((flexion - extension) * i) / 40, 'R')
      const p = armPoints(pathSk, 'R').tip
      pos.setXYZ(i, p.x, p.y, p.z)
    }
    pos.needsUpdate = true
    tipPath.geometry.computeBoundingSphere()
  }

  // theta: flexión del codo (grados de la guía). bird: { lift, ready } del pájaro.
  function update(dt, { theta = range.extension, bird = {}, frozen = false } = {}) {
    time += frozen ? 0 : dt
    lastTheta = theta
    const live = reduced ? { breath: 0.5, blink: livingLayer(time).blink } : livingLayer(time)
    if (character && charKind === 'modelo') character.pose(theta, live)
    else pieces.pose(theta, live)
    chorus.update(frozen ? 0 : dt, bird)
    renderer.render(scene, camera)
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
      chorus.dispose()
      disposeThree(scene, renderer)
    },
    resize: frameCamera,
    setSide(next) {
      side = next === 'izquierda' ? 'izquierda' : 'derecha'
      frameCamera()
    },
    get side() {
      return side
    },
    setRange(next) {
      range = normalizeRange(next)
      frameCamera()
    },
    setInsets(next = {}) {
      const a = { top: Math.round(next.top ?? 0), bottom: Math.round(next.bottom ?? 0) }
      if (a.top === insets.top && a.bottom === insets.bottom) return
      insets = a
      frameCamera()
    },
    setNotes({ total: n = total } = {}) {
      total = Math.max(1, Math.floor(n))
      setupChorus()
    },
    addNote(index, opts) {
      chorus.addNote(index, { instant: reduced, ...opts })
    },
    restoreNotes(opts) {
      chorus.restore(opts)
    },
    celebrate() {
      chorus.celebrate()
    },
    get noteCounts() {
      return chorus.counts
    },
    get birdState() {
      return chorus.state
    },
    setReducedMotion(value) {
      reduced = !!value
      chorus.setReduced(reduced)
    },
    setQuality(level) {
      renderer.setPixelRatio(level === 'liviana' ? 1 : Math.min(window.devicePixelRatio || 1, 2))
      renderer.shadowMap.enabled = level !== 'liviana'
      frameCamera()
    },
    get quality() {
      return renderer.getPixelRatio() > 1 ? 'alta' : 'liviana'
    },
    characterReady,
    get character() {
      return character
    },
    setCharacter(kind) {
      charKind = kind === 'piezas' ? 'piezas' : 'modelo'
      const modeled = charKind === 'modelo' && !!character
      if (character) character.model.visible = modeled
      pieces.root.visible = !modeled
    },
    setGhosts,
    setTipPath,
    // Datos del encuadre para la revisión automática: la figura entera adentro en todo el recorrido,
    // a ~83 % de la altura útil, y nada del rincón del pájaro sobre el brazo.
    framingInfo() {
      const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(3) : v]))
      const ck = framing.check
      // Cajas del rincón contra los puntos del brazo proyectados con la cámara real.
      const mx = side === 'izquierda' ? -1 : 1
      const armNdc = []
      for (let i = 0; i <= 12; i++) {
        applyElbowPose(pathSk, range.extension + ((range.flexion - range.extension) * i) / 12, 'R')
        const p = armPoints(pathSk, 'R')
        for (const q of [p.elbow, p.wrist, p.knuckles, p.tip]) armNdc.push(new THREE.Vector3(q.x * mx, q.y, q.z).project(camera))
      }
      const boxes = chorus.boxes()
      const overlap = boxes.some((b) => armNdc.some((p) => p.x > b.x0 && p.x < b.x1 && p.y > b.y0 && p.y < b.y1))
      const head = new THREE.Vector3(0, 1.8, 0).project(camera)
      const feet = new THREE.Vector3(0, 0, 0).project(camera)
      return {
        side,
        kind: framing.kind,
        faces: framing.sign > 0 ? 'derecha' : 'izquierda',
        inside: ck.inside,
        heightShare: +ck.heightShare.toFixed(3),
        rect: round(ck.rect),
        headY: +head.y.toFixed(3),
        feetY: +feet.y.toFixed(3),
        usable: { top: +framing.top.toFixed(3), bottom: +framing.bottom.toFixed(3) },
        corner: round(framing.corner),
        branchY: layout ? +layout.branch.y.toFixed(3) : null,
        chorusOverlap: overlap,
        cornerHits: ck.cornerHits,
        notes: chorus.counts,
        theta: +lastTheta.toFixed(2),
        character: character && charKind === 'modelo' ? 'modelo' : 'piezas',
      }
    },
  }
}
