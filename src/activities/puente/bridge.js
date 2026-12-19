// El puente de colores: río, puente por tramos, zorro y refugio. Todo vive en un «diorama» que
// la escena ubica en la franja de abajo, delante de los pies y lejos del arco de las manos.
// Coordenadas locales del diorama: el puente cruza el río de izquierda a derecha (x de -0,95 a
// 0,95) en z = 0; el río baja del bosque por la izquierda y corre hacia la cámara.
// No depende del archivo de movimiento: solo escucha «ciclo completo» (pintar un tramo) y el
// avance de la fase (brillo del tramo que viene).
import * as THREE from 'three'
import { seeded } from '../shared/environment.js'

export const HALF = 0.95 // medio largo del puente
const BASE = 0.1 // altura del tablero en los extremos (sobre los estribos de piedra)
const ARCH = 0.2 // cuánto sube el arco en el centro
const DECK_DEPTH = 0.36
export const START_X = -1.22 // el zorro espera en la orilla de enfrente (izquierda de la pantalla)
export const HOME_X = 1.24 // frente a la puerta del refugio (derecha de la pantalla)
// Medio ancho de lo importante (cola del zorro a la izquierda, refugio a la derecha) y su centro:
// la escena achica el diorama para que esto entre siempre a lo ancho de la pantalla.
export const EXTENT = { half: 1.6, center: 0.18 }
export const SEGMENT_LIMIT = 12 // más tramos que esto: el puente se pinta como una barra continua
const FOX_SPEED = 0.42 // m/s (a escala del diorama)

// Siete colores con luminosidad escalonada (se distinguen también en escala de grises, y los
// tramos sin pintar son translúcidos: la diferencia no depende solo del color).
export const RAINBOW = ['#d8433a', '#ee7d22', '#f4c936', '#58ad4c', '#2f8fcf', '#3b4aa0', '#8a55b0']
const UNPAINTED = new THREE.Color('#e4edf2')

function smooth(x) {
  const t = Math.min(Math.max(x, 0), 1)
  return t * t * t * (t * (t * 6 - 15) + 10)
}
export function deckY(x) {
  const u = Math.min(Math.abs(x) / HALF, 1)
  return BASE + ARCH * (1 - u * u)
}
// Altura del camino del zorro: orilla, estribo, arco del puente, estribo, orilla.
export function pathY(x) {
  const ax = Math.abs(x)
  if (ax <= HALF) return deckY(x) + 0.033
  if (ax <= HALF + 0.12) return BASE + 0.018
  if (ax <= HALF + 0.3) return (BASE + 0.018) * (1 - smooth((ax - HALF - 0.12) / 0.18))
  return 0
}
function rainbowAt(t) {
  const n = RAINBOW.length - 1
  const x = Math.min(Math.max(t, 0), 1) * n
  const i = Math.min(Math.floor(x), n - 1)
  return new THREE.Color(RAINBOW[i]).lerp(new THREE.Color(RAINBOW[i + 1]), x - i)
}

