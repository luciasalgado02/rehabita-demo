// La bahía: el delfín, el camino de boyas y el grupo que lo espera. Todo va en la franja del mar,
// por encima del antebrazo (framing.bayLayout): nunca toca, tapa ni persigue la mano.
// - Cada boya (coral, franja blanca y número) es una vuelta completa de la guía.
// - Durante la vuelta: inicio = solo la aleta; supinación = el delfín asoma a la superficie;
//   palma arriba = flota; pronación = se sumerge y nada hacia la boya, adonde llega al final.
// - Al final válido (evento de la rutina): anillo de espuma, la luz de la boya se enciende.
// - Con muchas vueltas se ven solo las boyas próximas (la ventana avanza); el total va en el contador.
// - Movimiento reducido: sin oleaje, sin espuma, sin saltos ni deslizamientos; quedan la luz de la
//   boya y el avance del delfín de boya en boya.
// El agua es el fondo pintado; la línea del agua de cada objeto es un plano de recorte horizontal.
import * as THREE from 'three'
import { windowStart } from './framing.js'

export const BUOY_COLOR = 0xff6f5e // coral
const STRIPE = 0xf7f4ee
const NAVY = '#12343f'

const smooth = (x) => {
  const t = Math.min(Math.max(x, 0), 1)
  return t * t * (3 - 2 * t)
}

// ---------- delfín (geometría propia, de bajo costo) ----------
// Largo 1 a lo largo de +X (cabeza hacia +X), lomo hacia +Y.
function dolphinGeometry() {
  const RINGS = 34
  const AROUND = 16
  const prof = (t) => {
    // radio de la sección (t = 0 punta del hocico, 1 cola)
    if (t < 0.07) return 0.028 + 0.3 * t
    if (t < 0.17) return 0.05 + 0.6 * (t - 0.07) // melón
    if (t < 0.38) return 0.11 + 0.1 * (t - 0.17)
    return Math.max(0.018, 0.131 * Math.pow(Math.max(0, 1 - (t - 0.38) / 0.62), 1.25))
  }
  const pos = []
  const col = []
  const idx = []
  const top = new THREE.Color(0x4d6f86)
  const belly = new THREE.Color(0xdde7ea)
  const c = new THREE.Color()
  for (let i = 0; i <= RINGS; i++) {
    const t = i / RINGS
    const r = prof(t)
    const x = 0.5 - t
    const yOff = t < 0.1 ? -0.012 : 0.006 * Math.sin(t * Math.PI) // hocico apenas hacia abajo
    for (let j = 0; j < AROUND; j++) {
      const a = (j / AROUND) * Math.PI * 2
      const y = Math.cos(a) * r * 1.05 + yOff
      const z = Math.sin(a) * r * 0.86
      pos.push(x, y, z)
      const k = smooth((Math.cos(a) + 0.2) / 0.9)
      c.copy(belly).lerp(top, k)
      col.push(c.r, c.g, c.b)
    }
  }
  for (let i = 0; i < RINGS; i++) {
    for (let j = 0; j < AROUND; j++) {
      const a = i * AROUND + j
      const b = i * AROUND + ((j + 1) % AROUND)
      const d = (i + 1) * AROUND + j
      const e = (i + 1) * AROUND + ((j + 1) % AROUND)
      idx.push(a, d, b, b, d, e)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

function finShape(points) {
  const s = new THREE.Shape()
  s.moveTo(points[0][0], points[0][1])
  for (const [x, y] of points.slice(1)) s.lineTo(x, y)
  s.closePath()
  return new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false, curveSegments: 4 })
}

function buildDolphin(clip) {
  const group = new THREE.Group()
  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0, clippingPlanes: [clip] })
  const finMat = new THREE.MeshStandardMaterial({ color: 0x46667c, roughness: 0.5, clippingPlanes: [clip], side: THREE.DoubleSide })
  group.add(new THREE.Mesh(dolphinGeometry(), skin))
  // Aleta dorsal, curvada hacia atrás.
  const dorsal = new THREE.Mesh(finShape([[0.08, 0], [-0.02, 0.19], [-0.07, 0.2], [-0.12, 0]]), finMat)
  dorsal.position.set(0, 0.1, -0.006)
  group.add(dorsal)
  // Aletas pectorales.
  for (const sgn of [-1, 1]) {
    const pec = new THREE.Mesh(finShape([[0.06, 0], [-0.06, -0.02], [-0.1, -0.1], [0.0, -0.03]]), finMat)
    pec.position.set(0.22, -0.06, sgn * 0.09)
    pec.rotation.x = sgn * 0.9
    group.add(pec)
  }
  // Cola (horizontal).
  const flukes = new THREE.Mesh(finShape([[0, 0], [-0.1, 0.13], [-0.13, 0.11], [-0.07, 0], [-0.13, -0.11], [-0.1, -0.13]]), finMat)
  flukes.rotation.x = Math.PI / 2
  flukes.position.set(-0.48, 0.006, 0)
  group.add(flukes)
  // Ojo.
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), new THREE.MeshStandardMaterial({ color: 0x15222a, roughness: 0.3, clippingPlanes: [clip] }))
  for (const sgn of [-1, 1]) {
    const e = eye.clone()
    e.position.set(0.37, 0.03, sgn * 0.085)
    group.add(e)
  }
  group.userData.flukes = flukes
  return group
}

