// Escena 3D de la bufanda del zorro: una sola mano abierta con su muñeca y un tramo de antebrazo en
// primer plano (cámara fija desde arriba, centrada sobre el dorso) sobre un bosque nevado de fondo
// azul petróleo. En un rincón aparte, el zorro de «El puente de colores» espera junto a la bufanda
// que se teje con cada vuelta (forest.js); nunca toca ni tapa la mano ni la muñeca.
// Luz de invierno, suave y alta: el dorso queda nítido y bien iluminado; piel mate.
import * as THREE from 'three'
import { createRig, poseAngles, localQuaternion, poseAt, AXIS, PIVOT } from './arm.js'
import { loadArm, attachArm } from './character.js'
import { createForest } from './forest.js'
import { computeFraming, forestLayout, modelToWorld, MODEL_TO_WORLD, FOV, VIEW_LABELS } from './framing.js'
import { normalizeRange } from './clips.js'
import { disposeObject, disposeThree } from '../shared/disposeThree.js'

const BACK_FACTOR = 3.2 // el fondo pintado va bien detrás de todo
const FOREST_FACTOR = 1.7 // el rincón del zorro, detrás de la mano

// ---------- mano de piezas (respaldo si el modelo no carga, y fantasmas del papel cebolla) ----------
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
      palm.position.set(0, 0.04 - PIVOT.y, 0)
      node.add(palm)
      const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.028, 0.04, 16), material)
      wrist.scale.set(1, 1, 0.55)
      wrist.position.set(0.001, -0.015 - PIVOT.y, 0)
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
    pose(deviation) {
      const a = poseAngles(deviation)
      for (const [name, node] of Object.entries(nodes)) node.quaternion.copy(node.userData.rest).multiply(localQuaternion(a[name] ?? {}, q))
    },
  }
}

// ---------- fondo pintado: bosque nevado de noche clara, azul petróleo ----------
// Tranquilo y de poco contraste detrás de la mano: montañas nevadas lejanas, pinos a los costados y
// nieve en el suelo. Sin brillos ni destellos.
function paintBackdrop(canvas, { horizon, aspect }) {
  const H = 1024
  const W = Math.max(256, Math.round(H * aspect))
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  const hy = ((1 - horizon) / 2) * H
  const sky = ctx.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#0d3440')
  sky.addColorStop(0.55, '#16505d')
  sky.addColorStop(1, '#0f3e4a')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, W, H)
  let seed = 7
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  // montañas lejanas con nieve en las cumbres
  const ridge = (base, amp, color, snowColor, n) => {
    const pts = []
    for (let i = 0; i <= n; i++) {
      const x = (W * i) / n
      const y = base - amp * (0.35 + 0.65 * Math.abs(Math.sin(i * 1.7 + rand() * 0.6)))
      pts.push([x, y])
    }
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, H)
    for (const [x, y] of pts) ctx.lineTo(x, y)
    ctx.lineTo(W, H)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = snowColor
    for (let i = 1; i < pts.length - 1; i++) {
      const [x, y] = pts[i]
      if (y > pts[i - 1][1] || y > pts[i + 1][1]) continue
      const dl = (pts[i - 1][0] - x) * 0.32
      const dr = (pts[i + 1][0] - x) * 0.32
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + dl, y + (pts[i - 1][1] - y) * 0.32)
      ctx.lineTo(x + dl * 0.4, y + (pts[i - 1][1] - y) * 0.22)
      ctx.lineTo(x, y + (Math.min(pts[i - 1][1], pts[i + 1][1]) - y) * 0.27)
      ctx.lineTo(x + dr * 0.4, y + (pts[i + 1][1] - y) * 0.22)
      ctx.lineTo(x + dr, y + (pts[i + 1][1] - y) * 0.32)
      ctx.closePath()
      ctx.fill()
    }
  }
  ridge(hy, H * 0.2, '#2a6170', 'rgba(226,240,244,0.85)', Math.max(6, Math.round(W / 140)))
  ridge(hy + H * 0.04, H * 0.11, '#1f5361', 'rgba(214,232,238,0.7)', Math.max(8, Math.round(W / 110)))
  // suelo nevado, apenas más claro, y pinos oscuros
  const ground = ctx.createLinearGradient(0, hy, 0, H)
  ground.addColorStop(0, '#4f7f8c')
  ground.addColorStop(1, '#2d5f6d')
  ctx.fillStyle = ground
  ctx.beginPath()
  ctx.moveTo(0, hy + H * 0.05)
  for (let i = 0; i <= 20; i++) ctx.lineTo((W * i) / 20, hy + H * 0.05 + Math.sin(i * 0.9) * H * 0.012)
  ctx.lineTo(W, H)
  ctx.lineTo(0, H)
  ctx.closePath()
  ctx.fill()
  const pine = (x, base, h, color) => {
    ctx.fillStyle = color
    for (let k = 0; k < 4; k++) {
      const y0 = base - h * (k / 4)
      const w = h * 0.36 * (1 - k * 0.2)
      ctx.beginPath()
      ctx.moveTo(x - w, y0)
      ctx.lineTo(x, y0 - h * 0.38)
      ctx.lineTo(x + w, y0)
      ctx.closePath()
      ctx.fill()
    }
    ctx.fillStyle = 'rgba(230,242,246,0.55)'
    for (let k = 0; k < 4; k++) {
      const y0 = base - h * (k / 4) - h * 0.3
      ctx.beginPath()
      ctx.moveTo(x - h * 0.05, y0 + h * 0.04)
      ctx.lineTo(x, y0 - h * 0.06)
      ctx.lineTo(x + h * 0.05, y0 + h * 0.04)
      ctx.closePath()
      ctx.fill()
    }
  }
  for (let i = 0; i < Math.max(8, Math.round(W / 70)); i++) {
    const edge = rand() < 0.5 ? rand() * 0.22 : 0.78 + rand() * 0.22
    const base = hy + H * (0.08 + rand() * 0.5)
    pine(edge * W, base, H * (0.12 + 0.18 * ((base - hy) / H)), rand() < 0.5 ? '#0c3038' : '#103a43')
  }
  // copos fijos, muy suaves
  ctx.fillStyle = 'rgba(255,255,255,0.22)'
  for (let i = 0; i < Math.round(W / 6); i++) {
    ctx.beginPath()
    ctx.arc(rand() * W, rand() * H, 0.8 + rand() * 1.4, 0, Math.PI * 2)
    ctx.fill()
  }
}