// ---------- río ----------
export const RIVER_POINTS = [
  [-9, -5.5], [-3.4, -2.3], [-0.75, -0.95], [0, 0], [0.22, 1.05], [0.36, 2.7], [0.5, 4.6],
].map(([x, z]) => new THREE.Vector3(x, 0, z))
export const RIVER_HALF_WIDTH = 0.42
const riverCurve = new THREE.CatmullRomCurve3(RIVER_POINTS)
const RIVER_SAMPLES = riverCurve.getSpacedPoints(160)
// Distancia (local) de un punto al eje del río: para no poner pasto ni árboles en el agua.
export function riverDistance(x, z) {
  let best = Infinity
  for (let i = 0; i < RIVER_SAMPLES.length - 1; i++) {
    const a = RIVER_SAMPLES[i]
    const b = RIVER_SAMPLES[i + 1]
    const abx = b.x - a.x
    const abz = b.z - a.z
    const t = Math.min(Math.max(((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz), 0), 1)
    best = Math.min(best, Math.hypot(x - a.x - abx * t, z - a.z - abz * t))
  }
  return best
}

function ribbonGeometry(halfWidth, y, widen = 0) {
  const n = RIVER_SAMPLES.length
  const pos = []
  const uv = []
  const idx = []
  let length = 0
  for (let i = 0; i < n; i++) {
    const p = RIVER_SAMPLES[i]
    const t = riverCurve.getTangentAt(i / (n - 1))
    const nx = -t.z
    const nz = t.x
    if (i) length += p.distanceTo(RIVER_SAMPLES[i - 1])
    // Más angosto lejos (arroyo del bosque), más ancho cerca de la cámara.
    const w = halfWidth * (0.55 + 0.45 * Math.min(1, (p.z + 3) / 3.5)) + widen
    pos.push(p.x + nx * w, y, p.z + nz * w, p.x - nx * w, y, p.z - nz * w)
    uv.push(0, length, 1, length)
    if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  return geo
}

function waterTexture() {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 256
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#4b9cc2'
  ctx.fillRect(0, 0, 64, 256)
  const rand = seeded(41)
  for (let i = 0; i < 26; i++) {
    const x = 6 + rand() * 52
    const y = rand() * 256
    const len = 18 + rand() * 40
    ctx.strokeStyle = `rgba(235, 248, 255, ${0.22 + rand() * 0.3})`
    ctx.lineWidth = 1 + rand() * 1.6
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.bezierCurveTo(x + 3, y + len * 0.3, x - 3, y + len * 0.6, x, y + len)
    ctx.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(1, 0.8)
  return tex
}

function buildRiver() {
  const group = new THREE.Group()
  const bank = new THREE.Mesh(ribbonGeometry(RIVER_HALF_WIDTH, 0.006, 0.14), new THREE.MeshStandardMaterial({ color: 0xcfb98c, roughness: 1, side: THREE.DoubleSide }))
  bank.receiveShadow = true
  group.add(bank)
  const tex = waterTexture()
  const water = new THREE.Mesh(ribbonGeometry(RIVER_HALF_WIDTH, 0.014), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.25, metalness: 0.05, emissive: 0x1d4f6b, emissiveIntensity: 0.25, side: THREE.DoubleSide }))
  water.receiveShadow = true
  group.add(water)
  // Piedras de la orilla.
  const rand = seeded(57)
  const stone = new THREE.MeshStandardMaterial({ color: 0x9b9890, roughness: 0.95, flatShading: true })
  for (let i = 0; i < 22; i++) {
    const k = 0.25 + rand() * 0.7
    const p = riverCurve.getPointAt(k)
    const t = riverCurve.getTangentAt(k)
    const side = rand() < 0.5 ? 1 : -1
    const w = RIVER_HALF_WIDTH * (0.55 + 0.45 * Math.min(1, (p.z + 3) / 3.5)) + 0.08
    if (Math.abs(p.z) < 0.5) continue // el puente
    const r = 0.03 + rand() * 0.05
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), stone)
    m.position.set(p.x - t.z * w * side, r * 0.4, p.z + t.x * w * side)
    m.rotation.set(rand() * 3, rand() * 3, rand() * 3)
    m.castShadow = true
    group.add(m)
  }
  return {
    group,
    update(time, reduced) {
      if (!reduced) tex.offset.y = -time * 0.18
    },
  }
}

