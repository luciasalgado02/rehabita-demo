// Rincón del zorro de «La bufanda del zorro»: el zorro de «El puente de colores», sentado en la
// nieve junto a una bufanda que cuelga de una rama y se teje de a una franja por vuelta. Todo vive
// en un plano de frente a la cámara, en el rincón que decide framing.js (al costado o arriba), así
// nunca toca ni tapa la mano ni la muñeca. Nadie agarra lana ni maneja agujas: el tejido es una
// recompensa visual que avanza solo con la guía.
// - Ida (hacia el meñique): el hilo cruza la fila desde un borde, en el mismo sentido en pantalla que
//   la mano, y deja una hebra. Permanencia: espera en el otro borde. Regreso: vuelve al inicio.
// - Fin de vuelta (lo avisa ExercisePlayer o la rutina): la fila queda tejida.
// - Descanso entre series: el zorro se prueba la bufanda y se la acomoda.
// - Final: la bufanda queda con flecos y el zorro da unos pasos con ella puesta.
// Con movimiento reducido no hay nieve, pasos ni vaivén: la fila se teje sin transición.
import * as THREE from 'three'
import { firstRow } from './framing.js'

export const PALETTES = {
  'mostaza-rojo': { label: 'Mostaza y rojo', a: 0xd9a12b, b: 0xb7352b },
  'turquesa-crema': { label: 'Turquesa y crema', a: 0x2a9d96, b: 0xf1e3c4 },
}

// Textura de punto (filas de «V» claras sobre transparente) que se tiñe con el color de la lana.
function knitTexture() {
  const c = document.createElement('canvas')
  c.width = 64
  c.height = 32
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, 64, 32)
  ctx.strokeStyle = 'rgba(0,0,0,0.22)'
  ctx.lineWidth = 3
  for (let x = 0; x < 64; x += 16) {
    for (const y of [0, 16]) {
      ctx.beginPath()
      ctx.moveTo(x + 2, y + 2)
      ctx.lineTo(x + 8, y + 14)
      ctx.lineTo(x + 14, y + 2)
      ctx.stroke()
    }
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// ---------- zorro (el mismo de «El puente de colores», sentado) ----------
function buildFox() {
  const group = new THREE.Group()
  const body = new THREE.Group()
  group.add(body)
  const orange = new THREE.MeshStandardMaterial({ color: 0xe8742a, roughness: 0.75 })
  const cream = new THREE.MeshStandardMaterial({ color: 0xfbf1e1, roughness: 0.8 })
  const dark = new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 0.8 })
  const add = (geo, mat, x, y, z, parent = body) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    parent.add(m)
    return m
  }
  // Mira hacia +X. Sentado: el torso inclinado hacia arriba.
  const torso = add(new THREE.SphereGeometry(0.075, 16, 12), orange, -0.01, 0.13, 0)
  torso.scale.set(1.15, 1.35, 0.95)
  const chest = add(new THREE.SphereGeometry(0.055, 12, 10), cream, 0.04, 0.15, 0)
  chest.scale.set(0.8, 1.3, 0.9)
  const head = new THREE.Group()
  head.position.set(0.05, 0.27, 0)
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
  const tail = new THREE.Group()
  tail.position.set(-0.08, 0.05, 0)
  body.add(tail)
  const tailBase = add(new THREE.SphereGeometry(0.045, 12, 10), orange, -0.06, 0.02, 0.02, tail)
  tailBase.scale.set(1.9, 0.85, 0.85)
  const tip = add(new THREE.SphereGeometry(0.03, 10, 8), cream, -0.14, 0.035, 0.02, tail)
  tip.scale.set(1.3, 0.9, 0.9)
  const legs = []
  for (const [x, z, len] of [[0.05, 0.03, 0.12], [0.05, -0.03, 0.12], [-0.05, 0.04, 0.06], [-0.05, -0.04, 0.06]]) {
    const pivot = new THREE.Group()
    pivot.position.set(x, 0.1, z)
    body.add(pivot)
    add(new THREE.CylinderGeometry(0.012, 0.01, len, 6), dark, 0, -len / 2 + 0.01, 0, pivot)
    legs.push(pivot)
  }
  // Bufanda puesta (aparece cuando el zorro se la prueba): cuello y una punta que cuelga.
  const scarfMats = [new THREE.MeshStandardMaterial({ roughness: 0.95 }), new THREE.MeshStandardMaterial({ roughness: 0.95 })]
  const neck = new THREE.Group()
  neck.position.set(0.035, 0.225, 0)
  body.add(neck)
  for (let i = 0; i < 4; i++) {
    const ring = add(new THREE.TorusGeometry(0.047 - i * 0.002, 0.011, 8, 18), scarfMats[i % 2], 0, -i * 0.012, 0, neck)
    ring.rotation.x = Math.PI / 2
  }
  const end = add(new THREE.BoxGeometry(0.03, 0.09, 0.012), scarfMats[0], 0.035, -0.07, 0.03, neck)
  end.rotation.z = 0.15
  neck.visible = false
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.13, 20), new THREE.MeshBasicMaterial({ color: 0x0b2a33, transparent: true, opacity: 0.28, depthWrite: false }))
  shadow.rotation.x = -Math.PI / 2
  shadow.scale.set(1.2, 0.6, 1)
  shadow.position.y = 0.002
  group.add(shadow)
  return { group, body, head, tail, legs, neck, end, scarfMats }
}

