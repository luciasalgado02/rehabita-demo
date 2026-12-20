// Telar en miniatura (zona secundaria de abajo): un bastidor de madera con un carretel por dedo y el
// tapiz que se teje punto por punto. Nunca toca ni tapa la mano.
// - Anticipación: se ilumina el hilo del dedo que va a trabajar (su carretel y la hebra).
// - Acercamiento: se forma un lazo en el lugar del punto. Permanencia: el lazo espera.
// - Apertura: el lazo se ajusta en un punto en V (con sus muescas: 1 a 4 según el dedo).
// - Hilera completa: el peine sube la hilera y aparece una franja del paisaje (colinas y sol).
// Avance = hileras tejidas / hileras previstas; la última hilera completa el dibujo. Con un solo dedo,
// el tapiz sale de un solo color, con relieve.
import * as THREE from 'three'
import { PINCHES } from './clips.js'

const TEX_W = 512
const TEX_H = 560
const COLS = 16 // columnas de puntos en V a lo ancho

// Paisaje del amanecer (u: 0 izquierda → 1 derecha, v: 0 abajo → 1 arriba).
const SUN = { u: 0.6, v: 0.6, r: 0.15 }
function mix(a, b, t) {
  return a.map((x, i) => x + (b[i] - x) * t)
}
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
export function pictureAt(u, v) {
  const hill1 = 0.3 + 0.07 * Math.sin(u * 5.2 + 0.6) + 0.03 * Math.sin(u * 11 + 2)
  const hill2 = 0.17 + 0.06 * Math.sin(u * 3.4 + 2.4)
  if (v < hill2) return mix(hex('#1f6f6a'), hex('#185a57'), (hill2 - v) / 0.2)
  if (v < hill1) return mix(hex('#3a9c8f'), hex('#2b8479'), (hill1 - v) / 0.15)
  const d = Math.hypot((u - SUN.u) * 1.0, v - SUN.v)
  if (d < SUN.r) return mix(hex('#ffc533'), hex('#f5a623'), d / SUN.r)
  const sky = v < 0.55 ? mix(hex('#f7b47c'), hex('#f39a7a'), (v - 0.3) / 0.25) : mix(hex('#f39a7a'), hex('#5f8fa8'), Math.min(1, (v - 0.55) / 0.45))
  const glow = Math.max(0, 1 - (d - SUN.r) / 0.22)
  return mix(sky, hex('#ffd98a'), glow * 0.55)
}
const rgb = (c, k = 1) => `rgb(${Math.round(Math.min(255, c[0] * k))},${Math.round(Math.min(255, c[1] * k))},${Math.round(Math.min(255, c[2] * k))})`
const luminance = (c) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255

// Un punto en V con relieve (dos medias hebras inclinadas, con brillo arriba y sombra abajo).
function drawV(ctx, x, y, w, h, color, alpha = 1) {
  ctx.save()
  ctx.globalAlpha = alpha
  for (const side of [-1, 1]) {
    const cx = x + (side * w) / 4
    ctx.beginPath()
    ctx.ellipse(cx, y, w * 0.27, h * 0.5, side * -0.55, 0, Math.PI * 2)
    const g = ctx.createLinearGradient(cx, y - h / 2, cx, y + h / 2)
    g.addColorStop(0, rgb(color, 1.22))
    g.addColorStop(0.55, rgb(color, 1))
    g.addColorStop(1, rgb(color, 0.68))
    ctx.fillStyle = g
    ctx.fill()
  }
  ctx.restore()
}