// ---------- puente ----------
function buildBridge() {
  const group = new THREE.Group()
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xa8a294, roughness: 0.95, flatShading: true })
  for (const s of [-1, 1]) {
    const abut = new THREE.Mesh(new THREE.BoxGeometry(0.2, BASE, DECK_DEPTH + 0.08), stoneMat)
    abut.position.set(s * (HALF + 0.07), BASE / 2, 0)
    abut.castShadow = abut.receiveShadow = true
    group.add(abut)
  }
  // Barandas: madera clara siguiendo el arco.
  const railMat = new THREE.MeshStandardMaterial({ color: 0xe9d9b8, roughness: 0.8 })
  for (const z of [-DECK_DEPTH / 2, DECK_DEPTH / 2]) {
    const pts = []
    for (let i = 0; i <= 30; i++) {
      const x = -HALF + (2 * HALF * i) / 30
      pts.push(new THREE.Vector3(x, deckY(x) + 0.13, z))
    }
    const rail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.011, 6), railMat)
    rail.castShadow = true
    group.add(rail)
  }
  const slatGroup = new THREE.Group()
  const postGroup = new THREE.Group()
  group.add(slatGroup, postGroup)

  let total = 1
  let painted = 0
  let slats = []
  let lanterns = []
  let continuous = false
  let glow = 0
  const postMat = new THREE.MeshStandardMaterial({ color: 0xcdb48a, roughness: 0.85 })

  function clear(g) {
    for (const c of [...g.children]) {
      g.remove(c)
      c.geometry?.dispose()
      c.material?.dispose?.()
      for (const cc of c.children ?? []) cc.material?.dispose?.()
    }
  }
  function setSegments(n) {
    total = Math.max(1, Math.round(n))
    painted = 0
    glow = 0
    continuous = total > SEGMENT_LIMIT
    clear(slatGroup)
    for (const c of [...postGroup.children]) {
      postGroup.remove(c)
      c.geometry?.dispose()
      if (c.material !== postMat) c.material?.dispose?.()
    }
    const perSegment = continuous ? 0 : Math.max(3, Math.round(36 / total))
    const count = continuous ? 48 : perSegment * total
    const w = (2 * HALF) / count
    slats = []
    for (let j = 0; j < count; j++) {
      const x = -HALF + w * (j + 0.5)
      const slope = (-2 * ARCH * x) / (HALF * HALF)
      const mat = new THREE.MeshStandardMaterial({ color: UNPAINTED.clone(), roughness: 0.6, transparent: true, opacity: 0.2, depthWrite: false })
      // Tablones gruesos: desde la cámara se ve su frente como una banda de color.
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.065, DECK_DEPTH), mat)
      m.position.set(x, deckY(x), 0)
      m.rotation.z = Math.atan(slope)
      m.castShadow = true
      m.receiveShadow = true
      slatGroup.add(m)
      const segment = continuous ? -1 : Math.floor(j / perSegment)
      slats.push({ mesh: m, mat, t: (j + 0.5) / count, segment, color: rainbowAt((j + 0.5) / count), paint: 0, delay: 0, target: 0 })
    }
    // Postes: en cada límite de tramo (con un farolito que se enciende) o, en modo continuo,
    // seis postes fijos.
    lanterns = []
    const marks = continuous ? [0, 1, 2, 3, 4, 5, 6].map((i) => i / 6) : Array.from({ length: total + 1 }, (_, i) => i / total)
    for (const [i, f] of marks.entries()) {
      const x = -HALF + 2 * HALF * f
      for (const z of [-DECK_DEPTH / 2, DECK_DEPTH / 2]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.15, 6), postMat)
        post.position.set(x, deckY(x) + 0.065, z)
        post.castShadow = true
        postGroup.add(post)
      }
      if (!continuous && i > 0) {
        const lampMat = new THREE.MeshStandardMaterial({ color: 0xf3ead6, emissive: new THREE.Color(RAINBOW[(i - 1) % RAINBOW.length]), emissiveIntensity: 0, roughness: 0.5 })
        const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), lampMat)
        lamp.position.set(x, deckY(x) + 0.16, DECK_DEPTH / 2)
        postGroup.add(lamp)
        lanterns.push({ mat: lampMat, on: 0, target: 0 })
      }
    }
  }
  function sliceOf(index) {
    return [index / total, (index + 1) / total]
  }
  // Pinta el tramo «index» (barrido de izquierda a derecha). instant: sin animación.
  function paint(index, instant = false) {
    if (index < 0 || index >= total) return
    painted = Math.max(painted, index + 1)
    const [a, b] = sliceOf(index)
    for (const s of slats) {
      const inSlice = continuous ? s.t > a - 1e-9 && s.t <= b + 1e-9 : s.segment === index
      if (!inSlice && !(continuous && s.t <= a)) continue
      if (s.target === 1) continue
      s.target = 1
      s.delay = instant ? 0 : Math.max(0, (s.t - a) / Math.max(b - a, 1e-6)) * 0.55
      if (instant) s.paint = 1
    }
    if (lanterns[index]) {
      lanterns[index].target = 1
      if (instant) lanterns[index].on = 1
    }
  }
  function update(dt, reduced) {
    const [a, b] = sliceOf(painted)
    for (const s of slats) {
      if (s.target === 1 && s.paint < 1) {
        if (reduced) s.paint = 1
        else if (s.delay > 0) s.delay -= dt
        else s.paint = Math.min(1, s.paint + dt / 0.35)
      }
      // El tramo que viene brilla a medida que avanza la subida (se apaga si la vuelta se corta).
      const next = painted < total && (continuous ? s.t > a && s.t <= b + 1e-9 : s.segment === painted)
      const g = next ? glow : 0
      const k = smooth(s.paint)
      s.mat.color.copy(UNPAINTED).lerp(s.color, Math.max(k, 0.45 * g))
      s.mat.opacity = 0.2 + 0.8 * k + 0.35 * g * (1 - k)
      s.mat.transparent = s.mat.opacity < 0.99
      s.mat.depthWrite = !s.mat.transparent
      s.mat.emissive.copy(s.color).multiplyScalar(0.18 * k + 0.35 * g * (1 - k))
    }
    for (const l of lanterns) {
      l.on += (l.target - l.on) * (reduced ? 1 : Math.min(1, dt * 4))
      l.mat.emissiveIntensity = 1.6 * l.on
    }
  }
  setSegments(1)
  return {
    group,
    setSegments,
    paint,
    update,
    setGlow(value) {
      glow = Math.min(Math.max(value, 0), 1)
    },
    get total() {
      return total
    },
    get painted() {
      return painted
    },
    get continuous() {
      return continuous
    },
    get fullyColored() {
      return slats.filter((s) => s.paint >= 1).length
    },
  }
}

