// Escena 3D del telar del sol: una sola mano en primer plano (vista palmar en tres cuartos, cámara fija,
// la muñeca entra por abajo) sobre un fondo azul petróleo oscuro con un resplandor de amanecer muy
// suave. En la zona de abajo, aparte, el telar en miniatura (loom.js). Antes de cada pinza las dos
// yemas de la pareja se iluminan un instante con un borde de luz.
import * as THREE from 'three'
import { createRig, pinchAngles, solvePose, padOf, localQuaternion, boneAngles, PIVOT } from './hand.js'
import { loadHand, attachHand } from './character.js'
import { createLoom } from './loom.js'
import { computeFraming, overlaps, FOV } from './framing.js'
import { PINCHES } from './clips.js'
import { disposeObject, disposeThree } from '../shared/disposeThree.js'

// ---------- mano de piezas (respaldo si el modelo no carga) ----------
function buildPieceHand(material) {
  const rig = createRig()
  const root = new THREE.Group()
  const nodes = {}
  for (const b of rig.bones) {
    const node = new THREE.Group()
    node.position.copy(b.restPos)
    node.quaternion.copy(b.restQuat)
    node.userData.rest = b.restQuat.clone()
    ;(b.parent ? nodes[b.parent] : root).add(node)
    nodes[b.name] = node
    if (b.name.startsWith('giro_') || b.name === 'antebrazo' || b.name === 'muneca') continue
    if (b.name === 'mano') {
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.1, 0.026, 2, 2, 1), material)
      palm.position.set(0.002, 0.045 - PIVOT.y, 0)
      node.add(palm)
      const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.03, 0.12, 16), material)
      wrist.scale.set(1, 1, 0.6)
      wrist.position.set(0.001, -0.05 - PIVOT.y, 0)
      node.add(wrist)
      continue
    }
    if (b.name.startsWith('meta_') && b.name !== 'meta_pulgar') continue
    const seg = new THREE.Mesh(new THREE.CapsuleGeometry(b.radius * 0.95, b.length, 4, 10), material)
    seg.position.y = b.length / 2
    node.add(seg)
  }
  const q = new THREE.Quaternion()
  return {
    root,
    pose(angles) {
      for (const [name, node] of Object.entries(nodes)) node.quaternion.copy(node.userData.rest).multiply(localQuaternion(angles[name] ?? {}, q))
    },
  }
}

// ---------- fondo: azul petróleo oscuro con un resplandor tibio abajo ----------
function paintBackdrop(canvas, aspect) {
  const H = 720
  const W = Math.max(320, Math.round(H * aspect))
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, H)
  g.addColorStop(0, '#0b2a31')
  g.addColorStop(0.6, '#123c44')
  g.addColorStop(1, '#1a4a4f')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  const glow = ctx.createRadialGradient(W * 0.5, H * 1.15, H * 0.1, W * 0.5, H * 1.15, H * 0.95)
  glow.addColorStop(0, 'rgba(255,190,120,0.28)')
  glow.addColorStop(1, 'rgba(255,190,120,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, W, H)
  // Hebras muy tenues, como una urdimbre lejana.
  ctx.strokeStyle = 'rgba(160,220,214,0.035)'
  ctx.lineWidth = 2
  for (let x = 0; x < W; x += 26) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x + H * 0.08, H)
    ctx.stroke()
  }
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.95)
  v.addColorStop(0, 'rgba(0,0,0,0)')
  v.addColorStop(1, 'rgba(0,0,0,0.35)')
  ctx.fillStyle = v
  ctx.fillRect(0, 0, W, H)
}

function glowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  grd.addColorStop(0, 'rgba(255,255,255,1)')
  grd.addColorStop(0.25, 'rgba(255,255,255,0.6)')
  grd.addColorStop(0.6, 'rgba(255,255,255,0.12)')
  grd.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 128, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export function createStage(canvas, { handUrl } = {}) {
  let disposed = false
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  const scene = new THREE.Scene()
  const backCanvas = document.createElement('canvas')
  let backTex = null
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.02, 30)

  // Luz: cielo frío arriba, rebote tibio abajo, una luz principal suave desde el lado de la cámara y
  // un contraluz cálido de amanecer que dibuja el borde de los dedos. Sin sombras.
  const hemi = new THREE.HemisphereLight(0xdff0ff, 0x6a5a4a, 1.0)
  scene.add(hemi)
  const key = new THREE.DirectionalLight(0xfff3e4, 2.2)
  scene.add(key, key.target)
  const fill = new THREE.DirectionalLight(0xbfe3ff, 0.55)
  scene.add(fill, fill.target)
  const rim = new THREE.DirectionalLight(0xffcfa0, 0.7)
  scene.add(rim, rim.target)

  const handRoot = new THREE.Group()
  handRoot.name = 'mano_raiz'
  scene.add(handRoot)
  const mirror = new THREE.Group()
  handRoot.add(mirror)
  const pieceMat = new THREE.MeshStandardMaterial({ color: 0xc99374, roughness: 0.72 })
  const pieces = buildPieceHand(pieceMat)
  mirror.add(pieces.root)
  let hand = null
  const characterReady = loadHand(handUrl)
    .then((gltf) => {
      if (disposed) {
        disposeObject(gltf.scene)
        return false
      }
      hand = attachHand(gltf)
      mirror.add(hand.model)
      pieces.root.visible = false
      return true
    })
    .catch((err) => {
      console.warn('No se pudo cargar la mano modelada; se usan piezas.', err)
      return false
    })

  // Borde de luz en las dos yemas (anticipación).
  const gtex = glowTexture()
  const padGlows = [0, 1].map(() => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: gtex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }))
    s.scale.set(0.03, 0.03, 1)
    s.renderOrder = 8
    mirror.add(s)
    return s
  })
  const rig = createRig()

  const loom = createLoom()
  scene.add(loom.group)

  let side = 'derecha'
  let insets = { top: 0, bottom: 0 }
  let framing = null
  let reduced = false
  let last = { finger: null, state: null }

  function planePoint(x, y, dist) {
    const t = Math.tan((FOV / 2) * (Math.PI / 180))
    const c = framing.camera
    return c.position.clone().addScaledVector(c.fwd, dist).addScaledVector(c.right, x * dist * t * c.aspect).addScaledVector(c.up, y * dist * t)
  }

  function placeLoom() {
    const r = framing.loom
    const dist = framing.distance * 0.92
    const t = Math.tan((FOV / 2) * (Math.PI / 180))
    // Ancho y alto disponibles (unidades del mundo a esa distancia); el telar mide 1 × ~1,15.
    const w = (r.maxX - r.minX) * dist * t * framing.aspect
    const h = (r.maxY - r.minY) * dist * t
    const s = Math.min(w / 1.12, h / 1.28)
    const center = planePoint((r.minX + r.maxX) / 2, (r.minY + r.maxY) / 2 - 0.04 * (h / (dist * t)), dist)
    loom.group.position.copy(center)
    loom.group.quaternion.copy(camera.quaternion)
    // Un poco girado hacia la mano para que se lea como objeto y no como cartel.
    loom.group.rotateY(side === 'izquierda' ? -0.32 : 0.32)
    loom.group.rotateX(-0.12)
    loom.group.userData.baseScale = s
    loom.group.scale.setScalar(s)
  }

  function placeLights() {
    const c = framing.camera
    const target = framing.target
    const thumbSide = side === 'izquierda' ? 1 : -1
    key.position.copy(c.position).addScaledVector(c.up, 0.35).addScaledVector(c.right, -0.15 * thumbSide)
    key.target.position.copy(target)
    fill.position.copy(target).add(new THREE.Vector3(0.5 * -thumbSide, -0.2, -0.3))
    fill.target.position.copy(target)
    rim.position.copy(target).add(new THREE.Vector3(0.2 * -thumbSide, 0.5, 0.7))
    rim.target.position.copy(target)
  }

  function frameCamera() {
    const w = canvas.clientWidth || 1280
    const h = canvas.clientHeight || 720
    renderer.setSize(w, h, false)
    framing = computeFraming({ width: w, height: h, side, insets })
    camera.aspect = framing.aspect
    camera.position.copy(framing.camera.position)
    camera.up.copy(framing.camera.up)
    camera.lookAt(framing.camera.position.clone().add(framing.camera.fwd))
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld(true)
    mirror.scale.x = side === 'izquierda' ? -1 : 1
    paintBackdrop(backCanvas, framing.aspect)
    backTex?.dispose()
    backTex = new THREE.CanvasTexture(backCanvas)
    backTex.colorSpace = THREE.SRGBColorSpace
    scene.background = backTex
    placeLoom()
    placeLights()
    renderer.render(scene, camera)
  }

  // finger: pareja activa (o null), state: pinchAt(...) del momento (o null: reposo).
  function poseHand(finger, state) {
    const k = state?.k ?? 0
    const lift = state?.lift ?? 0
    if (hand) hand.pose(finger, state)
    else pieces.pose(boneAngles(pinchAngles(finger, k, { lift })))
    const glow = finger ? state?.glow ?? 0 : 0
    if (glow > 0.01) {
      const w = solvePose(rig, pinchAngles(finger, k, { lift }))
      const color = new THREE.Color(PINCHES[finger].color).lerp(new THREE.Color(0xffffff), 0.45)
      ;[padOf(rig, w, 'pulgar'), padOf(rig, w, finger)].forEach((pad, i) => {
        padGlows[i].position.copy(pad.point).addScaledVector(pad.normal, 0.002)
        padGlows[i].material.color.copy(color)
        padGlows[i].material.opacity = Math.min(1, glow) * (reduced ? 0.7 : 1)
        const s = 0.022 + 0.01 * glow
        padGlows[i].scale.set(s, s, 1)
      })
    } else padGlows.forEach((g) => (g.material.opacity = 0))
  }

  function update(dt, { finger = null, state = null, frozen = false } = {}) {
    last = { finger, state }
    poseHand(finger, state)
    loom.update(frozen ? 0 : dt)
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
      backTex?.dispose()
      disposeThree(scene, renderer)
    },
    resize: frameCamera,
    loom,
    characterReady,
    get hand() {
      return hand
    },
    setSide(next) {
      side = next === 'izquierda' ? 'izquierda' : 'derecha'
      frameCamera()
    },
    get side() {
      return side
    },
    setInsets(next = {}) {
      const a = { top: Math.round(next.top ?? 0), bottom: Math.round(next.bottom ?? 0) }
      if (a.top === insets.top && a.bottom === insets.bottom) return
      insets = a
      frameCamera()
    },
    setReducedMotion(value) {
      reduced = !!value
      loom.setReduced(reduced)
    },
    setQuality(level) {
      renderer.setPixelRatio(level === 'liviana' ? 1 : Math.min(window.devicePixelRatio || 1, 2))
      frameCamera()
    },
    get quality() {
      return renderer.getPixelRatio() > 1 ? 'alta' : 'liviana'
    },
    setCharacter(kind) {
      const modeled = kind !== 'piezas' && !!hand
      if (hand) hand.model.visible = modeled
      pieces.root.visible = !modeled
      poseHand(last.finger, last.state)
    },
    // Para la revisión automática: rectángulos en pantalla (NDC) de la mano, las yemas y el telar.
    framingInfo() {
      loom.group.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(loom.group)
      const pts = [0, 1].flatMap((i) => [0, 1].flatMap((j) => [0, 1].map((k) => new THREE.Vector3(i ? box.max.x : box.min.x, j ? box.max.y : box.min.y, k ? box.max.z : box.min.z).project(camera))))
      const loomRect = { minX: Math.min(...pts.map((p) => p.x)), maxX: Math.max(...pts.map((p) => p.x)), minY: Math.min(...pts.map((p) => p.y)), maxY: Math.max(...pts.map((p) => p.y)) }
      const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +v.toFixed(3)]))
      const h = framing.handRect
      return {
        side,
        orientation: framing.orientation,
        handRect: round(h),
        padsRect: round(framing.padsRect),
        palmRect: round(framing.palmRect),
        loomRect: round(loomRect),
        handHeight: +(h.maxY - Math.max(-1, h.minY)).toFixed(3),
        handInside: h.minX >= -1 && h.maxX <= 1 && h.maxY <= 1,
        loomOverPads: overlaps(loomRect, framing.padsRect),
        loomOverPalm: overlaps(loomRect, framing.palmRect),
      }
    },
  }
}
