// Rincón del pájaro: una rama al costado del avatar (fuera de la trayectoria del brazo) con un pájaro
// azul de pecho amarillo y un lugar de nota por vuelta. Cuando el avatar dobla el codo, el pájaro
// levanta la cabeza; en la pausa se prepara (infla el pecho); cuando el antebrazo termina de bajar y
// la vuelta se cuenta, canta y aparece una nota en la rama. Las notas se conservan entre series.
// Solo escucha «vuelta contada» y el avance de la fase: no depende del archivo de movimiento.
// En movimiento reducido no hay saltitos, vuelos de notas ni balanceo: la nota aparece en su lugar.
import * as THREE from 'three'
import { filledSlots } from './framing.js'

const DEG = Math.PI / 180
const NOTE_COLORS = [0xf2b134, 0xef7d57, 0x5cc8c0, 0xb98cf0]
const COLORS = { body: 0x2f6fd6, wing: 0x23519f, breast: 0xf3c234, beak: 0xf08a24, eye: 0x111111, branch: 0x6b4428, leaf: 0x4f9a52 }

function glyphTexture(glyph, { outline = false } = {}) {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 128
  const ctx = c.getContext('2d')
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = 'bold 104px "Segoe UI Symbol", "Noto Music", "DejaVu Sans", sans-serif'
  if (outline) {
    // Lugar vacío: círculo oscuro translúcido con borde claro punteado (se lee sobre cielo y pasto).
    ctx.fillStyle = 'rgba(20,24,48,0.35)'
    ctx.beginPath()
    ctx.arc(64, 64, 44, 0, Math.PI * 2)
    ctx.fill()
    ctx.lineWidth = 6
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'
    ctx.setLineDash([10, 8])
    ctx.stroke()
  } else {
    // Sombra oscura para que la nota se lea sobre el cielo claro y en escala de grises.
    ctx.lineWidth = 10
    ctx.strokeStyle = 'rgba(30,20,40,0.55)'
    ctx.strokeText(glyph, 64, 70)
    ctx.fillStyle = '#ffffff'
    ctx.fillText(glyph, 64, 70)
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function textTexture() {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 96
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return { canvas: c, texture: t }
}

function buildBird() {
  const mat = (color, rough = 0.7) => new THREE.MeshStandardMaterial({ color, roughness: rough })
  const group = new THREE.Group()
  const body = new THREE.Group()
  group.add(body)
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), mat(COLORS.body))
  torso.scale.set(0.82, 0.72, 0.68)
  torso.position.y = 0.5
  body.add(torso)
  const breast = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 12), mat(COLORS.breast, 0.8))
  breast.scale.set(0.62, 0.66, 0.5)
  breast.position.set(0.2, 0.42, 0.12)
  body.add(breast)
  const wing = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 10), mat(COLORS.wing))
  wing.scale.set(0.95, 0.5, 0.3)
  wing.position.set(-0.08, 0.52, 0.26)
  wing.rotation.z = -0.35
  body.add(wing)
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 4), mat(COLORS.wing))
  tail.rotation.z = Math.PI / 2 + 0.5
  tail.position.set(-0.52, 0.34, 0)
  tail.scale.z = 0.4
  body.add(tail)
  const head = new THREE.Group()
  head.position.set(0.3, 0.86, 0)
  body.add(head)
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.27, 18, 14), mat(COLORS.body))
  head.add(skull)
  const eyeMat = new THREE.MeshStandardMaterial({ color: COLORS.eye, roughness: 0.3 })
  const eyes = []
  for (const z of [0.2, -0.2]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), eyeMat)
    eye.position.set(0.12, 0.06, z)
    head.add(eye)
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }))
    glint.position.set(0.16, 0.085, z * 1.12)
    head.add(glint)
    eyes.push(eye)
  }
  const beakUpper = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.24, 8), mat(COLORS.beak, 0.5))
  beakUpper.rotation.z = -Math.PI / 2
  beakUpper.position.set(0.32, 0.0, 0)
  beakUpper.scale.set(1, 1, 0.8)
  const beakLowerPivot = new THREE.Group()
  beakLowerPivot.position.set(0.22, -0.03, 0)
  const beakLower = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.19, 8), mat(COLORS.beak, 0.5))
  beakLower.rotation.z = -Math.PI / 2
  beakLower.position.set(0.09, 0, 0)
  beakLower.scale.set(1, 1, 0.8)
  beakLowerPivot.add(beakLower)
  head.add(beakUpper, beakLowerPivot)
  const legMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.8 })
  for (const z of [0.1, -0.1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.2, 6), legMat)
    leg.position.set(0.05, 0.08, z)
    body.add(leg)
  }
  return { group, body, torso, breast, head, beakLowerPivot, tail, eyes }
}