// ---------- zorro ----------
function buildFox() {
  const group = new THREE.Group()
  const body = new THREE.Group() // se balancea al caminar
  group.add(body)
  const orange = new THREE.MeshStandardMaterial({ color: 0xe8742a, roughness: 0.75 })
  const cream = new THREE.MeshStandardMaterial({ color: 0xfbf1e1, roughness: 0.8 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 0.8 })
  const add = (geo, mat, x, y, z, parent = body) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.castShadow = true
    parent.add(m)
    return m
  }
  // Mira hacia +X (hacia el refugio).
  const torso = add(new THREE.SphereGeometry(0.075, 16, 12), orange, 0, 0.15, 0)
  torso.scale.set(1.75, 0.95, 0.9)
  const belly = add(new THREE.SphereGeometry(0.06, 12, 10), cream, 0.03, 0.125, 0)
  belly.scale.set(1.5, 0.7, 0.85)
  const head = new THREE.Group()
  head.position.set(0.14, 0.215, 0)
  body.add(head)
  add(new THREE.SphereGeometry(0.058, 16, 12), orange, 0, 0, 0, head)
  const cheek = add(new THREE.SphereGeometry(0.045, 12, 10), cream, 0.022, -0.02, 0, head)
  cheek.scale.set(1, 0.75, 1.15)
  const snout = add(new THREE.ConeGeometry(0.03, 0.08, 10), cream, 0.075, -0.012, 0, head)
  snout.rotation.z = -Math.PI / 2
  add(new THREE.SphereGeometry(0.012, 8, 6), dark, 0.115, -0.012, 0, head)
  for (const z of [-0.028, 0.028]) {
    add(new THREE.SphereGeometry(0.009, 8, 6), dark, 0.04, 0.018, z, head)
    const ear = add(new THREE.ConeGeometry(0.022, 0.06, 8), orange, -0.012, 0.062, z * 1.15, head)
    ear.rotation.x = z > 0 ? 0.25 : -0.25
    const inner = add(new THREE.ConeGeometry(0.012, 0.035, 6), dark, -0.004, 0.058, z * 1.15, head)
    inner.rotation.x = ear.rotation.x
  }
  // Cola peluda con la punta blanca.
  const tail = new THREE.Group()
  tail.position.set(-0.12, 0.17, 0)
  body.add(tail)
  const tailBase = add(new THREE.SphereGeometry(0.045, 12, 10), orange, -0.06, 0.02, 0, tail)
  tailBase.scale.set(1.9, 0.85, 0.85)
  const tip = add(new THREE.SphereGeometry(0.03, 10, 8), cream, -0.14, 0.035, 0, tail)
  tip.scale.set(1.3, 0.9, 0.9)
  // Patas.
  const legs = []
  for (const [x, z] of [[0.08, 0.035], [0.08, -0.035], [-0.07, 0.035], [-0.07, -0.035]]) {
    const pivot = new THREE.Group()
    pivot.position.set(x, 0.12, z)
    body.add(pivot)
    const leg = add(new THREE.CylinderGeometry(0.012, 0.01, 0.12, 6), dark, 0, -0.06, 0, pivot)
    leg.castShadow = true
    legs.push(pivot)
  }
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.13, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18, depthWrite: false }))
  shadow.rotation.x = -Math.PI / 2
  shadow.scale.set(1.5, 0.7, 1)
  group.add(shadow)

  let x = START_X
  let target = START_X
  let walk = 0
  let celebrate = 0
  let speed = FOX_SPEED
  function place() {
    group.position.set(x, pathY(x), 0)
    shadow.position.y = 0.004 - pathY(x) + (Math.abs(x) <= HALF + 0.12 ? pathY(x) - 0.012 : 0)
  }
  place()
  return {
    group,
    setTarget(nx, instant = false) {
      target = nx
      // Cada caminata dura como mucho ~2,4 s (con un solo tramo cruza todo el puente).
      speed = Math.max(FOX_SPEED, Math.abs(target - x) / 2.4)
      if (instant) {
        x = nx
        walk = 0
        place()
      }
    },
    cheer() {
      celebrate = 1
    },
    update(dt, time, reduced) {
      const d = target - x
      const moving = Math.abs(d) > 1e-4
      if (moving) {
        if (reduced) x = target // movimiento reducido: el zorro aparece en su lugar
        else x += Math.sign(d) * Math.min(Math.abs(d), speed * dt)
        group.rotation.y = d > 0 ? 0 : Math.PI
      }
      place()
      walk = moving && !reduced ? walk + dt * 11 : 0
      const stride = moving && !reduced ? 1 : 0
      legs.forEach((leg, i) => {
        leg.rotation.z = stride * 0.55 * Math.sin(walk + (i === 0 || i === 3 ? 0 : Math.PI))
      })
      body.position.y = stride * 0.008 * Math.abs(Math.sin(walk))
      // Pendiente del puente: el cuerpo acompaña el arco.
      const slope = Math.abs(x) <= HALF ? Math.atan((-2 * ARCH * x) / (HALF * HALF)) : 0
      body.rotation.z = group.rotation.y === 0 ? slope * 0.8 : -slope * 0.8
      tail.rotation.z = reduced ? 0.15 : 0.15 + 0.12 * Math.sin(time * (moving ? 7 : 2.2))
      tail.rotation.y = reduced ? 0 : 0.18 * Math.sin(time * (moving ? 5 : 1.6))
      head.rotation.z = moving ? -0.08 : 0.04 * Math.sin(time * 0.9)
      if (celebrate > 0) {
        celebrate = Math.max(0, celebrate - dt / 1.2)
        body.position.y += reduced ? 0 : 0.06 * Math.abs(Math.sin((1 - celebrate) * Math.PI * 3)) * celebrate
      }
    },
    get x() {
      return x
    },
    get moving() {
      return Math.abs(target - x) > 1e-4
    },
  }
}

