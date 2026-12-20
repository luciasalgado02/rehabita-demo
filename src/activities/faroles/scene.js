// Escena 3D de la noche de los faroles: una sola mano articulada (vista dorsal oblicua, la muñeca
// apenas visible) delante de un lago al anochecer, con fondo azul petróleo. Cada vuelta completa
// enciende un farol de papel a un costado; los faroles nunca tocan ni tapan la mano (framing.js les
// reserva la zona libre) y se reflejan en el lago. La cámara es fija para todo el recorrido.
// Luz: suave sobre el dorso, contraluz cálido del lado de los faroles. Piel mate.
import * as THREE from 'three'
import { createRig, poseAngles, localQuaternion, poseAt } from './hand.js'
import { loadHand, attachHand } from './character.js'
import { createLanterns } from './lanterns.js'
import { computeFraming, lanternLayout, stripPoints, FOV, VIEW_LABELS } from './framing.js'
import { disposeObject, disposeThree } from '../shared/disposeThree.js'

const BACK_DISTANCE = 4 // fondo pintado (cielo, cerros y lago), siempre detrás de todo
const LANTERN_BEHIND = 0.1 // los faroles van apenas detrás del plano de la mano

// ---------- mano de piezas (respaldo si el modelo no carga, y fantasmas del papel cebolla) ----------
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
    if (b.name === 'mano') {
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.1, 0.026, 2, 2, 1), material)
      palm.position.set(0, 0.04, 0)
      node.add(palm)
      const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.03, 0.08, 16), material)
      wrist.position.set(0, -0.04, 0)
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
    pose(o) {
      const a = poseAngles(o)
      for (const [name, node] of Object.entries(nodes)) node.quaternion.copy(node.userData.rest).multiply(localQuaternion(a[name] ?? {}, q))
    },
  }
}

// ---------- fondo pintado: cielo de anochecer, estrellas, cerros y lago ----------
function paintBackdrop(canvas, { horizon, aspect }) {
  const H = 1024
  const W = Math.max(256, Math.round(H * aspect))
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  const hy = ((1 - horizon) / 2) * H // horizonte en píxeles (NDC → canvas)
  const sky = ctx.createLinearGradient(0, 0, 0, hy)
  sky.addColorStop(0, '#071b26')
  sky.addColorStop(0.55, '#0d3140')
  sky.addColorStop(1, '#1d5566')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, W, hy)
  // estrellas fijas (sin animación)
  let seed = 7
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  for (let i = 0; i < Math.round(W * 0.14); i++) {
    const x = rand() * W
    const y = rand() * hy * 0.8
    const r = rand() < 0.08 ? 1.6 : 0.8
    ctx.fillStyle = `rgba(230,240,255,${(0.25 + 0.5 * rand()).toFixed(2)})`
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  // cerros en dos planos
  for (const [amp, base, color, f] of [[0.09, 0.012, '#123a47', 0.0021], [0.05, 0.0, '#0b2b36', 0.0037]]) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, hy)
    for (let x = 0; x <= W; x += 8) {
      const k = x / W
      const y = hy - H * (base + amp * (0.55 + 0.25 * Math.sin(x * f + 1.3) + 0.15 * Math.sin(x * f * 2.7 + 0.4)) * (0.6 + 0.4 * Math.sin(k * Math.PI)))
      ctx.lineTo(x, y)
    }
    ctx.lineTo(W, hy)
    ctx.closePath()
    ctx.fill()
  }
  // lago
  const lake = ctx.createLinearGradient(0, hy, 0, H)
  lake.addColorStop(0, '#174a59')
  lake.addColorStop(0.25, '#0e3442')
  lake.addColorStop(1, '#06151d')
  ctx.fillStyle = lake
  ctx.fillRect(0, hy, W, H - hy)
  // ondas horizontales tenues y reflejo del cielo en la orilla lejana
  for (let y = hy + 4; y < H; y += 6 + (y - hy) * 0.04) {
    ctx.fillStyle = `rgba(160,210,225,${(0.05 * (1 - (y - hy) / (H - hy))).toFixed(3)})`
    ctx.fillRect(0, y, W, 1.2)
  }
  ctx.fillStyle = 'rgba(190,230,240,0.12)'
  ctx.fillRect(0, hy - 1, W, 2)
}