export function createChorus() {
  const group = new THREE.Group()
  group.name = 'coro'
  const diorama = new THREE.Group()
  group.add(diorama)
  const bird = buildBird()
  diorama.add(bird.group)
  const branchMat = new THREE.MeshStandardMaterial({ color: COLORS.branch, roughness: 0.9 })
  const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1, 1, 10), branchMat)
  branch.rotation.z = Math.PI / 2
  diorama.add(branch)
  const leaves = new THREE.Group()
  diorama.add(leaves)
  const noteTextures = { filled: [glyphTexture('♪'), glyphTexture('♫')], empty: glyphTexture('', { outline: true }) }
  const notesGroup = new THREE.Group()
  diorama.add(notesGroup)
  const flying = new THREE.Group()
  diorama.add(flying)
  const counter = textTexture()
  const counterSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: counter.texture, transparent: true, depthTest: false }))
  counterSprite.visible = false
  diorama.add(counterSprite)

  let layout = null
  let total = 1
  let notes = 0
  let unitX = 1
  let unitY = 1
  let aspectNow = 1
  let origin = { x: 0, y: 0 }
  let slots = []
  let reduced = false
  let time = 0
  let sing = 0 // segundos que le quedan al canto
  let finale = false
  let state = { lift: 0, ready: 0 }
  let shown = { lift: 0, ready: 0 }
  const flights = []

  // NDC del rincón → coordenadas locales del diorama (orientado como la cámara).
  const L = (x, y) => new THREE.Vector3((x - origin.x) * unitX, (y - origin.y) * unitY, 0)

  function clearSlots() {
    for (const s of slots) {
      notesGroup.remove(s.sprite)
      s.sprite.material.dispose()
    }
    slots = []
  }

  function setup({ total: n, layout: lay, toWorld, unit, aspect, cameraQuaternion }) {
    total = Math.max(1, Math.floor(n))
    layout = lay
    unitY = unit
    unitX = unit * aspect
    aspectNow = aspect
    const c = lay.corner
    origin = { x: (c.x0 + c.x1) / 2, y: (c.y0 + c.y1) / 2 }
    diorama.position.copy(toWorld(origin.x, origin.y))
    diorama.quaternion.copy(cameraQuaternion)
    // Rama: de un borde al otro del rincón, apenas inclinada, con algunas hojas.
    const b = lay.branch
    const len = (b.x1 - b.x0) * unitX
    branch.position.copy(L((b.x0 + b.x1) / 2, b.y))
    branch.scale.set(0.022 * unitY, len, 0.022 * unitY)
    branch.rotation.set(0, 0, Math.PI / 2 + (lay.bird.x < origin.x ? -0.03 : 0.03))
    for (const l of leaves.children) l.geometry.dispose()
    leaves.clear()
    const leafMat = new THREE.MeshStandardMaterial({ color: COLORS.leaf, roughness: 0.8 })
    for (let i = 0; i < 7; i++) {
      const k = (i + 0.5) / 7
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), leafMat)
      leaf.scale.set(0.05 * unitY, 0.022 * unitY, 0.012 * unitY)
      leaf.position.copy(L(b.x0 + (b.x1 - b.x0) * k, b.y + (i % 2 ? 0.035 : -0.03)))
      leaf.rotation.z = (i % 2 ? 0.5 : -0.5)
      leaves.add(leaf)
    }
    // Pájaro sentado en la rama, mirando hacia el avatar.
    const h = lay.bird.h * unitY
    bird.group.position.copy(L(lay.bird.x, b.y + 0.012))
    bird.group.scale.setScalar(h)
    const facesRight = lay.bird.x < origin.x
    bird.group.rotation.set(0, facesRight ? -0.5 : Math.PI + 0.5, 0)
    // Lugares de las notas.
    clearSlots()
    const size = lay.noteH * unitY
    for (let k = 0; k < lay.slots; k++) {
      const p = lay.slotAt(k)
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: noteTextures.empty, transparent: true, opacity: 0.55, depthWrite: false }))
      sprite.position.copy(L(p.x, p.y))
      sprite.scale.setScalar(size)
      sprite.userData = { base: sprite.position.clone(), size, color: NOTE_COLORS[k % NOTE_COLORS.length] }
      notesGroup.add(sprite)
      slots.push({ sprite })
    }
    counterSprite.visible = lay.compact
    if (lay.compact) {
      const end = lay.slotAt(lay.slots - 1)
      counterSprite.position.copy(L(end.x, lay.branch.y - (lay.corner.y1 - lay.corner.y0) * 0.16))
      counterSprite.scale.set(size * 2.2, size * 0.82, 1)
    }
    notes = Math.min(notes, total)
    paint()
  }

  function paintCounter() {
    const ctx = counter.canvas.getContext('2d')
    ctx.clearRect(0, 0, 256, 96)
    ctx.fillStyle = 'rgba(10,32,42,0.78)'
    ctx.beginPath()
    ctx.roundRect(4, 8, 248, 80, 26)
    ctx.fill()
    ctx.fillStyle = '#fff8e8'
    ctx.font = 'bold 50px system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(`${notes} de ${total}`, 128, 50)
    counter.texture.needsUpdate = true
  }

  function paint() {
    const filled = filledSlots(notes, total)
    slots.forEach((s, k) => {
      const m = s.sprite.material
      const on = k < filled
      m.map = on ? noteTextures.filled[k % 2] : noteTextures.empty
      m.color.setHex(on ? s.sprite.userData.color : 0xffffff)
      m.opacity = on ? 1 : 0.85
      m.needsUpdate = true
      s.sprite.scale.setScalar(s.sprite.userData.size * (on ? 1 : 0.8))
    })
    if (layout?.compact) paintCounter()
  }

  // Nota que vuela del pico a su lugar (sin movimiento reducido).
  function launch(slotIndex) {
    const target = slots[slotIndex]?.sprite
    if (!target) return
    const from = bird.group.position.clone().add(new THREE.Vector3(0, layout.bird.h * unitY * 0.9, 0))
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: noteTextures.filled[slotIndex % 2], color: target.userData.color, transparent: true, depthWrite: false }))
    sprite.scale.setScalar(target.userData.size * 0.6)
    sprite.position.copy(from)
    flying.add(sprite)
    flights.push({ sprite, from, to: target.userData.base.clone(), t: 0, slotIndex })
  }

  function update(dt, { lift = 0, ready = 0 } = {}) {
    time += dt
    state = { lift, ready }
    // Seguimiento suave del estado que pide la guía (sin saltos al pausar o reanudar).
    const k = 1 - Math.exp(-dt * 10)
    shown.lift += (state.lift - shown.lift) * k
    shown.ready += (state.ready - shown.ready) * k
    sing = Math.max(0, sing - dt)
    const singing = sing > 0 ? Math.sin(Math.min(1, (0.9 - sing) / 0.9) * Math.PI) : 0
    const finaleSing = finale && !reduced ? 0.5 + 0.5 * Math.sin(time * 7) : finale ? 0.6 : 0
    const open = Math.max(singing, finaleSing * 0.8)
    bird.head.rotation.z = (shown.lift * 22 + open * 14) * DEG
    bird.body.rotation.z = shown.lift * 6 * DEG
    const puff = 1 + 0.08 * shown.ready + 0.04 * open
    bird.torso.scale.set(0.82 * puff, 0.72 * puff, 0.68 * puff)
    bird.breast.scale.set(0.62 * puff, 0.66 * puff, 0.5 * puff)
    bird.beakLowerPivot.rotation.z = -open * 28 * DEG
    const hop = reduced ? 0 : Math.max(0, Math.sin(Math.min(1, (0.9 - sing) / 0.45) * Math.PI)) * (sing > 0 ? 1 : 0)
    bird.body.position.y = 0.12 * hop
    // Parpadeo y respiración (sin movimiento reducido, solo el parpadeo).
    const blink = (time % 3.7) < 0.12 ? 0.15 : 1
    for (const e of bird.eyes) e.scale.y = blink
    if (!reduced) bird.tail.rotation.y = 0.15 * Math.sin(time * 1.3)
    // Notas en vuelo.
    for (let i = flights.length - 1; i >= 0; i--) {
      const f = flights[i]
      f.t = Math.min(1, f.t + dt / 0.6)
      const e = f.t * f.t * (3 - 2 * f.t)
      f.sprite.position.lerpVectors(f.from, f.to, e)
      f.sprite.position.y += Math.sin(e * Math.PI) * layout.noteH * unitY * 1.2
      if (f.t >= 1) {
        flying.remove(f.sprite)
        f.sprite.material.dispose()
        flights.splice(i, 1)
      }
    }
    // Final: las notas se mecen apenas (quietas con movimiento reducido).
    const filled = filledSlots(notes, total)
    slots.forEach((s, k) => {
      const base = s.sprite.userData.base
      const bob = finale && !reduced && k < filled ? Math.sin(time * 3 + k * 0.7) * s.sprite.userData.size * 0.12 : 0
      s.sprite.position.set(base.x, base.y + bob, base.z)
    })
  }

  return {
    group,
    get counts() {
      return { total, notes, slots: layout?.slots ?? 0, filled: filledSlots(notes, total), compact: !!layout?.compact, finale }
    },
    get state() {
      return { ...shown, singing: sing > 0 }
    },
    setup,
    update,
    // Vuelta contada: el pájaro canta y la nota índice (0 = la primera) queda en la rama.
    addNote(index, { instant = false } = {}) {
      const before = filledSlots(notes, total)
      notes = Math.min(total, Math.max(notes, index + 1))
      const after = filledSlots(notes, total)
      sing = reduced ? 0.5 : 0.9
      if (!instant && !reduced && after > before) launch(after - 1)
      paint()
    },
    restore({ notes: n = 0 } = {}) {
      notes = Math.min(total, Math.max(0, n))
      finale = false
      for (const f of flights) {
        flying.remove(f.sprite)
        f.sprite.material.dispose()
      }
      flights.length = 0
      paint()
    },
    celebrate() {
      finale = true
      sing = 1.2
    },
    setReduced(value) {
      reduced = !!value
    },
    // Cajas en pantalla (NDC) del pájaro y la rama, para comprobar que no tocan al avatar.
    boxes() {
      if (!layout) return []
      const b = layout.branch
      const h = layout.bird.h
      return [
        { name: 'rama', x0: b.x0, x1: b.x1, y0: b.y - 0.03, y1: b.y + layout.noteH * 1.4 },
        { name: 'pájaro', x0: layout.bird.x - h * 0.7 / aspectNow, x1: layout.bird.x + h * 0.7 / aspectNow, y0: b.y, y1: b.y + h * 1.1 },
      ]
    },
    dispose() {
      clearSlots()
      for (const t of [...noteTextures.filled, noteTextures.empty, counter.texture]) t.dispose()
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose()
        if (o.material) o.material.dispose()
      })
    },
  }
}
