// Escena 3D de la bahía de los delfines: un solo antebrazo con la mano abierta en primer plano
// (cámara fija, oblicua desde arriba) sobre una bahía de agua turquesa. En la franja despejada de
// arriba, un delfín sigue un camino de boyas hacia su grupo (bay.js); nunca se apoya en la mano.
// Luz de día, suave y alta: la mano queda nítida y bien iluminada; piel mate.
import * as THREE from 'three'
import { createRig, poseAngles, localQuaternion, poseAt, AXIS } from './arm.js'
import { loadArm, attachArm } from './character.js'
import { createBay } from './bay.js'
import { computeFraming, bayLayout, modelToWorld, MODEL_TO_WORLD, FOV, VIEW_LABELS } from './framing.js'
import { disposeObject, disposeThree } from '../shared/disposeThree.js'

const BACK_FACTOR = 3.2 // el fondo pintado va bien detrás de todo
const BAY_FACTOR = 1.9 // la franja del delfín, detrás del antebrazo

// ---------- antebrazo de piezas (respaldo si el modelo no carga, y fantasmas del papel cebolla) ----------
function buildPieceArm(material) {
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
    if (b.name.startsWith('giro_')) {
      // Tramo del antebrazo: sección ovalada que gira con su hueso auxiliar.
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 0.034, 16), material)
      seg.scale.set(1.1, 1, 0.8)
      seg.position.y = 0.0
      node.add(seg)
      continue
    }
    if (b.name === 'antebrazo') {
      const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.033, 16, 12), material)
      node.add(elbow)
      continue
    }
    if (b.name === 'muneca') continue
    if (b.name === 'mano') {
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.1, 0.026, 2, 2, 1), material)
      palm.position.set(0, 0.04, 0)
      node.add(palm)
      const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.028, 0.04, 16), material)
      wrist.scale.set(1, 1, 0.55)
      wrist.position.set(0.001, -0.015, 0)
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
    pose(theta) {
      const a = poseAngles(theta)
      for (const [name, node] of Object.entries(nodes)) node.quaternion.copy(node.userData.rest).multiply(localQuaternion(a[name] ?? {}, q))
    },
  }
}