export function createLoom() {
  const group = new THREE.Group()
  group.name = 'telar'
  const wood = new THREE.MeshStandardMaterial({ color: 0x9a6a43, roughness: 0.65 })
  const woodDark = new THREE.MeshStandardMaterial({ color: 0x6e4a2e, roughness: 0.7 })
  // Bastidor (unidades: el ancho total del telar es 1).
  const postGeo = new THREE.BoxGeometry(0.07, 1.04, 0.07)
  ;[-0.5, 0.5].forEach((x) => {
    const m = new THREE.Mesh(postGeo, wood)
    m.position.set(x, 0, 0)
    group.add(m)
    return m
  })
  const beamGeo = new THREE.CylinderGeometry(0.045, 0.045, 1.08, 18)
  for (const y of [0.47, -0.47]) {
    const m = new THREE.Mesh(beamGeo, woodDark)
    m.rotation.z = Math.PI / 2
    m.position.set(0, y, 0.01)
    group.add(m)
  }
  // Peine (sube la hilera recién terminada).
  const beater = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.035, 0.05), wood)
  beater.position.set(0, -0.3, -0.04)
  group.add(beater)
  // Tapiz.
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null
  let tex = null
  let ctx = null
  if (canvas) {
    canvas.width = TEX_W
    canvas.height = TEX_H
    ctx = canvas.getContext('2d')
    tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.anisotropy = 4
  }
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9 * (TEX_H / TEX_W)), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.92 }))
  cloth.position.set(0, -0.02, -0.005)
  cloth.scale.set(1, 0.86 / (0.9 * (TEX_H / TEX_W)), 1)
  group.add(cloth)
  // Carreteles: uno por dedo de la lista, sobre el travesaño de arriba.
  const spools = new THREE.Group()
  group.add(spools)
  const glowTex = (() => {
    if (!canvas) return null
    const c = document.createElement('canvas')
    c.width = c.height = 64
    const g = c.getContext('2d')
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    grd.addColorStop(0, 'rgba(255,255,255,1)')
    grd.addColorStop(0.4, 'rgba(255,255,255,0.45)')
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, 64, 64)
    const t = new THREE.CanvasTexture(c)
    t.colorSpace = THREE.SRGBColorSpace
    return t
  })()

  let fingers = ['indice']
  let totalRows = 1
  let rows = [] // hileras terminadas: { slots: [finger…] }
  let current = [] // puntos de la hilera en curso: finger por posición (null = vacío)
  let active = null // { slot, finger, loop, tighten, glow }
  let rising = 0 // 0..1, animación de la última hilera que sube
  let celebrate = 0
  let reduced = false
  let dirty = true
  const spoolMeshes = {}

  function buildSpools() {
    spools.clear()
    for (const k of Object.keys(spoolMeshes)) delete spoolMeshes[k]
    const n = fingers.length
    fingers.forEach((f, i) => {
      const x = n === 1 ? 0 : -0.33 + (0.66 * i) / (n - 1)
      const col = new THREE.Color(PINCHES[f].color)
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 16), new THREE.MeshStandardMaterial({ color: col, roughness: 0.8, emissive: col, emissiveIntensity: 0 }))
      body.rotation.z = Math.PI / 2
      body.position.set(x, 0.58, 0.02)
      const caps = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.012, 16), woodDark)
      caps.rotation.z = Math.PI / 2
      caps.position.set(x - 0.056, 0.58, 0.02)
      const caps2 = caps.clone()
      caps2.position.x = x + 0.056
      // Muescas del carretel (1 a 4): la misma marca que el punto, para distinguir sin color.
      const marks = new THREE.Group()
      for (let m = 0; m < PINCHES[f].notches; m++) {
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff6e8 }))
        dot.position.set(x - ((PINCHES[f].notches - 1) * 0.026) / 2 + m * 0.026, 0.655, 0.03)
        marks.add(dot)
      }
      const halo = glowTex ? new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: col, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })) : new THREE.Group()
      halo.position.set(x, 0.58, 0.06)
      halo.scale.set(0.3, 0.3, 1)
      spools.add(body, caps, caps2, marks, halo)
      spoolMeshes[f] = { body, halo, x }
    })
  }

  function rowBand(r) {
    // Hilera r (0 = la de abajo) dentro del área tejida del lienzo.
    const top = 26
    const bottom = TEX_H - 26
    const h = (bottom - top) / totalRows
    return { y0: bottom - (r + 1) * h, y1: bottom - r * h, h }
  }

  function draw() {
    if (!ctx) return
    const W = TEX_W
    ctx.fillStyle = '#21383b'
    ctx.fillRect(0, 0, W, TEX_H)
    // Urdimbre (hebras verticales).
    ctx.strokeStyle = 'rgba(244,232,210,0.35)'
    ctx.lineWidth = 2
    const cw = (W - 40) / COLS
    for (let c = 0; c <= COLS * 2; c++) {
      const x = 20 + (c * cw) / 2
      ctx.beginPath()
      ctx.moveTo(x, 8)
      ctx.lineTo(x, TEX_H - 8)
      ctx.stroke()
    }
    const single = fingers.length === 1
    const singleColor = hex(PINCHES[fingers[0]].color)
    // Hileras terminadas: franjas del paisaje tejidas en V.
    rows.forEach((row, r) => {
      const { y0, h } = rowBand(r)
      const sub = Math.max(1, Math.round(h / (cw * 0.62)))
      const sh = h / sub
      const fresh = r === rows.length - 1 ? rising : 1
      for (let s = 0; s < sub; s++) {
        for (let c = 0; c < COLS; c++) {
          const x = 20 + cw * (c + 0.5)
          const y = y0 + sh * (s + 0.5)
          const u = (x - 20) / (W - 40)
          const v = 1 - (y - 26) / (TEX_H - 52)
          let color = pictureAt(u, v)
          if (single) color = mix(mix(singleColor, [40, 40, 40], 0.45), mix(singleColor, [255, 250, 235], 0.4), luminance(color))
          // Mientras sube, pasa del color de su hilo al del paisaje.
          if (fresh < 1) {
            const slot = Math.min(fingers.length - 1, Math.floor((c / COLS) * fingers.length))
            color = mix(hex(PINCHES[row.slots[slot]].color), color, fresh)
          }
          drawV(ctx, x, y - (1 - fresh) * sh * 0.35, cw * 0.98, sh * 0.92, color)
        }
      }
    })
    // Hilera en curso: un tramo por dedo de la lista.
    if (rows.length < totalRows) {
      const { y0, y1, h } = rowBand(rows.length)
      const slotW = (W - 40) / fingers.length
      ctx.fillStyle = 'rgba(255,255,255,0.05)'
      ctx.fillRect(20, y0, W - 40, h)
      current.forEach((f, i) => {
        if (!f) return
        drawSlot(i, f, y0, h, slotW, 1)
      })
      if (active && !current[active.slot]) {
        const f = active.finger
        const x0 = 20 + slotW * active.slot
        const color = hex(PINCHES[f].color)
        if (active.tighten > 0) drawSlot(active.slot, f, y0, h, slotW, active.tighten)
        if (active.loop > 0 && active.tighten < 1) {
          // Lazo: baja del carretel y se abre en un óvalo; al abrir la mano se cierra sobre el punto.
          const cx = x0 + slotW / 2
          const cy = y0 + h / 2
          const r = Math.min(slotW * 0.32, h * 0.9) * active.loop * (1 - active.tighten)
          ctx.save()
          ctx.strokeStyle = rgb(color, 1.1)
          ctx.lineWidth = 6
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(cx, 0)
          ctx.quadraticCurveTo(cx + 10, cy - r - 30, cx, cy - r)
          ctx.stroke()
          ctx.beginPath()
          ctx.ellipse(cx, cy, Math.max(2, r * 0.85), Math.max(2, r), 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, active.loop * 1.05))
          ctx.stroke()
          ctx.restore()
        }
      }
      if (active && active.glow > 0) {
        ctx.save()
        ctx.globalAlpha = active.glow
        ctx.strokeStyle = PINCHES[active.finger].color
        ctx.lineWidth = 4
        ctx.setLineDash([10, 8])
        ctx.strokeRect(20 + slotW * active.slot + 4, y0 + 2, slotW - 8, y1 - y0 - 4)
        ctx.restore()
      }
    }
    // Marco interior.
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'
    ctx.lineWidth = 10
    ctx.strokeRect(0, 0, W, TEX_H)
    tex.needsUpdate = true
  }

  function drawSlot(i, f, y0, h, slotW, amount) {
    const cw = (TEX_W - 40) / COLS
    const per = Math.max(1, Math.round(slotW / cw))
    const sub = Math.max(1, Math.round(h / (cw * 0.62)))
    const sh = h / sub
    const color = hex(PINCHES[f].color)
    for (let s = 0; s < sub; s++) {
      for (let c = 0; c < per; c++) {
        const x = 20 + slotW * i + (slotW / per) * (c + 0.5)
        const y = y0 + sh * (s + 0.5)
        drawV(ctx, x, y, (slotW / per) * 0.98 * (0.6 + 0.4 * amount), sh * 0.92 * (0.6 + 0.4 * amount), color, amount)
      }
    }
    // Muescas del dedo (1 a 4) en la base del tramo.
    if (amount >= 1) {
      const n = PINCHES[f].notches
      ctx.fillStyle = 'rgba(255,250,240,0.95)'
      for (let m = 0; m < n; m++) {
        ctx.beginPath()
        ctx.arc(20 + slotW * (i + 0.5) - ((n - 1) * 14) / 2 + m * 14, y0 + h - Math.min(10, h * 0.18), Math.min(4.5, h * 0.09), 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }

  buildSpools()
  draw()

  return {
    group,
    // Cantidad de hileras previstas y lista de dedos (orden de los tramos y de los carreteles).
    setup({ total = 1, fingers: list = ['indice'] } = {}) {
      totalRows = Math.max(1, Math.floor(total))
      fingers = [...list]
      rows = []
      current = []
      active = null
      rising = 1
      buildSpools()
      dirty = true
    },
    // Reconstruye el tapiz desde un progreso guardado (o la vista previa de la terapista).
    restore({ rowsDone = 0, pointsInRow = 0 } = {}) {
      rows = Array.from({ length: Math.min(rowsDone, totalRows) }, () => ({ slots: [...fingers] }))
      current = fingers.map((f, i) => (i < pointsInRow ? f : null))
      active = null
      rising = 1
      dirty = true
    },
    // Estado de la pinza en curso (posición en la hilera y avance del lazo).
    setActive(next) {
      active = next ? { glow: 0, loop: 0, tighten: 0, ...next } : null
      dirty = true
    },
    // El punto queda fijo (fin de la apertura).
    fixPoint(slot, finger) {
      current[slot] = finger
      active = null
      dirty = true
    },
    // Hilera completa: sube con el peine y se vuelve una franja del paisaje.
    completeRow() {
      rows.push({ slots: [...fingers] })
      current = []
      rising = reduced ? 1 : 0
      dirty = true
    },
    // Pausa a mitad de una pinza: el lazo provisional se deshace.
    undoLoop() {
      active = null
      dirty = true
    },
    setResting() {},
    setReduced(on) {
      reduced = !!on
    },
    celebrate() {
      celebrate = reduced ? 0 : 1
    },
    update(dt) {
      if (rising < 1) {
        rising = Math.min(1, rising + dt / 0.6)
        dirty = true
      }
      beater.position.y = -0.3 + (rising < 1 ? Math.sin(Math.PI * rising) * 0.14 : 0)
      for (const [f, s] of Object.entries(spoolMeshes)) {
        const on = active && active.finger === f ? Math.max(active.glow, active.loop > 0 && active.tighten < 1 ? 0.35 : 0) : 0
        s.body.material.emissiveIntensity = on * 0.9
        if (s.halo.material) s.halo.material.opacity = on * 0.9
        if (active && active.finger === f && active.loop > 0 && active.tighten < 1 && !reduced) s.body.rotation.x += dt * 6
      }
      if (celebrate > 0) celebrate = Math.max(0, celebrate - dt / 2.4)
      group.scale.setScalar(group.userData.baseScale ?? 1)
      if (celebrate > 0) group.scale.multiplyScalar(1 + 0.04 * Math.sin(celebrate * Math.PI))
      if (dirty) {
        draw()
        dirty = false
      }
    },
    get counts() {
      return { rows: rows.length, total: totalRows, points: current.filter(Boolean).length }
    },
    get canvas() {
      return canvas
    },
  }
}