export function createStage(canvas, { characterUrl } = {}) {
  let disposed = false
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x0b2733)
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.02, 20)

  // Luz suave sobre el dorso (desde la cámara, apenas arriba), relleno frío del cielo y contraluz
  // cálido del lado de los faroles. Sin sombras: la mano está sola en el aire.
  const hemi = new THREE.HemisphereLight(0xa9cbdc, 0x1a2c33, 0.55)
  scene.add(hemi)
  const key = new THREE.DirectionalLight(0xfff1e4, 2.1)
  scene.add(key)
  scene.add(key.target)
  const fill = new THREE.DirectionalLight(0x8fb8cc, 0.3)
  scene.add(fill)
  scene.add(fill.target)
  const rim = new THREE.DirectionalLight(0xffa55c, 1.5)
  scene.add(rim)
  scene.add(rim.target)
  const lanternLight = new THREE.PointLight(0xffb060, 0, 0.9, 2)
  scene.add(lanternLight)

  // Fondo pintado: un plano que llena la vista, a distancia fija detrás de la mano.
  const backCanvas = document.createElement('canvas')
  let backTex = new THREE.CanvasTexture(backCanvas)
  backTex.colorSpace = THREE.SRGBColorSpace
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: backTex, depthWrite: false, toneMapped: false }))
  backdrop.renderOrder = -10
  scene.add(backdrop)

  // Mano: modelo de Blender (o piezas de respaldo). Se espeja en X para la mano izquierda.
  const handRoot = new THREE.Group()
  handRoot.name = 'mano_raiz'
  scene.add(handRoot)
  const pieceMat = new THREE.MeshStandardMaterial({ color: 0xd29b78, roughness: 0.75 })
  const pieces = buildPieceHand(pieceMat)
  handRoot.add(pieces.root)
  let hand = null
  const characterReady = loadHand(characterUrl)
    .then((gltf) => {
      if (disposed) {
        disposeObject(gltf.scene)
        return false
      }
      hand = attachHand(gltf)
      handRoot.add(hand.model)
      pieces.root.visible = false
      return true
    })
    .catch((err) => {
      console.warn('No se pudo cargar la mano modelada; se usan piezas.', err)
      return false
    })

  // Papel cebolla: manos fantasma en aperturas fijas (revisión de la terapista).
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.22, depthWrite: false })
  const ghosts = [0, 1, 2, 3].map(() => {
    const g = buildPieceHand(ghostMat)
    g.root.visible = false
    handRoot.add(g.root)
    return g
  })
  // Trayectoria de las cinco yemas en el recorrido configurado.
  const tipPaths = ['indice', 'medio', 'anular', 'menique', 'pulgar'].map((f) => {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(3 * 41), 3))
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: f === 'pulgar' ? 0xffd27a : 0x9fe3ff, transparent: true, opacity: 0.9, depthTest: false }))
    line.renderOrder = 5
    line.visible = false
    line.userData.finger = f
    handRoot.add(line)
    return line
  })

  const lanterns = createLanterns()
  scene.add(lanterns.group)
  scene.add(lanterns.water)

  let side = 'derecha'
  let view = 'dorsal'
  let insets = { top: 0, bottom: 0 }
  let framing = null
  let layout = null
  let total = 1
  let color = 'ambar'
  let reduced = false
  let time = 0
  let lastOpenness = 0

  function planePoint(x, y, dist) {
    const t = Math.tan((FOV / 2) * (Math.PI / 180))
    const c = framing.camera
    return c.position.clone().addScaledVector(c.fwd, dist).addScaledVector(c.right, x * dist * t * c.aspect).addScaledVector(c.up, y * dist * t)
  }

  function buildSlots() {
    layout = lanternLayout(framing, { total })
    const dist = framing.distance + LANTERN_BEHIND
    const t = Math.tan((FOV / 2) * (Math.PI / 180))
    const unit = dist * t // mundo por unidad de NDC vertical
    const lanternsSlots = layout.slots.map((s) => {
      const size = (s.h * unit) / 1.95 // el farol con hilo y borla mide ~1,95 unidades de alto
      const position = planePoint(s.x, s.y, dist)
      // Reflejo en el lago, debajo del farol: franja vertical que baja desde el horizonte (o
      // desde la borla si el farol está por debajo del horizonte).
      const top = Math.min(layout.horizon - 0.01, s.y - s.h / 2)
      const bottomNdc = Math.max(-1, top - 0.45)
      const backUnit = BACK_DISTANCE * t
      return {
        position,
        size,
        reflection: {
          position: planePoint(s.x, top, BACK_DISTANCE - 0.05),
          width: s.h * 0.5 * backUnit,
          height: (top - bottomNdc) * backUnit,
        },
      }
    })
    const points = stripPoints(layout.strip, total).map((p) => planePoint(p.x, p.y, dist))
    return { lanterns: lanternsSlots, strip: layout.strip ? { points, size: layout.strip.dot * unit } : null, capacity: layout.capacity }
  }

  function placeBackdrop() {
    const t = Math.tan((FOV / 2) * (Math.PI / 180))
    const c = framing.camera
    backdrop.position.copy(c.position).addScaledVector(c.fwd, BACK_DISTANCE)
    backdrop.quaternion.copy(camera.quaternion)
    backdrop.scale.set(2 * BACK_DISTANCE * t * c.aspect * 1.02, 2 * BACK_DISTANCE * t * 1.02, 1)
    const oldW = backCanvas.width
    paintBackdrop(backCanvas, { horizon: layout.horizon, aspect: c.aspect })
    if (backCanvas.width !== oldW) {
      // WebGL reserva la textura con su tamaño: si cambia (otra proporción), se crea una nueva.
      backTex.dispose()
      backTex = new THREE.CanvasTexture(backCanvas)
      backTex.colorSpace = THREE.SRGBColorSpace
      backdrop.material.map = backTex
      backdrop.material.needsUpdate = true
    } else backTex.needsUpdate = true
  }

  function placeLights() {
    const c = framing.camera
    const target = framing.target
    const sign = framing.sign
    // Luz principal sobre el dorso: por delante, bien arriba y del lado del pulgar (modela nudillos
    // y tendones en lugar de aplanar la piel).
    key.position.copy(target).addScaledVector(c.fwd, -0.45).addScaledVector(c.up, 0.6).addScaledVector(c.right, -0.4 * sign)
    key.target.position.copy(target)
    fill.position.copy(target).addScaledVector(c.right, -1 * sign).addScaledVector(c.up, -0.2)
    fill.target.position.copy(target)
    // Contraluz cálido: desde atrás, del lado de los faroles.
    rim.position.copy(target).addScaledVector(c.right, 0.9 * sign).addScaledVector(c.fwd, 0.8).addScaledVector(c.up, 0.25)
    rim.target.position.copy(target)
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
    handRoot.scale.x = side === 'izquierda' ? -1 : 1
    const slots = buildSlots() // también decide el horizonte del fondo
    placeBackdrop()
    placeLights()
    lanterns.setup({ total, color, slots })
    lanterns.group.visible = view === 'dorsal'
    lanterns.water.visible = view === 'dorsal'
  }

  function setGhosts(list = []) {
    ghosts.forEach((g, i) => {
      const o = list[i]
      g.root.visible = o != null
      if (o != null) g.pose(o)
    })
  }

  function setTipPath(on, { start = 0, open = 1 } = {}) {
    const rig = createRig()
    for (const line of tipPaths) {
      line.visible = !!on
      if (!on) continue
      const pos = line.geometry.attributes.position
      for (let i = 0; i <= 40; i++) {
        const o = start + ((open - start) * i) / 40
        const p = poseAt(rig, o)[`dist_${line.userData.finger}`].tail
        pos.setXYZ(i, p.x, p.y, p.z)
      }
      pos.needsUpdate = true
      line.geometry.computeBoundingSphere()
    }
  }

  // o: apertura de la mano (0 puño suave, 1 mano abierta). fill: {unfold, reflection} del farol activo.
  function update(dt, { s = 0, fill: f = null, frozen = false } = {}) {
    time += frozen ? 0 : dt
    lastOpenness = s
    if (hand) hand.pose(s)
    else pieces.pose(s)
    // Capa viva mínima: la mano se mece apenas desde la muñeca (≤ 0,4°). Nada con movimiento reducido.
    const idle = reduced || frozen ? 0 : 1
    handRoot.rotation.set(0.004 * idle * Math.sin(time * 0.7), 0.006 * idle * Math.sin(time * 0.45 + 1), 0.003 * idle * Math.sin(time * 0.6 + 2))
    if (f) lanterns.setActive(f)
    lanterns.update(dt, { reduced, time })
    // El contraluz se entibia con cada farol encendido; una luz puntual sigue al último encendido.
    const c = lanterns.counts
    rim.intensity = 1.3 + 0.9 * Math.min(1, c.lit / 6)
    const glow = lanterns.glowPoint()
    lanternLight.intensity = c.lit && glow ? 0.25 : 0
    if (glow) lanternLight.position.copy(glow)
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
      lanterns.dispose()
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
      view = VIEW_LABELS[next] ? next : 'dorsal'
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
    setLanterns({ total: n = total, color: col = color } = {}) {
      total = Math.max(1, Math.floor(n))
      color = col
      lanterns.setup({ total, color, slots: buildSlots() })
    },
    setLanternColor(col) {
      color = col
      lanterns.setColor(col)
    },
    lightLantern(index, opts) {
      lanterns.light(index, { instant: reduced, ...opts })
    },
    restoreLanterns(opts) {
      lanterns.restore(opts)
    },
    get lanternCounts() {
      return { ...lanterns.counts, layout: layout?.kind, active: lanterns.activeState }
    },
    setReducedMotion(value) {
      reduced = !!value
    },
    setQuality(level) {
      renderer.setPixelRatio(level === 'liviana' ? 1 : Math.min(window.devicePixelRatio || 1, 2))
      frameCamera()
    },
    get quality() {
      return renderer.getPixelRatio() > 1 ? 'alta' : 'liviana'
    },
    characterReady,
    get hand() {
      return hand
    },
    setCharacter(kind) {
      const modeled = kind !== 'piezas' && !!hand
      if (hand) hand.model.visible = modeled
      pieces.root.visible = !modeled
    },
    setGhosts,
    setTipPath,
    // Datos del encuadre para revisión automática: alto de la mano abierta, que todas las puntas
    // entren en pantalla y que ningún farol toque la mano (rectángulos en NDC).
    framingInfo() {
      const r = framing.rangeRect
      const toNdc = (p) => p.clone().project(camera)
      const boxes = lanterns.boxes().map((b) => {
        const pts = [0, 1].flatMap((i) => [0, 1].flatMap((j) => [0, 1].map((k) => new THREE.Vector3(i ? b.max.x : b.min.x, j ? b.max.y : b.min.y, k ? b.max.z : b.min.z))))
        const ndc = pts.map(toNdc)
        return { minX: Math.min(...ndc.map((p) => p.x)), maxX: Math.max(...ndc.map((p) => p.x)), minY: Math.min(...ndc.map((p) => p.y)), maxY: Math.max(...ndc.map((p) => p.y)) }
      })
      // Contra dedos, pulgar y palma por separado (todo el recorrido): en pantallas angostas el farol
      // va en la esquina, arriba del pulgar y al costado del índice, dentro del rectángulo total.
      const parts = [framing.fingersRect, framing.thumbRect, framing.palmRect]
      const overlap = boxes.some((b) => parts.some((q) => b.maxX > q.minX && b.minX < q.maxX && b.maxY > q.minY && b.minY < q.maxY))
      return {
        side,
        view,
        openHeight: +framing.openHeight.toFixed(3),
        rangeRect: Object.fromEntries(Object.entries(r).map(([k, v]) => [k, +v.toFixed(3)])),
        tipsInside: r.minX >= -1 && r.maxX <= 1 && r.minY >= -1 && r.maxY <= 1,
        lanternBoxes: boxes.length,
        lanternOverlap: overlap,
        layout: layout.kind,
        capacity: layout.capacity,
        openness: +lastOpenness.toFixed(3),
      }
    },
  }
}