// ---------- refugio ----------
function buildCabin() {
  const group = new THREE.Group()
  const wood = new THREE.MeshStandardMaterial({ color: 0x8b5a36, roughness: 0.9 })
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xa8402e, roughness: 0.85, flatShading: true })
  const dark = new THREE.MeshStandardMaterial({ color: 0x3b2516, roughness: 0.9 })
  const windowMat = new THREE.MeshStandardMaterial({ color: 0x51626b, emissive: 0xffc35a, emissiveIntensity: 0, roughness: 0.4 })
  const add = (geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.castShadow = m.receiveShadow = true
    group.add(m)
    return m
  }
  add(new THREE.BoxGeometry(0.44, 0.3, 0.38), wood, 0, 0.15, 0)
  // Techo a dos aguas: triángulo extruido de adelante hacia atrás (cumbrera de lado a lado).
  const gable = new THREE.Shape()
  gable.moveTo(-0.29, 0)
  gable.lineTo(0.29, 0)
  gable.lineTo(0, 0.21)
  gable.closePath()
  const roofGeo = new THREE.ExtrudeGeometry(gable, { depth: 0.46, bevelEnabled: false })
  roofGeo.translate(0, 0, -0.23)
  add(roofGeo, roofMat, 0, 0.3, 0)
  add(new THREE.BoxGeometry(0.06, 0.13, 0.06), dark, 0.11, 0.5, -0.06)
  add(new THREE.BoxGeometry(0.11, 0.17, 0.012), dark, -0.07, 0.085, 0.192) // puerta (hacia la cámara)
  const win = add(new THREE.BoxGeometry(0.1, 0.08, 0.012), windowMat, 0.1, 0.17, 0.192)
  win.castShadow = false
  const halo = new THREE.Mesh(new THREE.CircleGeometry(0.14, 24), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0, depthWrite: false }))
  halo.position.set(0.1, 0.17, 0.2)
  group.add(halo)
  let lit = 0
  let target = 0
  return {
    group,
    setLit(on, instant = false) {
      target = on ? 1 : 0
      if (instant) lit = target
    },
    update(dt, reduced) {
      lit += (target - lit) * (reduced ? 1 : Math.min(1, dt * 2.5))
      windowMat.emissiveIntensity = 1.4 * lit
      halo.material.opacity = 0.35 * lit
    },
    get lit() {
      return lit > 0.5
    },
  }
}

