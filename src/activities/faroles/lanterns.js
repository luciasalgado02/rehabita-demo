// Faroles de papel de la noche de los faroles. Cada vuelta completa enciende uno. Los faroles
// cuelgan a un costado de la mano (o flotan en la franja del lago en pantallas verticales) y nunca
// la tocan ni la tapan: la escena les da los lugares libres (slots) ya calculados.
// El farol que viene espera plegado; se despliega al ritmo de la apertura de los dedos, queda
// abierto en la pausa, deja un reflejo tenue en el agua durante el cierre y se enciende al
// completar la vuelta. Con muchos faroles se muestra el farol activo y una tira de luces.
// No sabe nada del movimiento: escucha «avance del farol» y «encender».
import * as THREE from 'three'

export const LANTERN_COLORS = {
  ambar: { label: 'Ámbar', glow: 0xffb24a, paper: 0xf6d7a4, emissive: 0xff9f2e },
  coral: { label: 'Coral', glow: 0xff7f66, paper: 0xf7c3b4, emissive: 0xff6a4e },
}
const PAPER_OFF = 0xcdb89a // papel apagado, de noche (se lee como papel, sin brillo)

function glowTexture(inner = 'rgba(255,240,210,1)', outer = 'rgba(255,170,80,0)') {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  g.addColorStop(0, inner)
  g.addColorStop(0.25, 'rgba(255,220,170,0.55)')
  g.addColorStop(1, outer)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 128, 128)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// Reflejo en el agua: una franja vertical con ondas horizontales.
function streakTexture() {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 256
  const ctx = c.getContext('2d')
  for (let y = 0; y < 256; y += 6) {
    const k = 1 - y / 256
    const w = 18 + 26 * Math.sin(y * 0.11) ** 2
    const g = ctx.createLinearGradient(32 - w, 0, 32 + w, 0)
    g.addColorStop(0, 'rgba(255,200,130,0)')
    g.addColorStop(0.5, `rgba(255,214,150,${(0.85 * k).toFixed(3)})`)
    g.addColorStop(1, 'rgba(255,200,130,0)')
    ctx.fillStyle = g
    ctx.fillRect(32 - w, y, 2 * w, 3)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// Perfil del farol plegable: pliegues como un acordeón (radio que alterna).
function lanternGeometry() {
  const pts = []
  const folds = 9
  for (let i = 0; i <= folds * 2; i++) {
    const t = i / (folds * 2)
    const y = -0.5 + t
    const body = Math.sin(Math.PI * t) ** 0.7
    const r = 0.06 + 0.4 * body * (i % 2 ? 1 : 0.9)
    pts.push(new THREE.Vector2(Math.max(r, 0.06), y))
  }
  const geo = new THREE.LatheGeometry(pts, 28)
  geo.computeVertexNormals()
  return geo
}

const SHARED = {}
function shared() {
  if (SHARED.body) return SHARED
  SHARED.body = lanternGeometry()
  SHARED.cap = new THREE.CylinderGeometry(0.2, 0.22, 0.06, 20)
  SHARED.string = new THREE.CylinderGeometry(0.006, 0.006, 1, 5)
  SHARED.tassel = new THREE.ConeGeometry(0.05, 0.26, 8)
  SHARED.dot = new THREE.SphereGeometry(0.5, 12, 8)
  SHARED.capMat = new THREE.MeshStandardMaterial({ color: 0x3a2a22, roughness: 0.7 })
  SHARED.stringMat = new THREE.MeshBasicMaterial({ color: 0x5d4a3e })
  SHARED.glow = glowTexture()
  SHARED.streak = streakTexture()
  return SHARED
}

function createLantern(colorKey) {
  const S = shared()
  const color = LANTERN_COLORS[colorKey]
  const group = new THREE.Group()
  const paper = new THREE.MeshStandardMaterial({ color: PAPER_OFF, emissive: color.emissive, emissiveIntensity: 0, roughness: 0.92 })
  const body = new THREE.Mesh(S.body, paper)
  const top = new THREE.Mesh(S.cap, S.capMat)
  const bottom = new THREE.Mesh(S.cap, S.capMat)
  const string = new THREE.Mesh(S.string, S.stringMat)
  const tassel = new THREE.Mesh(S.tassel, new THREE.MeshStandardMaterial({ color: 0x9c3b2c, roughness: 0.8 }))
  tassel.rotation.x = Math.PI
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: S.glow, color: color.glow, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }))
  glow.scale.setScalar(1.9) // halo suave que se apaga antes de llegar a la mano
  group.add(body, top, bottom, string, tassel, glow)
  const reflection = new THREE.Sprite(new THREE.SpriteMaterial({ map: S.streak, color: color.glow, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }))
  reflection.center.set(0.5, 1)
  const state = { unfold: 0, light: 0, lightTarget: 0, reflection: 0, phase: Math.random() * 6.28 }

  function layoutParts() {
    const h = 0.42 + 0.58 * state.unfold // plegado: el papel se junta entre las dos tapas
    body.scale.set(0.82 + 0.18 * state.unfold, h, 0.82 + 0.18 * state.unfold)
    top.position.y = h / 2 + 0.02
    bottom.position.y = -h / 2 - 0.02
    string.scale.y = 0.6
    string.position.y = h / 2 + 0.32
    tassel.position.y = -h / 2 - 0.17
  }
  layoutParts()

  return {
    group,
    reflection,
    state,
    setUnfold(u) {
      state.unfold = Math.min(Math.max(u, 0), 1)
      layoutParts()
    },
    setLight(target, instant = false) {
      state.lightTarget = target
      if (instant) state.light = target
    },
    setReflection(r) {
      state.reflection = r
    },
    setColor(key) {
      const c = LANTERN_COLORS[key]
      paper.emissive.set(c.emissive)
      glow.material.color.set(c.glow)
      reflection.material.color.set(c.glow)
    },
    update(dt, { reduced, time }) {
      state.light += (state.lightTarget - state.light) * (reduced ? 1 : Math.min(1, dt * 3.2))
      const L = state.light
      paper.color.set(PAPER_OFF).lerp(new THREE.Color(LANTERN_COLORS.ambar.paper), L * 0.6)
      paper.emissiveIntensity = 0.06 + 1.9 * L // un resto de luz de luna para que el papel se vea
      glow.material.opacity = 0.75 * L
      const sway = reduced ? 0 : 0.035 * Math.sin(time * 0.9 + state.phase)
      group.rotation.z = sway
      const shimmer = reduced ? 1 : 1 + 0.12 * Math.sin(time * 2.3 + state.phase)
      reflection.material.opacity = Math.max(0.65 * L, 0.22 * state.reflection) * (reduced ? 1 : 0.9 + 0.1 * Math.sin(time * 3.1 + state.phase))
      reflection.scale.x = reflection.userData.width * shimmer
    },
    dispose() {
      paper.dispose()
      tassel.material.dispose()
      glow.material.dispose()
      reflection.material.dispose()
    },
  }
}