export function createForest() {
  const group = new THREE.Group()
  group.name = 'rincon_del_zorro'
  const diorama = new THREE.Group() // mira a la cámara; sus ejes X/Y son los de la pantalla
  group.add(diorama)
  const knit = knitTexture()
  const fox = buildFox()
  diorama.add(fox.group)

  // Rama de la que cuelga la bufanda.
  const branchMat = new THREE.MeshStandardMaterial({ color: 0x6b4428, roughness: 0.9 })
  const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 8), branchMat)
  branch.rotation.z = Math.PI / 2
  diorama.add(branch)
  const snowCap = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xf4f8fb, roughness: 0.6 }))
  diorama.add(snowCap)

  // Filas de la bufanda, hebra, ovillo y flecos.
  const rowsGroup = new THREE.Group()
  diorama.add(rowsGroup)
  const yarnMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })
  const yarn = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), yarnMat)
  yarn.renderOrder = 3
  diorama.add(yarn)
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), new THREE.MeshStandardMaterial({ roughness: 0.95 }))
  diorama.add(ball)
  const fringe = new THREE.Group()
  diorama.add(fringe)

  // Nieve: copos suaves detrás de todo (nunca sobre la mano: van en el plano del rincón).
  const SNOW = 70
  const snowGeo = new THREE.BufferGeometry()
  snowGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(SNOW * 3), 3))
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1, transparent: true, opacity: 0.8, depthWrite: false, sizeAttenuation: true }))
  diorama.add(snow)
  const flakes = Array.from({ length: SNOW }, (_, i) => ({ x: ((i * 0.6180339) % 1), y: ((i * 0.41421) % 1), s: 0.4 + ((i * 0.7548) % 1) * 0.6 }))

  let rows = []
  let total = 1
  let knitted = 0
  let first = 0
  let layout = null
  let unitX = 1
  let unitY = 1
  let sign = 1
  let reduced = false
  let palette = PALETTES['mostaza-rojo']
  let thread = { lay: 0, active: false }
  let rest = 0 // 0..1: el zorro con la bufanda puesta durante el descanso
  let resting = false
  let finale = 0
  let finaleOn = false
  let pop = 0
  let foxBase = new THREE.Vector3()
  let foxScale = 1

  // NDC → coordenadas locales del diorama (origen en el centro del rincón).
  let origin = { x: 0, y: 0 }
  const L = (x, y) => new THREE.Vector3((x - origin.x) * unitX, (y - origin.y) * unitY, 0)

  function colorFor(i) {
    return i % 2 === 0 ? palette.a : palette.b
  }

  function placeRows() {
    first = firstRow(total, layout.rowsShown, Math.min(knitted, total - 1))
    rows.forEach((r, i) => {
      const k = i - first
      const visible = k >= 0 && k < layout.rowsShown
      r.mesh.visible = visible
      r.outline.visible = visible && i >= knitted
      if (!visible) return
      const rr = layout.rowRect(i, first)
      const c = L((rr.x0 + rr.x1) / 2, (rr.y0 + rr.y1) / 2)
      const w = (rr.x1 - rr.x0) * unitX
      const h = (rr.y1 - rr.y0) * unitY
      r.mesh.position.copy(c)
      r.mesh.scale.set(w, h * 0.94, 1)
      r.outline.position.copy(c)
      r.outline.scale.set(w, h * 0.94, 1)
      r.mesh.material.map.repeat.set(Math.max(1, Math.round((w / h) * 1.2)), 1)
    })
  }

  function paintRows() {
    rows.forEach((r, i) => {
      r.mesh.material.color.setHex(colorFor(i))
      const done = i < knitted
      r.mesh.material.opacity = done ? 1 : 0
    })
    for (const [i, m] of fox.scarfMats.entries()) m.color.setHex(i % 2 === 0 ? palette.a : palette.b)
    ball.material.color.setHex(colorFor(knitted))
    yarnMat.color.setHex(colorFor(knitted))
    fringe.children.forEach((f, i) => f.material.color.setHex(colorFor(i)))
  }

  function buildFringe() {
    for (const f of fringe.children) f.geometry.dispose()
    fringe.clear()
    const s = layout.scarf
    const n = 7
    for (let i = 0; i < n; i++) {
      const x = s.x0 + ((s.x1 - s.x0) * (i + 0.5)) / n
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: palette.a, toneMapped: false }))
      m.scale.set(0.012 * unitX, 0.06 * unitY, 1)
      m.position.copy(L(x, s.y0 - 0.03))
      fringe.add(m)
    }
    fringe.visible = false
  }

  function setup({ total: n, layout: lay, toWorld, unit, aspect, cameraQuaternion, side }) {
    total = Math.max(1, Math.floor(n))
    layout = lay
    sign = side === 'izquierda' ? -1 : 1
    unitY = unit
    unitX = unit * aspect
    const c = lay.corner
    origin = { x: (c.x0 + c.x1) / 2, y: (c.y0 + c.y1) / 2 }
    diorama.position.copy(toWorld(origin.x, origin.y))
    diorama.quaternion.copy(cameraQuaternion)
    // Filas nuevas (se liberan las anteriores).
    for (const r of rows) {
      rowsGroup.remove(r.mesh, r.outline)
      r.mesh.geometry.dispose()
      r.mesh.material.map.dispose()
      r.mesh.material.dispose()
      r.outline.geometry.dispose()
      r.outline.material.dispose()
    }
    rows = Array.from({ length: total }, () => {
      const map = knit.clone()
      map.needsUpdate = true
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, transparent: true, opacity: 0, toneMapped: false, depthWrite: false }))
      mesh.renderOrder = 2
      const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1)), new THREE.LineBasicMaterial({ color: 0xdfeef2, transparent: true, opacity: 0.35 }))
      rowsGroup.add(mesh, outline)
      return { mesh, outline }
    })
    knitted = Math.min(knitted, total)
    // Rama arriba de la bufanda, con un poco de nieve.
    const s = lay.scarf
    const bw = (s.x1 - s.x0) * 1.5 * unitX
    branch.position.copy(L((s.x0 + s.x1) / 2, s.y1 + 0.02))
    branch.scale.set(0.012 * unitY, bw, 0.012 * unitY)
    snowCap.position.copy(branch.position).add(new THREE.Vector3(0, 0.012 * unitY, 0))
    snowCap.scale.set(bw * 0.8, 0.008 * unitY, 0.02 * unitY)
    // Zorro: sentado en la nieve, de tres cuartos y mirando a la bufanda.
    const f = lay.fox
    foxScale = (f.h * unitY) / 0.33
    foxBase = L(f.x, f.y)
    fox.group.scale.setScalar(foxScale)
    fox.group.position.copy(foxBase)
    const toScarf = (s.x0 + s.x1) / 2 < f.x ? -1 : 1
    fox.group.rotation.set(0.25, toScarf < 0 ? Math.PI - 0.6 : 0.6, 0)
    ball.scale.setScalar(Math.min(0.035 * unitY, (s.x1 - s.x0) * unitX * 0.12))
    buildFringe()
    placeRows()
    paintRows()
    placeThread()
    // Nieve en todo el rincón.
    const pos = snowGeo.attributes.position
    snow.material.size = 0.012 * unitY
    for (let i = 0; i < SNOW; i++) pos.setXYZ(i, 0, 0, -0.01)
    pos.needsUpdate = true
  }

  // Hebra de la fila en curso: del borde de inicio hasta el ovillo.
  function placeThread() {
    if (!layout) return
    const idx = Math.min(knitted, total - 1)
    const visible = knitted < total && thread.active
    yarn.visible = visible && thread.lay > 0.001
    ball.visible = knitted < total
    const rr = layout.rowRect(idx, first)
    const yMid = (rr.y0 + rr.y1) / 2
    // La mano derecha va hacia el meñique a la derecha de la pantalla: el hilo arranca a la izquierda.
    const xs = sign > 0 ? rr.x0 : rr.x1
    const xe = sign > 0 ? rr.x1 : rr.x0
    const x = xs + (xe - xs) * thread.lay
    const a = L(xs, yMid)
    const b = L(x, yMid)
    yarn.position.copy(a).lerp(b, 0.5)
    yarn.scale.set(Math.max(1e-4, Math.abs(b.x - a.x)), Math.max(0.004 * unitY, (rr.y1 - rr.y0) * unitY * 0.18), 1)
    ball.position.copy(thread.active ? b : a)
    ball.position.z = 0.01 * unitY
    // La fila en curso se ve a medio tejer mientras el hilo trabaja.
    const r = rows[idx]
    if (r && idx >= knitted) r.mesh.material.opacity = thread.active ? 0.18 + 0.22 * thread.lay : 0
  }

  function update(dt, { time = 0 } = {}) {
    if (!layout) return
    // Nieve.
    snow.visible = !reduced
    if (!reduced) {
      const c = layout.corner
      const W = c.x1 - c.x0
      const H = c.y1 - c.y0
      const pos = snowGeo.attributes.position
      for (let i = 0; i < SNOW; i++) {
        const f = flakes[i]
        f.y = (f.y + dt * 0.05 * f.s) % 1
        const x = c.x0 + W * ((f.x + 0.03 * Math.sin(time * 0.6 + i)) % 1)
        const y = c.y1 - H * f.y
        const p = L(x, y)
        pos.setXYZ(i, p.x, p.y, -0.02 * unitY)
      }
      pos.needsUpdate = true
    }
    // Fila recién tejida: un pequeño brillo de lana (sin destellos).
    if (pop > 0) {
      pop = Math.max(0, pop - dt / 0.5)
      const r = rows[knitted - 1]
      if (r) r.mesh.scale.z = 1
    }
    // Zorro: respira, mueve la cola; en el descanso se acomoda la bufanda; al final camina.
    const t = time
    fox.tail.rotation.z = reduced ? 0.1 : 0.1 + 0.12 * Math.sin(t * 1.8)
    fox.head.rotation.z = reduced ? 0 : 0.04 * Math.sin(t * 0.9)
    const wantRest = resting ? 1 : 0
    rest += (wantRest - rest) * Math.min(1, dt * (reduced ? 100 : 3))
    fox.neck.visible = rest > 0.05 || knitted >= total || finaleOn
    if (resting && !reduced) {
      fox.head.rotation.y = 0.35 * Math.sin(t * 1.4)
      fox.legs[0].rotation.z = 0.9 + 0.25 * Math.sin(t * 3)
    } else {
      fox.head.rotation.y *= 0.9
      fox.legs[0].rotation.z *= 0.85
    }
    if (finaleOn) {
      finale = Math.min(1, finale + (reduced ? 1 : dt / 2.2))
      const steps = reduced ? 0 : finale
      const dir = fox.group.rotation.y > Math.PI / 2 ? 1 : -1 // se aleja de la bufanda
      fox.group.position.copy(foxBase).add(new THREE.Vector3(-dir * steps * 0.08 * unitX, (reduced ? 0 : 0.015 * unitY * Math.abs(Math.sin(steps * Math.PI * 5))), 0))
      fox.legs.forEach((leg, i) => {
        leg.rotation.z = reduced || finale >= 1 ? 0 : 0.3 * Math.sin(finale * 24 + (i % 3 === 0 ? 0 : Math.PI))
      })
      fringe.visible = true
    }
  }

  return {
    group,
    setup,
    update,
    // Estado del hilo en la vuelta: lay 0..1 (0 = borde de inicio, 1 = el otro borde).
    setThread({ lay = 0, active = false } = {}) {
      thread = { lay: Math.min(Math.max(lay, 0), 1), active }
      placeThread()
    },
    // Fila «index» (0..total−1) tejida. Idempotente.
    knit(index, { instant = false } = {}) {
      if (index < knitted || index >= total) return
      knitted = index + 1
      pop = instant || reduced ? 0 : 1
      thread = { lay: 0, active: false }
      placeRows()
      paintRows()
      placeThread()
    },
    restore({ knitted: k = 0 } = {}) {
      knitted = Math.min(Math.max(0, k), total)
      finale = 0
      finaleOn = false
      resting = false
      rest = 0
      fox.group.position.copy(foxBase)
      fringe.visible = false
      thread = { lay: 0, active: false }
      placeRows()
      paintRows()
      placeThread()
    },
    setResting(on) {
      resting = !!on
    },
    celebrate() {
      finaleOn = true
      finale = reduced ? 1 : 0
    },
    setPalette(name) {
      palette = PALETTES[name] ?? PALETTES['mostaza-rojo']
      paintRows()
    },
    get palette() {
      return Object.keys(PALETTES).find((k) => PALETTES[k] === palette)
    },
    setReduced(value) {
      reduced = !!value
    },
    get counts() {
      return { total, knitted, first, shown: layout?.rowsShown ?? 0, finale: finaleOn }
    },
    // Cajas (mundo) de lo que se ve del rincón, para comprobar que no toca la mano.
    boxes() {
      const out = []
      group.updateMatrixWorld(true)
      group.traverse((o) => {
        if (!(o.isMesh || o.isLineSegments) || !o.visible) return
        let p = o.parent
        while (p) {
          if (!p.visible) return
          p = p.parent
        }
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox()
        out.push(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld))
      })
      return out
    },
    dispose() {
      knit.dispose()
    },
  }
}