// Mano de apoyo (solo en la preparación, si la terapista la indica): la otra mano, con la palma hacia
// arriba y los dedos apenas cerrados, quieta por debajo del antebrazo y antes de la muñeca. No
// empuja ni toca la mano activa y desaparece durante las vueltas.
const SUPPORT_CURL = { prox: 38, medi: 42, dist: 18 }
function supportPose(arm) {
  const q = new THREE.Quaternion()
  for (const [name, bone] of Object.entries(arm.bones)) {
    bone.userData.rest ??= bone.quaternion.clone()
    const seg = name.split('_')[0]
    const finger = name.split('_')[1]
    let a = {}
    if (finger && finger !== 'pulgar' && SUPPORT_CURL[seg]) a = { flex: SUPPORT_CURL[seg] }
    if (finger === 'pulgar' && seg !== 'meta') a = { flex: 15 }
    bone.quaternion.copy(bone.userData.rest).multiply(localQuaternion(a, q))
  }
}

export function createStage(canvas, { characterUrl } = {}) {
  let disposed = false
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x16505d)
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.02, 30)

  // Luz de invierno: cielo frío arriba, rebote de nieve abajo, una luz principal alta (apenas del
  // lado del pulgar y desde los dedos) y un relleno cálido suave. Sin sombras.
  const hemi = new THREE.HemisphereLight(0xe6f2ff, 0x5d8794, 1.0)
  scene.add(hemi)
  const sun = new THREE.DirectionalLight(0xfff4e6, 2.1)
  scene.add(sun)
  scene.add(sun.target)
  const fill = new THREE.DirectionalLight(0xffd9b8, 0.45)
  scene.add(fill)
  scene.add(fill.target)

  const backCanvas = document.createElement('canvas')
  let backTex = new THREE.CanvasTexture(backCanvas)
  backTex.colorSpace = THREE.SRGBColorSpace
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: backTex, depthWrite: false, toneMapped: false }))
  backdrop.renderOrder = -10
  scene.add(backdrop)

  // Mano: modelo de Blender (o piezas). armRoot lleva el modelo al mundo; mirror lo espeja.
  const armRoot = new THREE.Group()
  armRoot.name = 'muneca_raiz'
  armRoot.matrixAutoUpdate = false
  armRoot.matrix.copy(MODEL_TO_WORLD)
  scene.add(armRoot)
  const mirror = new THREE.Group()
  armRoot.add(mirror)
  const pieceMat = new THREE.MeshStandardMaterial({ color: 0xd29b78, roughness: 0.75 })
  const pieces = buildPieceArm(pieceMat)
  mirror.add(pieces.root)
  let arm = null

  // Mano de apoyo: la misma malla, cargada aparte, cruzada por debajo del antebrazo.
  const supportOuter = new THREE.Group() // espeja todo para la muñeca izquierda
  scene.add(supportOuter)
  const supportRoot = new THREE.Group()
  supportRoot.matrixAutoUpdate = false
  // Modelo → mundo: los dedos (Y) en diagonal, hacia el costado y hacia la mano activa; el dorso (Z)
  // hacia abajo (palma arriba, sosteniendo). La palma queda debajo del antebrazo activo, antes de la
  // muñeca, y el brazo de apoyo sale en diagonal por el borde de abajo (no cruza la pantalla).
  const supDir = new THREE.Vector3(1, 0, -0.9).normalize()
  const supX = new THREE.Vector3().crossVectors(supDir, new THREE.Vector3(0, -1, 0))
  const supOrigin = new THREE.Vector3(0, -0.05, 0.085).addScaledVector(supDir, -0.045)
  supportRoot.matrix.makeBasis(supX, supDir, new THREE.Vector3(0, -1, 0)).setPosition(supOrigin)
  supportOuter.add(supportRoot)
  const supportMirror = new THREE.Group()
  supportRoot.add(supportMirror)
  let supportArm = null
  let supportWanted = false

  // La mano de apoyo se carga solo la primera vez que se pide (el plan de Rehabita hoy no la usa).
  let supportLoading = false
  function loadSupport() {
    if (supportLoading || disposed) return
    supportLoading = true
    loadArm(characterUrl)
      .then((g2) => {
        if (disposed) {
          disposeObject(g2.scene)
          return
        }
        supportArm = attachArm(g2)
        supportPose(supportArm)
        supportMirror.add(supportArm.model)
        supportArm.model.visible = supportWanted
      })
      .catch((err) => console.warn('No se pudo cargar la mano de apoyo.', err))
  }

  const characterReady = loadArm(characterUrl)
    .then((gltf) => {
      if (disposed) {
        disposeObject(gltf.scene)
        return false
      }
      arm = attachArm(gltf)
      mirror.add(arm.model)
      pieces.root.visible = false
      if (supportWanted) loadSupport()
      return true
    })
    .catch((err) => {
      console.warn('No se pudo cargar la mano modelada; se usan piezas.', err)
      return false
    })

  // Papel cebolla: manos fantasma en desviaciones fijas (revisión de la terapista).
  const ghostMat = new THREE.MeshBasicMaterial({ color: 0xfff6e0, transparent: true, opacity: 0.25, depthWrite: false })
  const ghosts = [0, 1, 2, 3].map(() => {
    const g = buildPieceArm(ghostMat)
    g.root.visible = false
    mirror.add(g.root)
    return g
  })
  // Arco de la punta del medio y del pulgar en el recorrido acordado.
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
  // Referencias opcionales: el eje del antebrazo (fijo) y el eje largo de la mano (se mueve con
  // ella). El ángulo entre las dos es el vaivén; si el antebrazo se corriera, la línea fija lo mostraría.
  const axisDir = AXIS.wrist.clone().sub(AXIS.elbow).normalize()
  const axisLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([AXIS.wrist.clone().addScaledVector(axisDir, -0.16), PIVOT.clone().addScaledVector(axisDir, 0.2)]),
    new THREE.LineDashedMaterial({ color: 0xff4fa3, dashSize: 0.01, gapSize: 0.007, depthTest: false, transparent: true }),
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

  const forest = createForest()
  scene.add(forest.group)

  let side = 'derecha'
  let view = 'dorsal'
  let insets = { top: 0, bottom: 0 }
  let range = normalizeRange()
  let framing = null
  let layout = null
  let total = 1
  let reduced = false
  let time = 0
  let lastDeviation = 0
  let showAxis = false

  function planePoint(x, y, dist) {
    const t = Math.tan((FOV / 2) * (Math.PI / 180))
    const c = framing.camera
    return c.position.clone().addScaledVector(c.fwd, dist).addScaledVector(c.right, x * dist * t * c.aspect).addScaledVector(c.up, y * dist * t)
  }

  function setupForest() {
    layout = forestLayout(framing, { total })
    forest.group.visible = !!layout
    if (!layout) return
    const dist = framing.distance * FOREST_FACTOR
    const t = Math.tan((FOV / 2) * (Math.PI / 180))
    forest.setup({ total, layout, toWorld: (x, y) => planePoint(x, y, dist), unit: dist * t, aspect: framing.aspect, cameraQuaternion: camera.quaternion, side })
  }

  function placeBackdrop() {
    const t = Math.tan((FOV / 2) * (Math.PI / 180))
    const c = framing.camera
    const D = framing.distance * BACK_FACTOR
    backdrop.position.copy(c.position).addScaledVector(c.fwd, D)
    backdrop.quaternion.copy(camera.quaternion)
    backdrop.scale.set(2 * D * t * c.aspect * 1.02, 2 * D * t * 1.02, 1)
    const oldW = backCanvas.width
    paintBackdrop(backCanvas, { horizon: layout?.horizon ?? 0.3, aspect: c.aspect })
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
    // Luz alta, apenas del lado del pulgar y desde los dedos: marca nudillos y tendones sin quemar.
    const thumbSide = side === 'izquierda' ? 1 : -1
    sun.position.copy(target).add(new THREE.Vector3(0.35 * thumbSide, 1.2, -0.45))
    sun.target.position.copy(target)
    fill.position.copy(target).add(new THREE.Vector3(-0.6 * thumbSide, 0.5, 0.6))
    fill.target.position.copy(target)
  }

  function frameCamera() {
    if (disposed) return
    const w = canvas.clientWidth || 1280
    const h = canvas.clientHeight || 720
    renderer.setSize(w, h, false)
    framing = computeFraming({ width: w, height: h, side, view, insets, range })
    camera.aspect = framing.aspect
    camera.position.copy(framing.camera.position)
    camera.up.copy(framing.camera.up)
    camera.lookAt(framing.camera.position.clone().add(framing.camera.fwd))
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld(true)
    mirror.scale.x = side === 'izquierda' ? -1 : 1
    supportOuter.scale.x = side === 'izquierda' ? -1 : 1
    // La mano de apoyo es la contraria: izquierda para la muñeca derecha (espejada) y al revés.
    supportMirror.scale.x = side === 'izquierda' ? 1 : -1
    setupForest() // también decide el horizonte del fondo
    placeBackdrop()
    placeLights()
    // Cambiar el tamaño borra el lienzo: se vuelve a dibujar enseguida, así nunca queda vacío
    // aunque el bucle esté quieto (pestaña en segundo plano o reloj manual de las pruebas).
    renderer.render(scene, camera)
  }

  function setGhosts(list = []) {
    ghosts.forEach((g, i) => {
      const d = list[i]
      g.root.visible = d != null
      if (d != null) g.pose(d)
    })
  }

  function setTipPath(on, r = range) {
    const { radial, ulnar } = normalizeRange(r)
    for (const line of tipPaths) {
      line.visible = !!on
      if (!on) continue
      const pos = line.geometry.attributes.position
      for (let i = 0; i <= 40; i++) {
        const d = -radial + ((radial + ulnar) * i) / 40
        const p = poseAt(rig, d)[`dist_${line.userData.finger}`].tail
        pos.setXYZ(i, p.x, p.y, p.z)
      }
      pos.needsUpdate = true
      line.geometry.computeBoundingSphere()
    }
  }

  // deviation: desviación (grados de la guía, + hacia el meñique). thread: { lay, active } del hilo.
  function update(dt, { deviation = 0, thread = null, frozen = false } = {}) {
    time += frozen ? 0 : dt
    lastDeviation = deviation
    if (arm) arm.pose(deviation)
    else pieces.pose(deviation)
    if (showAxis) {
      const w = poseAt(rig, deviation)
      const pos = handLineGeo.attributes.position
      const a = PIVOT
      const z = w.dist_medio.tail
      pos.setXYZ(0, a.x, a.y, a.z)
      pos.setXYZ(1, z.x, z.y, z.z)
      pos.needsUpdate = true
    }
    if (thread) forest.setThread(thread)
    forest.update(frozen ? 0 : dt, { time })
    renderer.render(scene, camera)
  }

  const onResize = () => frameCamera()
  window.addEventListener('resize', onResize)
  frameCamera()

  return {
    // Libera la escena al salir del ejercicio: geometrías, materiales, texturas y el contexto WebGL.
    dispose() {
      disposed = true
      window.removeEventListener('resize', onResize)
      disposeThree(scene, renderer)
    },
    update,
    resize: frameCamera,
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
    setRows({ total: n = total } = {}) {
      total = Math.max(1, Math.floor(n))
      setupForest()
    },
    knitRow(index, opts) {
      forest.knit(index, { instant: reduced, ...opts })
    },
    restoreRows(opts) {
      forest.restore(opts)
    },
    setResting(on) {
      forest.setResting(on)
    },
    celebrate() {
      forest.celebrate()
    },
    setPalette(name) {
      forest.setPalette(name)
    },
    get rowCounts() {
      return forest.counts
    },
    // Mano de apoyo: visible solo cuando se pide (preparación con apoyo de la otra mano).
    setSupport(on) {
      supportWanted = !!on
      if (supportWanted && arm) loadSupport()
      if (supportArm) supportArm.model.visible = supportWanted
    },
    get supportVisible() {
      return !!supportArm && supportArm.model.visible
    },
    setReducedMotion(value) {
      reduced = !!value
      forest.setReduced(reduced)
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
    // Datos del encuadre para revisión automática: que la mano y la muñeca entren en todo el
    // recorrido, que el codo quede afuera y que nada del rincón del zorro toque la mano (NDC).
    framingInfo() {
      const toNdc = (p) => p.clone().project(camera)
      const boxes = layout
        ? forest.boxes().map((b) => {
            const pts = [0, 1].flatMap((i) => [0, 1].flatMap((j) => [0, 1].map((k) => new THREE.Vector3(i ? b.max.x : b.min.x, j ? b.max.y : b.min.y, k ? b.max.z : b.min.z))))
            const ndc = pts.map(toNdc)
            return { minX: Math.min(...ndc.map((p) => p.x)), maxX: Math.max(...ndc.map((p) => p.x)), minY: Math.min(...ndc.map((p) => p.y)), maxY: Math.max(...ndc.map((p) => p.y)) }
          })
        : []
      const parts = [framing.fingersRect, framing.thumbRect, framing.palmRect, framing.wristRect, framing.forearmRect]
      const overlap = boxes.some((b) => parts.some((q) => b.maxX > q.minX && b.minX < q.maxX && b.maxY > q.minY && b.minY < q.maxY))
      const h = framing.handRect
      const wr = framing.wristRect
      const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, +v.toFixed(3)]))
      return {
        side,
        view,
        handHeight: +framing.handHeight.toFixed(3),
        handRect: round(h),
        wristRect: round(wr),
        handInside: h.minX >= -1 && h.maxX <= 1 && h.minY >= -1 && h.maxY <= 1,
        wristInside: wr.minY >= -1 && wr.maxY <= 1 && wr.minX >= -1 && wr.maxX <= 1,
        elbow: round(framing.elbow),
        corner: framing.corner?.kind ?? null,
        cornerRect: framing.corner ? { x0: +framing.corner.x0.toFixed(3), x1: +framing.corner.x1.toFixed(3), y0: +framing.corner.y0.toFixed(3), y1: +framing.corner.y1.toFixed(3) } : null,
        forestBoxes: boxes.length,
        forestOverlap: overlap,
        rows: forest.counts,
        deviation: +lastDeviation.toFixed(2),
      }
    },
    modelToWorld,
  }
}