// slots: { lanterns: [{ position, size, reflection: { position, width, height } }],
//          strip: { points: [Vector3], size } | null, capacity }
export function createLanterns() {
  const group = new THREE.Group()
  group.name = 'faroles'
  const water = new THREE.Group()
  water.name = 'reflejos'
  const strip = new THREE.Group()
  group.add(strip)
  let items = []
  let dots = []
  let total = 1
  let lit = 0
  let colorKey = 'ambar'
  let mode = 'faroles'
  let slots = null
  let active = { unfold: 0, reflection: 0 }

  function clear() {
    for (const it of items) {
      group.remove(it.group)
      water.remove(it.reflection)
      it.dispose()
    }
    items = []
    for (const d of dots) {
      strip.remove(d)
      d.material.dispose()
    }
    dots = []
  }

  // En modo «tira» se ve un solo farol grande (el activo, o el último encendido al terminar) y una
  // tira con una luz por vuelta.
  function build() {
    clear()
    if (!slots) return
    mode = total <= slots.capacity ? 'faroles' : 'tira'
    // Sin lugar libre (pantalla diminuta) no se dibuja ningún farol: nunca se tapa la mano.
    const count = Math.min(mode === 'faroles' ? total : 1, slots.lanterns.length)
    for (let i = 0; i < count; i++) {
      const it = createLantern(colorKey)
      const slot = slots.lanterns[i]
      it.group.position.copy(slot.position)
      it.group.scale.setScalar(slot.size)
      it.reflection.position.copy(slot.reflection.position)
      it.reflection.userData.width = slot.reflection.width
      it.reflection.scale.set(slot.reflection.width, slot.reflection.height, 1)
      group.add(it.group)
      water.add(it.reflection)
      items.push(it)
    }
    if (mode === 'tira' && slots.strip) {
      const S = shared()
      const { points, size } = slots.strip
      for (const p of points) {
        const m = new THREE.Mesh(S.dot, new THREE.MeshBasicMaterial({ color: 0x5b5048 }))
        m.position.copy(p)
        m.scale.setScalar(size)
        strip.add(m)
        dots.push(m)
      }
    }
    apply(true)
  }

  function activeItem() {
    if (mode === 'faroles') return items[Math.min(lit, items.length - 1)] ?? null
    return items[0] ?? null
  }

  function apply(instant = false) {
    if (mode === 'faroles') {
      items.forEach((it, i) => {
        if (i < lit) {
          it.setUnfold(1)
          it.setLight(1, instant)
          it.setReflection(0)
          it.group.visible = true
        } else if (i === lit) {
          it.setUnfold(active.unfold)
          it.setLight(0, true)
          it.setReflection(active.reflection)
          it.group.visible = true
        } else {
          // Los que faltan esperan plegados y en penumbra (se ven cuántos quedan).
          it.setUnfold(0)
          it.setLight(0, true)
          it.setReflection(0)
          it.group.visible = true
        }
      })
    } else if (items[0]) {
      const done = lit >= total
      items[0].setUnfold(done ? 1 : active.unfold)
      items[0].setLight(done ? 1 : 0, instant)
      items[0].setReflection(done ? 0 : active.reflection)
      dots.forEach((d, i) => d.material.color.set(i < lit ? LANTERN_COLORS[colorKey].glow : 0x5b5048))
    }
  }

  return {
    group,
    water,
    setup({ total: n = 1, color = colorKey, slots: s = slots } = {}) {
      total = Math.max(1, Math.floor(n))
      colorKey = LANTERN_COLORS[color] ? color : 'ambar'
      slots = s
      lit = Math.min(lit, total)
      build()
    },
    setSlots(s) {
      slots = s
      build()
    },
    setColor(key) {
      if (!LANTERN_COLORS[key]) return
      colorKey = key
      for (const it of items) it.setColor(key)
      apply(true)
    },
    // Avance del farol activo durante la vuelta: unfold 0..1 (papel) y reflection 0..1 (agua).
    setActive({ unfold = 0, reflection = 0 } = {}) {
      active = { unfold, reflection }
      const it = activeItem()
      if (!it || lit >= total || it.userData?.relight > 0) return
      it.setUnfold(unfold)
      it.setReflection(reflection)
    },
    light(index, { instant = false } = {}) {
      lit = Math.min(Math.max(lit, index + 1), total)
      active = { unfold: 0, reflection: 0 }
      apply(instant)
      if (mode === 'tira' && items[0] && lit < total) {
        // El farol grande se enciende un momento y vuelve a plegarse para la próxima vuelta;
        // la luz queda en la tira.
        items[0].setUnfold(1)
        items[0].setLight(1, instant)
        items[0].userData = { relight: 1.1 }
      }
    },
    restore({ lit: n = 0 } = {}) {
      lit = Math.min(Math.max(0, n), total)
      active = { unfold: 0, reflection: 0 }
      apply(true)
    },
    update(dt, { reduced = false, time = 0 } = {}) {
      for (const it of items) {
        if (it.userData?.relight > 0) {
          it.userData.relight -= dt
          if (it.userData.relight <= 0 && lit < total) {
            it.setLight(0, reduced)
            it.setUnfold(active.unfold)
          }
        }
        it.update(dt, { reduced, time })
      }
    },
    // Posición del farol que más brilla (para la luz cálida de contorno).
    glowPoint(out = new THREE.Vector3()) {
      const it = mode === 'faroles' ? items[Math.max(0, Math.min(lit, items.length) - 1)] : items[0]
      return it ? it.group.getWorldPosition(out) : null
    },
    // Cajas de los faroles en pantalla (para comprobar que nunca tocan la mano).
    boxes() {
      const out = []
      // Partes sólidas (papel, tapas, hilo y borla); el halo es luz aditiva que se desvanece.
      for (const it of items) {
        const box = new THREE.Box3()
        it.group.traverse((o) => {
          if (o.isMesh && !o.isSprite) box.expandByObject(o)
        })
        out.push(box)
      }
      for (const d of dots) out.push(new THREE.Box3().setFromObject(d))
      return out
    },
    get counts() {
      return { total, lit, mode, color: colorKey, capacity: slots?.capacity ?? 0, lanterns: items.length, dots: dots.length, glowing: items.filter((it) => it.state.light > 0.5).length }
    },
    get activeState() {
      const it = activeItem()
      return it ? { unfold: +it.state.unfold.toFixed(3), reflection: +it.state.reflection.toFixed(3), light: +it.state.light.toFixed(3) } : null
    },
    dispose() {
      clear()
    },
  }
}