// ---------- fondo pintado: cielo de día, acantilados con verde y bahía turquesa ----------
function paintBackdrop(canvas, { horizon, aspect }) {
  const H = 1024
  const W = Math.max(256, Math.round(H * aspect))
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  const hy = ((1 - horizon) / 2) * H
  const sky = ctx.createLinearGradient(0, 0, 0, hy)
  sky.addColorStop(0, '#5aa8e0')
  sky.addColorStop(1, '#c9e8f6')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, W, hy)
  // nubes suaves y fijas
  let seed = 11
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  ctx.fillStyle = 'rgba(255,255,255,0.75)'
  for (let i = 0; i < Math.max(3, Math.round(W / 260)); i++) {
    const cx = rand() * W
    const cy = hy * (0.2 + 0.45 * rand())
    for (let k = 0; k < 5; k++) {
      ctx.beginPath()
      ctx.ellipse(cx + (k - 2) * 26 + rand() * 10, cy + rand() * 8, 30 + rand() * 18, 12 + rand() * 6, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  // acantilados con verde a los dos lados (la bahía) y una línea lejana de costa
  const cliff = (fromLeft, width, height, rock, green) => {
    ctx.fillStyle = rock
    ctx.beginPath()
    const x0 = fromLeft ? 0 : W
    const dir = fromLeft ? 1 : -1
    ctx.moveTo(x0, hy + 2)
    for (let i = 0; i <= 24; i++) {
      const k = i / 24
      const x = x0 + dir * width * k
      const y = hy - height * Math.pow(1 - k, 0.7) * (0.8 + 0.2 * Math.sin(k * 13 + (fromLeft ? 1 : 2)))
      ctx.lineTo(x, y)
    }
    ctx.lineTo(x0 + dir * width, hy + 2)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = green
    ctx.beginPath()
    ctx.moveTo(x0, hy - height * 0.95)
    for (let i = 0; i <= 24; i++) {
      const k = i / 24
      const x = x0 + dir * width * k
      const y = hy - height * Math.pow(1 - k, 0.7) * (0.8 + 0.2 * Math.sin(k * 13 + (fromLeft ? 1 : 2))) - 3
      ctx.lineTo(x, y)
    }
    for (let i = 24; i >= 0; i--) {
      const k = i / 24
      const x = x0 + dir * width * k
      const y = hy - height * Math.pow(1 - k, 0.7) * 0.55
      ctx.lineTo(x, y)
    }
    ctx.closePath()
    ctx.fill()
  }
  ctx.fillStyle = '#8fb3c4'
  ctx.fillRect(0, hy - H * 0.012, W, H * 0.012)
  cliff(true, W * 0.42, H * 0.075, '#c9b89f', '#5f8f5a')
  cliff(false, W * 0.3, H * 0.055, '#d1c2a8', '#6a9a62')
  // mar turquesa: más profundo hacia abajo
  const sea = ctx.createLinearGradient(0, hy, 0, H)
  sea.addColorStop(0, '#3fb5c4')
  sea.addColorStop(0.35, '#1ea2b5')
  sea.addColorStop(1, '#0a6f88')
  ctx.fillStyle = sea
  ctx.fillRect(0, hy, W, H - hy)
  // ondas finas y destellos fijos
  for (let y = hy + 4; y < H; y += 5 + (y - hy) * 0.05) {
    const a = 0.1 * (1 - (y - hy) / (H - hy)) + 0.03
    ctx.fillStyle = `rgba(230,252,255,${a.toFixed(3)})`
    for (let x = rand() * 40; x < W; x += 40 + rand() * 90) ctx.fillRect(x, y, 14 + rand() * 30 * (1 + (y - hy) / H), 1.2)
  }
  ctx.fillStyle = 'rgba(255,255,255,0.35)'
  ctx.fillRect(0, hy, W, 1.5)
}

export function createStage(canvas, { characterUrl } = {}) {
  let disposed = false
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.localClippingEnabled = true

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x1ea2b5)
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.02, 30)

  // Luz de día: cielo claro arriba y reflejo turquesa abajo, sol alto y relleno frío. Sin sombras.
  const hemi = new THREE.HemisphereLight(0xdff3ff, 0x2f8d96, 0.9)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(0xfff3e2, 2.2)
  scene.add(sun)
  scene.add(sun.target)
  const fill = new THREE.DirectionalLight(0xbfe7f2, 0.55)
  scene.add(fill)
  scene.add(fill.target)

  const backCanvas = document.createElement('canvas')
  let backTex = new THREE.CanvasTexture(backCanvas)
  backTex.colorSpace = THREE.SRGBColorSpace
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: backTex, depthWrite: false, toneMapped: false }))
  backdrop.renderOrder = -10
  scene.add(backdrop)

  // Antebrazo: modelo de Blender (o piezas). armRoot lleva el modelo al mundo; mirror lo espeja.
  const armRoot = new THREE.Group()
  armRoot.name = 'antebrazo_raiz'
  armRoot.matrixAutoUpdate = false
  armRoot.matrix.copy(MODEL_TO_WORLD)
  scene.add(armRoot)
  const mirror = new THREE.Group()
  armRoot.add(mirror)
  const pieceMat = new THREE.MeshStandardMaterial({ color: 0xd29b78, roughness: 0.75 })
  const pieces = buildPieceArm(pieceMat)
  mirror.add(pieces.root)
  let arm = null
  const characterReady = loadArm(characterUrl)
    .then((gltf) => {
      if (disposed) {
        disposeObject(gltf.scene)
        return false
      }
      arm = attachArm(gltf)
      mirror.add(arm.model)
      pieces.root.visible = false
      return true
    })
    .catch((err) => {
      console.warn('No se pudo cargar el antebrazo modelado; se usan piezas.', err)
      return false
    })

  // Papel cebolla: antebrazos fantasma en giros fijos (revisión de la terapista).
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0xfff6e0, transparent: true, opacity: 0.25, depthWrite: false })
  const ghosts = [0, 1, 2, 3].map(() => {
    const g = buildPieceArm(ghostMat)
    g.root.visible = false
    mirror.add(g.root)
    return g
  })
  // Trayectoria de la punta del pulgar y del medio en el recorrido acordado.
  const tipPaths = ['pulgar', 'medio'].map((f) => {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(3 * 41), 3))
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: f === 'pulgar' ? 0xffd27a : 0xffffff, transparent: true, opacity: 0.95, depthTest: false }))
    line.renderOrder = 5
    line.visible = false
    line.userData.finger = f
    mirror.add(line)
    return line
  })
  // Eje de referencia opcional: el eje de giro (fijo) y el eje largo de la mano (se mueve con ella).
  // Si la guía se viera con el codo desplazado o la muñeca doblada, las dos líneas se separarían.
  const axisLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([AXIS.elbow.clone().addScaledVector(AXIS.wrist.clone().sub(AXIS.elbow).normalize(), -0.03), AXIS.wrist.clone().addScaledVector(AXIS.wrist.clone().sub(AXIS.elbow).normalize(), 0.24)]),
    new THREE.LineDashedMaterial({ color: 0xff4fa3, dashSize: 0.012, gapSize: 0.008, depthTest: false, transparent: true }),
  )
  axisLine.computeLineDistances()
  axisLine.renderOrder = 6
  axisLine.visible = false
  mirror.add(axisLine)
  const handLineGeo = new THREE.BufferGeometry()
  handLineGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3))
  const handLine = new THREE.Line(handLineGeo, new THREE.LineBasicMaterial({ color: 0x7df9ff, depthTest: false, transparent: true }))
  handLine.renderOrder = 6
  handLine.visible = false
  mirror.add(handLine)
  const rig = createRig()

  const bay = createBay()
  scene.add(bay.group)

  let side = 'derecha'
  let view = 'oblicua'
  let insets = { top: 0, bottom: 0 }
  let framing = null
  let layout = null
  let total = 1
  let reduced = false
  let time = 0
  let lastTheta = 0
  let showAxis = false

  function planePoint(x, y, dist) {
    const t = Math.tan((FOV / 2) * (Math.PI / 180))
    const c = framing.camera
    return c.position.clone().addScaledVector(c.fwd, dist).addScaledVector(c.right, x * dist * t * c.aspect).addScaledVector(c.up, y * dist * t)
  }

  function setupBay() {
    layout = bayLayout(framing, { total })
    const dist = framing.distance * BAY_FACTOR
    const t = Math.tan((FOV / 2) * (Math.PI / 180))
    bay.setup({ total, layout, toWorld: (x, y) => planePoint(x, y, dist), unit: dist * t, fwd: framing.camera.fwd })
  }

  function placeBackdrop() {
    const t = Math.tan((FOV / 2) * (Math.PI / 180))
    const c = framing.camera
    const D = framing.distance * BACK_FACTOR
    backdrop.position.copy(c.position).addScaledVector(c.fwd, D)
    backdrop.quaternion.copy(camera.quaternion)
    backdrop.scale.set(2 * D * t * c.aspect * 1.02, 2 * D * t * 1.02, 1)
    const oldW = backCanvas.width
    paintBackdrop(backCanvas, { horizon: layout.horizon, aspect: c.aspect })
    if (backCanvas.width !== oldW) {
      backTex.dispose()
      backTex = new THREE.CanvasTexture(backCanvas)
      backTex.colorSpace = THREE.SRGBColorSpace
      backdrop.material.map = backTex
      backdrop.material.needsUpdate = true
    } else backTex.needsUpdate = true
  }

  function placeLights() {
    const target = framing.target
    const c = framing.camera
    // Sol alto, apenas delante y del lado de la cámara: ilumina dorso, canto y palma sin quemar.
    sun.position.copy(target).add(new THREE.Vector3(0, 1.2, 0)).addScaledVector(c.right, -0.35).addScaledVector(c.fwd, -0.5)
    sun.target.position.copy(target)
    fill.position.copy(target).addScaledVector(c.fwd, -1).addScaledVector(c.up, -0.4).addScaledVector(c.right, 0.5)
    fill.target.position.copy(target)
  }

  function frameCamera() {
    const w = canvas.clientWidth || 1280
    const h = canvas.clientHeight || 720
    renderer.setSize(w, h, false)
    framing = computeFraming({ width: w, height: h, side, view, insets })
    camera.aspect = framing.aspect
    camera.position.copy(framing.camera.position)
    camera.up.copy(framing.camera.up)
    camera.lookAt(framing.camera.position.clone().add(framing.camera.fwd))
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld(true)
    mirror.scale.x = side === 'izquierda' ? -1 : 1
    setupBay() // también decide el horizonte del fondo
    placeBackdrop()
    placeLights()
    bay.group.visible = view === 'oblicua'
  }

  function setGhosts(list = []) {
    ghosts.forEach((g, i) => {
      const th = list[i]
      g.root.visible = th != null
      if (th != null) g.pose(th)
    })
  }

  function setTipPath(on, { pronation = 0, supination = 180 } = {}) {
    for (const line of tipPaths) {
      line.visible = !!on
      if (!on) continue
      const pos = line.geometry.attributes.position
      for (let i = 0; i <= 40; i++) {
        const th = pronation + ((supination - pronation) * i) / 40
        const p = poseAt(rig, th)[`dist_${line.userData.finger}`].tail
        pos.setXYZ(i, p.x, p.y, p.z)
      }
      pos.needsUpdate = true
      line.geometry.computeBoundingSphere()
    }
  }

  // theta: giro (grados de la guía). bay: { surf, travel, rising, diving } del delfín.
  function update(dt, { theta = 0, bay: b = null, frozen = false } = {}) {
    time += frozen ? 0 : dt
    lastTheta = theta
    if (arm) arm.pose(theta)
    else pieces.pose(theta)
    if (showAxis) {
      const w = poseAt(rig, theta)
      const pos = handLineGeo.attributes.position
      const a = w.mano.head
      const z = w.dist_medio.tail
      pos.setXYZ(0, a.x, a.y, a.z)
      pos.setXYZ(1, z.x, z.y, z.z)
      pos.needsUpdate = true
    }
    if (b) bay.setActive(b)
    bay.update(dt, { time })
    renderer.render(scene, camera)
  }

  const onResize = () => frameCamera()
  window.addEventListener('resize', onResize)
  frameCamera()

  return {
    update,
    resize: frameCamera,
    // Libera la escena al salir del ejercicio: geometrías, materiales, texturas y el contexto WebGL.
    dispose() {
      disposed = true
      window.removeEventListener('resize', onResize)
      disposeThree(scene, renderer)
    },
    setSide(next) {
      side = next === 'izquierda' ? 'izquierda' : 'derecha'
      frameCamera()
    },
    get side() {
      return side
    },
    setView(next) {
      view = VIEW_LABELS[next] ? next : 'oblicua'
      frameCamera()
    },
    get view() {
      return view
    },
    setInsets(next = {}) {
      const a = { top: Math.round(next.top ?? 0), bottom: Math.round(next.bottom ?? 0) }
      if (a.top === insets.top && a.bottom === insets.bottom) return
      insets = a
      frameCamera()
    },
    setBuoys({ total: n = total } = {}) {
      total = Math.max(1, Math.floor(n))
      setupBay()
    },
    reachBuoy(index, opts) {
      bay.reach(index, { instant: reduced, ...opts })
    },
    restoreBuoys(opts) {
      bay.restore(opts)
    },
    get buoyCounts() {
      return bay.counts
    },
    setReducedMotion(value) {
      reduced = !!value
      bay.setReduced(reduced)
    },
    setQuality(level) {
      renderer.setPixelRatio(level === 'liviana' ? 1 : Math.min(window.devicePixelRatio || 1, 2))
      frameCamera()
    },
    get quality() {
      return renderer.getPixelRatio() > 1 ? 'alta' : 'liviana'
    },
    characterReady,
    get arm() {
      return arm
    },
    setCharacter(kind) {
      const modeled = kind !== 'piezas' && !!arm
      if (arm) arm.model.visible = modeled
      pieces.root.visible = !modeled
    },
    setGhosts,
    setTipPath,
    setAxis(on) {
      showAxis = !!on
      axisLine.visible = showAxis
      handLine.visible = showAxis
    },
    // Datos del encuadre para revisión automática: que la mano entre en todo el giro y que nada de
    // la bahía toque el antebrazo (rectángulos en NDC).
    framingInfo() {
      const r = framing.rangeRect
      const toNdc = (p) => p.clone().project(camera)
      const boxes = view === 'oblicua'
        ? bay.boxes().map((b) => {
            const pts = [0, 1].flatMap((i) => [0, 1].flatMap((j) => [0, 1].map((k) => new THREE.Vector3(i ? b.max.x : b.min.x, j ? b.max.y : b.min.y, k ? b.max.z : b.min.z))))
            const ndc = pts.map(toNdc)
            return { minX: Math.min(...ndc.map((p) => p.x)), maxX: Math.max(...ndc.map((p) => p.x)), minY: Math.min(...ndc.map((p) => p.y)), maxY: Math.max(...ndc.map((p) => p.y)) }
          })
        : []
      const parts = [framing.fingersRect, framing.thumbRect, framing.palmRect, framing.forearmRect]
      const overlap = boxes.some((b) => parts.some((q) => b.maxX > q.minX && b.minX < q.maxX && b.maxY > q.minY && b.minY < q.maxY))
      const h = framing.handRect
      const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +v.toFixed(3)]))
      return {
        side,
        view,
        handHeight: +framing.handHeight.toFixed(3),
        handRect: round(h),
        rangeRect: round(r),
        handInside: h.minX >= -1 && h.maxX <= 1 && h.minY >= -1 && h.maxY <= 1,
        elbow: round(framing.elbow),
        bayBoxes: boxes.length,
        bayRects: boxes.map(round),
        bayOverlap: overlap,
        band: layout ? round(layout.band) : null,
        visibleBuoys: layout?.visible ?? 0,
        theta: +lastTheta.toFixed(2),
      }
    },
    modelToWorld,
  }
}