// ---------- boya ----------
// Número sobre la franja blanca: tinta oscura, sin fondo (la franja hace de fondo). Si la boya ya
// se alcanzó, un subrayado dorado.
function numberTexture(n, lit) {
  const cv = document.createElement('canvas')
  cv.width = 128
  cv.height = 96
  const ctx = cv.getContext('2d')
  ctx.fillStyle = NAVY
  ctx.font = `800 ${n >= 10 ? 70 : 84}px system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(n), 64, 52)
  if (lit) {
    ctx.fillStyle = '#e8a228'
    ctx.fillRect(30, 86, 68, 8)
  }
  const tex = new THREE.CanvasTexture(cv)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function buildBuoy() {
  const clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const g = new THREE.Group()
  const body = new THREE.MeshStandardMaterial({ color: BUOY_COLOR, roughness: 0.55, clippingPlanes: [clip] })
  const white = new THREE.MeshStandardMaterial({ color: STRIPE, roughness: 0.6, clippingPlanes: [clip] })
  // Cuerpo (alto 1): flotador redondeado, franja blanca, mástil corto y luz.
  const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.26, 0.36, 20), body)
  lower.position.y = 0.05
  g.add(lower)
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.3, 0.26, 20), white)
  stripe.position.y = 0.36
  g.add(stripe)
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.305, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), body)
  dome.position.y = 0.49
  g.add(dome)
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.22, 8), white)
  mast.position.y = 0.86
  g.add(mast)
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xd9d4c8, emissive: 0x000000, roughness: 0.4 })
  const light = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), lightMat)
  light.position.y = 0.99
  g.add(light)
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: null, depthTest: false, toneMapped: false }))
  label.renderOrder = 6
  label.position.set(0, 0.36, 0)
  label.scale.set(0.4, 0.3, 1)
  g.add(label)
  // Espuma: dos anillos planos sobre el agua.
  const foamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
  const foam = [0, 1].map(() => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.5, 40).rotateX(-Math.PI / 2), foamMat.clone())
    m.visible = false
    g.add(m)
    return m
  })
  return { group: g, clip, light, lightMat, label, foam, number: 0, lit: null, foamT: -1 }
}

export function createBay() {
  const group = new THREE.Group()
  group.name = 'bahia'
  const dolphinClip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const dolphin = buildDolphin(dolphinClip)
  group.add(dolphin)
  // Grupo que espera al final (tres delfines, con su propio plano de agua).
  const groupClip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  const pod = [0, 1, 2].map(() => {
    const d = buildDolphin(groupClip)
    group.add(d)
    return d
  })
  // Onda suave alrededor del delfín cuando asoma.
  const ripple = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xe8fbff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }))
  group.add(ripple)

  const buoys = []
  let place = null // { layout, toWorld(x, y) → Vector3, unit(scale) → mundo por NDC, fwd }
  let total = 1
  let reached = 0
  let winShown = 1 // primera boya visible (animada al avanzar la ventana)
  let active = { surf: 0, travel: 0 }
  let finale = 0
  let finaleOn = false
  let reduced = false
  let t = 0

  const uOf = (slotIndex) => {
    const L = place.layout
    const v = L.visible
    if (v === 1) return slotIndex < 0 ? 0 : 0.55
    return Math.max(0, 0.2 + (0.78 * slotIndex) / (v - 1))
  }
  const ndcAt = (u) => place.layout.point(u)

  function setup({ total: n, layout, toWorld, unit, fwd }) {
    total = Math.max(1, Math.floor(n))
    place = { layout, toWorld, unit, fwd }
    while (buoys.length < layout.visible) {
      const b = buildBuoy()
      group.add(b.group)
      buoys.push(b)
    }
    buoys.forEach((b, i) => (b.group.visible = i < layout.visible))
    // El número va sobre la cara de la franja que mira a la cámara (no en el eje: desde arriba se
    // vería sobre la cúpula).
    const face = new THREE.Vector3(-fwd.x, 0, -fwd.z)
    if (face.lengthSq() < 1e-6) face.set(0, 0, 1)
    face.normalize().multiplyScalar(0.33)
    for (const b of buoys) b.label.position.set(face.x, 0.36, face.z)
    winShown = windowStart(total, layout.visible, reached)
    refreshLabels(true)
  }

  function refreshLabels(force = false) {
    if (!place) return
    const first = windowStart(total, place.layout.visible, reached)
    for (let i = 0; i < place.layout.visible; i++) {
      const b = buoys[i]
      const n = first + i
      const lit = n <= reached
      if (force || b.number !== n || b.lit !== lit) {
        b.label.material.map?.dispose()
        b.label.material.map = numberTexture(n, lit)
        b.label.material.needsUpdate = true
        b.number = n
        b.lit = lit
      }
    }
  }

  // Ubica un objeto sobre el agua en el punto u del camino; devuelve el punto y la escala.
  function seat(u) {
    const p = ndcAt(u)
    const pos = place.toWorld(p.x, p.y)
    return { pos, size: place.unit * place.layout.nearH * p.scale }
  }

  function headingAt(u) {
    const a = place.toWorld(ndcAt(u).x, ndcAt(u).y)
    const b = place.toWorld(ndcAt(u + 0.02).x, ndcAt(u + 0.02).y)
    const d = b.sub(a)
    d.y = 0
    return d.lengthSq() > 1e-12 ? d.normalize() : new THREE.Vector3(1, 0, 0)
  }

  const _m = new THREE.Matrix4()
  const _q = new THREE.Quaternion()
  function orient(obj, heading, pitch = 0) {
    const X = heading.clone()
    const Y = new THREE.Vector3(0, 1, 0)
    const Z = new THREE.Vector3().crossVectors(X, Y).normalize()
    _m.makeBasis(X, Y, Z)
    obj.quaternion.setFromRotationMatrix(_m)
    obj.quaternion.multiply(_q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), pitch))
  }

  // surf 0 = solo la aleta afuera; 1 = asomado y flotando. dy: salto extra (alto del cuerpo).
  function placeDolphin(d, clip, u, surf, { scale = 1, hop = 0, pitch = 0, swim = 0, back = 0 } = {}) {
    const { pos, size } = seat(u)
    const len = size * 2.5 * scale
    d.scale.setScalar(len)
    const sink = (-0.24 + 0.27 * surf + hop * 0.3) * len
    const heading = headingAt(u)
    // El delfín se detiene un cuerpo antes del punto (la boya queda delante del hocico, sin taparse).
    d.position.copy(pos).add(new THREE.Vector3(0, sink, 0)).addScaledVector(heading, -back * len)
    orient(d, heading, pitch)
    d.userData.flukes.rotation.z = swim
    clip.constant = -pos.y
    return { pos, len }
  }

  function update(dt, { time = 0 } = {}) {
    if (!place) return
    t = time
    const L = place.layout
    // Ventana de boyas: se desliza suave al avanzar (salta sin animación con movimiento reducido).
    const target = windowStart(total, L.visible, reached)
    winShown = reduced ? target : winShown + (target - winShown) * Math.min(1, dt * 3)
    if (Math.abs(winShown - target) < 1e-3) winShown = target
    const bob = reduced ? 0 : 1
    for (let i = 0; i < L.visible; i++) {
      const b = buoys[i]
      const n = Math.round(target) + i
      const slot = n - winShown
      const { pos, size } = seat(uOf(slot))
      const sway = bob * Math.sin(t * 1.3 + n * 1.7)
      b.group.position.copy(pos).add(new THREE.Vector3(0, size * (0.02 * sway - 0.05), 0))
      b.group.scale.setScalar(size)
      b.group.rotation.set(0.04 * sway, 0, 0.05 * Math.sin(t * 1.1 + n))
      b.clip.constant = -pos.y
      const lit = n <= reached
      b.lightMat.emissive.setHex(lit ? 0xffc65a : 0x000000)
      b.lightMat.color.setHex(lit ? 0xfff0c0 : 0xd9d4c8)
      // Espuma: dos anillos que se abren y se desvanecen (1,2 s).
      if (b.foamT >= 0) {
        b.foamT += dt
        b.foam.forEach((f, k) => {
          const a = (b.foamT - k * 0.25) / 1.2
          f.visible = a > 0 && a < 1
          if (f.visible) {
            f.scale.setScalar(1 + 1.6 * a)
            f.material.opacity = 0.85 * (1 - a)
            f.position.y = 0.06 - (sway * 0.02)
          }
        })
        if (b.foamT > 1.6) {
          b.foamT = -1
          b.foam.forEach((f) => (f.visible = false))
        }
      }
    }
    // Delfín: de la última boya alcanzada (o del punto de partida) a la próxima.
    const anchor = reached - winShown // lugar de la última boya alcanzada (−1 = partida)
    const done = reached >= total
    const u0 = reached === 0 ? 0 : uOf(anchor)
    const u1 = done ? L.group.u : uOf(anchor + 1)
    const travel = done ? finale : active.travel
    const u = u0 + (u1 - u0) * travel
    const surf = done ? Math.max(active.surf, finale) : active.surf
    const hop = reduced ? 0 : 0.6 * Math.sin(Math.PI * Math.min(1, active.surf)) * (active.rising ? 1 : 0)
    const pitch = reduced ? 0 : (active.rising ? 0.35 : active.diving ? -0.3 : 0) * Math.sin(Math.PI * Math.min(1, surf))
    const swim = reduced ? 0 : 0.25 * Math.sin(t * 6)
    const { pos, len } = placeDolphin(dolphin, dolphinClip, u, surf, { hop, pitch, swim, back: done ? 0 : 0.62 })
    ripple.visible = !reduced && surf > 0.05
    ripple.position.set(dolphin.position.x, pos.y + 0.0005, dolphin.position.z)
    ripple.scale.setScalar(len * (0.7 + 0.15 * Math.sin(t * 2)))
    ripple.material.opacity = 0.22 * Math.min(1, surf)
    // Grupo: visible cuando la última boya entra en la ventana. Aletas que esperan; al final asoman.
    const lastSlot = total - winShown
    const showPod = lastSlot <= L.visible - 1 + 1e-6
    pod.forEach((d, k) => {
      d.visible = showPod
      if (!showPod) return
      const pu = L.group.u + 0.05 * (k - 1)
      const offset = [0.03, -0.035, 0.0][k]
      const s = finaleOn ? smooth(finale * 1.4 - k * 0.15) : 0
      placeDolphin(d, groupClip, pu + offset * 0.3, s, { scale: 0.85, hop: reduced ? 0 : 0.4 * Math.sin(Math.PI * s), swim: reduced ? 0 : 0.2 * Math.sin(t * 5 + k) })
      d.position.y += (reduced ? 0 : 0.03 * Math.sin(t * 1.7 + k * 2)) * len
    })
    if (showPod) groupClip.constant = -seat(L.group.u).pos.y
    if (finaleOn && finale < 1) finale = reduced ? 1 : Math.min(1, finale + dt / 2.2)
  }

  return {
    group,
    setup,
    update,
    // surf 0..1, travel 0..1; rising/diving dan la inclinación del cuerpo.
    setActive(next = {}) {
      active = { surf: next.surf ?? 0, travel: next.travel ?? 0, rising: !!next.rising, diving: !!next.diving }
    },
    reach(index, { instant = reduced } = {}) {
      reached = Math.max(reached, index + 1)
      refreshLabels()
      const first = windowStart(total, place.layout.visible, reached)
      const b = buoys[index + 1 - first]
      if (b && !instant) b.foamT = 0
      if (reached >= total) finaleOn = true
    },
    restore({ reached: r = 0 } = {}) {
      reached = Math.min(total, Math.max(0, r))
      finaleOn = reached >= total && total > 0 && r > 0
      finale = finaleOn ? 1 : 0
      winShown = place ? windowStart(total, place.layout.visible, reached) : 1
      for (const b of buoys) {
        b.foamT = -1
        b.foam.forEach((f) => (f.visible = false))
      }
      refreshLabels(true)
    },
    setReduced(value) {
      reduced = !!value
    },
    get counts() {
      return { reached, total, firstVisible: place ? windowStart(total, place.layout.visible, reached) : 1, visible: place?.layout.visible ?? 0, finale: +finale.toFixed(2) }
    },
    // Cajas (mundo) de lo que se ve de las boyas y del delfín (solo lo que está sobre el agua, sin
    // la espuma pasajera), para comprobar que no tocan la mano.
    boxes() {
      group.updateMatrixWorld(true)
      const above = (root, clip) => {
        const box = new THREE.Box3()
        root.traverse((o) => {
          if (!o.isMesh || !o.visible || o.parent?.visible === false || o.material?.transparent) return
          box.union(new THREE.Box3().setFromObject(o))
        })
        if (!box.isEmpty()) box.min.y = Math.max(box.min.y, -clip.constant)
        return box
      }
      const out = []
      for (let i = 0; i < (place?.layout.visible ?? 0); i++) out.push(above(buoys[i].group, buoys[i].clip))
      out.push(above(dolphin, dolphinClip))
      return out.filter((b) => !b.isEmpty() && b.max.y > b.min.y)
    },
    dolphinPosition() {
      return dolphin.position.clone()
    },
  }
}