// ---------- diorama completo ----------
export function createDiorama() {
  const group = new THREE.Group()
  const river = buildRiver()
  const bridge = buildBridge()
  const fox = buildFox()
  const cabin = buildCabin()
  cabin.group.position.set(1.6, 0, -0.08)
  cabin.group.rotation.y = -0.75 // la puerta mira al puente (y un poco a la cámara)
  group.add(river.group, bridge.group, fox.group, cabin.group)

  // Arbolitos y matas en las orillas (del lado de afuera, nunca en el agua ni en el camino).
  {
    const rand = seeded(63)
    const leaf = new THREE.MeshStandardMaterial({ color: 0x3f7b4c, roughness: 1, flatShading: true })
    const leaf2 = new THREE.MeshStandardMaterial({ color: 0x5a9a54, roughness: 1, flatShading: true })
    const trunk = new THREE.MeshStandardMaterial({ color: 0x5a3e2a, roughness: 1 })
    // Ninguno entre la cámara oblicua (adelante a la izquierda) y el personaje.
    const spots = [[-1.95, -0.75], [2.05, -0.5], [-1.5, -1.3], [1.1, -0.9], [1.95, -1.15], [-2.4, -0.45]]
    for (const [x, z] of spots) {
      if (riverDistance(x, z) < RIVER_HALF_WIDTH + 0.3) continue
      const h = 0.45 + rand() * 0.35
      const t = new THREE.Group()
      t.position.set(x, 0, z)
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, h * 0.35, 6), trunk)
      stem.position.y = h * 0.17
      t.add(stem)
      for (let k = 0; k < 3; k++) {
        const c = new THREE.Mesh(new THREE.ConeGeometry(h * (0.3 - k * 0.07), h * 0.42, 7), rand() < 0.5 ? leaf : leaf2)
        c.position.y = h * (0.42 + k * 0.18)
        c.castShadow = true
        t.add(c)
      }
      group.add(t)
    }
    const bush = new THREE.MeshStandardMaterial({ color: 0x4f8f4a, roughness: 1, flatShading: true })
    for (const [x, z, r] of [[-1.55, 0.25, 0.09], [-1.45, -0.35, 0.07], [1.95, 0.18, 0.08], [1.0, 0.42, 0.06], [-0.95, 0.5, 0.06]]) {
      if (riverDistance(x, z) < RIVER_HALF_WIDTH + 0.12) continue
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), bush)
      b.position.set(x, r * 0.7, z)
      b.scale.y = 0.8
      b.castShadow = true
      group.add(b)
    }
  }

  let total = 1
  let painted = 0
  function foxGoal(n) {
    if (n >= total) return HOME_X
    if (n <= 0) return START_X
    return -HALF + (2 * HALF * n) / total
  }
  return {
    group,
    // total: tramos de la rutina (S × R). Reinicia el puente y el zorro.
    setup(segments) {
      total = Math.max(1, Math.round(segments))
      painted = 0
      bridge.setSegments(total)
      fox.setTarget(START_X, true)
      cabin.setLit(false, true)
    },
    // Tramo «index» completo: se pinta y el zorro camina hasta el final de ese tramo (el último,
    // hasta la puerta del refugio).
    paint(index, { instant = false } = {}) {
      if (index < 0 || index >= total) return
      bridge.paint(index, instant)
      painted = Math.max(painted, index + 1)
      fox.setTarget(foxGoal(painted), instant)
      if (painted >= total) {
        cabin.setLit(true, instant)
        if (!instant) fox.cheer()
      }
    },
    restore(n) {
      for (let i = 0; i < n; i++) this.paint(i, { instant: true })
    },
    update(dt, { time, fill = 0, reduced = false } = {}) {
      bridge.setGlow(painted < total ? fill : 0)
      bridge.update(dt, reduced)
      river.update(time, reduced)
      fox.update(dt, time, reduced)
      cabin.update(dt, reduced)
    },
    get counts() {
      return {
        total,
        painted,
        continuous: bridge.continuous,
        colored: bridge.fullyColored,
        foxX: +fox.x.toFixed(3),
        foxMoving: fox.moving,
        foxHome: Math.abs(fox.x - HOME_X) < 1e-3,
        cabinLit: cabin.lit,
      }
    },
  }
}
