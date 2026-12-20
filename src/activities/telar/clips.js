// Prensiones de la mano (Mano · Prensiones · oposición del pulgar, dedo por dedo): El telar del sol.
// Actividad 09, independiente de las anteriores. Cuatro pinzas: el pulgar se encuentra con la yema del
// índice, del medio, del anular y del meñique, una por vez. Cada pinza teje un punto en el telar; cada
// hilera son las pinzas de la lista acordada, en orden.
// Lógica pura, sin DOM ni Three.js.

export const FINGERS = ['indice', 'medio', 'anular', 'menique']
export const FINGER_NAMES = { indice: 'Índice', medio: 'Medio', anular: 'Anular', menique: 'Meñique' }

// Cada pareja tiene su clip en el modelo (assets/mano.glb), su hilo y una marca de forma propia para
// distinguirla sin color ni sonido: el nombre del dedo, la silueta con la pareja marcada y la cantidad
// de muescas del punto (1 a 4).
export const PINCHES = {
  indice: { finger: 'indice', clipName: 'PinzaIndice', thread: 'coral', color: '#f07b67', notches: 1 },
  medio: { finger: 'medio', clipName: 'PinzaMedio', thread: 'turquesa', color: '#3cc4bb', notches: 2 },
  anular: { finger: 'anular', clipName: 'PinzaAnular', thread: 'ciruela', color: '#9a5596', notches: 3 },
  menique: { finger: 'menique', clipName: 'PinzaMenique', thread: 'dorado', color: '#e5b13c', notches: 4 },
}

// Línea de tiempo de una pinza a 1×: anticipación 0–0,3 · acercamiento 0,3–1,0 · permanencia
// 1,0–1,0+H · apertura 1,0+H–1,5+H. El punto queda fijo al terminar la apertura.
export const PHASES = ['anticipation', 'approach', 'hold', 'open']
export const PHASE_LABELS = { anticipation: 'Anticipación', approach: 'Acercamiento', hold: 'Permanencia', open: 'Apertura' }
export const BASE_TIMING = { anticipation: 0.3, approach: 0.7, open: 0.5 }
export const DEFAULT_HOLD = 0.5
export const HOLD_LIMITS = { min: 0, max: 5 }

// Rango por pareja: porcentaje del recorrido de la guía. 100 = las yemas se tocan (contacto); menos
// de 100 = se acercan hasta donde se acordó y queda un hueco. Valores de la guía 3D, no mediciones.
export const RANGE_LIMITS = { min: 40, max: 100 }
export const DEFAULT_RANGE = 100

export function normalizeHold(hold) {
  const h = Number(hold ?? DEFAULT_HOLD)
  if (!Number.isFinite(h) || h < HOLD_LIMITS.min || h > HOLD_LIMITS.max) throw new Error(`La permanencia tiene que estar entre ${HOLD_LIMITS.min} y ${HOLD_LIMITS.max} s.`)
  return h
}
export function timingFor(hold = DEFAULT_HOLD) {
  return { ...BASE_TIMING, hold: normalizeHold(hold) }
}
// Duración de una pinza a 1× (segundos de animación): 1,5 + H.
export function pinchDuration(hold = DEFAULT_HOLD) {
  const t = timingFor(hold)
  return t.anticipation + t.approach + t.hold + t.open
}

// Fase y avance dentro de la fase (0..1). Con H = 0 la permanencia se saltea.
export function phaseAt(time, hold = DEFAULT_HOLD) {
  const t = timingFor(hold)
  let start = 0
  for (const key of PHASES) {
    const d = t[key]
    if (d > 0 && time < start + d) return { phase: key, progress: Math.max(0, (time - start) / d), start, duration: d }
    start += d
  }
  return { phase: 'open', progress: 1, start: start - t.open, duration: t.open }
}

export function smootherstep(x) {
  const t = Math.min(Math.max(x, 0), 1)
  return t * t * t * (t * (t * 6 - 15) + 10)
}

export function normalizeRange(value) {
  const r = Number(value ?? DEFAULT_RANGE)
  if (!Number.isFinite(r) || r < RANGE_LIMITS.min || r > RANGE_LIMITS.max) throw new Error(`El rango de cada pareja tiene que estar entre ${RANGE_LIMITS.min} % y ${RANGE_LIMITS.max} %.`)
  return Math.round(r)
}
export const isContact = (range) => normalizeRange(range) >= 100
export const closureMax = (range) => normalizeRange(range) / 100

// Estado de la pinza en un instante (segundos de animación a 1×):
// k = cierre (0 reposo, kmax máximo acercamiento de la pareja), lift = anticipación (el dedo se
// despega apenas y las yemas se iluminan), loop = lazo del telar (0 nada, 1 formado), tighten =
// cuánto se ajustó el lazo en la apertura (1 = punto en V).
export function pinchAt(time, { hold = DEFAULT_HOLD, range = DEFAULT_RANGE } = {}) {
  const kmax = closureMax(range)
  const p = phaseAt(time, hold)
  let k = 0
  let lift = 0
  let loop = 0
  let tighten = 0
  let glow = 0
  if (p.phase === 'anticipation') {
    lift = smootherstep(p.progress)
    glow = Math.sin(Math.PI * Math.min(1, p.progress * 1.1)) * 0.6 + 0.4 * p.progress
  } else if (p.phase === 'approach') {
    const s = smootherstep(p.progress)
    k = kmax * s
    lift = 1 - s
    glow = Math.max(0, 1 - p.progress * 2.5)
    loop = s
  } else if (p.phase === 'hold') {
    k = kmax
    loop = 1
  } else {
    const s = smootherstep(p.progress)
    k = kmax * (1 - s)
    loop = 1
    tighten = s
  }
  return { ...p, k, kmax, lift, loop, tighten, glow }
}

// ---------- textos de la pantalla ----------
export const WELCOME = { title: '¿Tejemos un amanecer punto por punto?', example: 'Ver ejemplo', start: 'Empezar' }
export const PREP_PROMPTS = ['Dejá la mano suelta. Seguí el recorrido que acordaste con tu terapista', 'Si sentís dolor o malestar, pará y consultá a tu terapista antes de seguir']
const APPROACH = {
  indice: 'Acercá el índice al pulgar',
  medio: 'Acercá el dedo medio al pulgar',
  anular: 'Acercá el anular al pulgar',
  menique: 'Acercá el meñique hasta donde acordaste',
}
const ANNOUNCE = { indice: 'Acercá el índice al pulgar', medio: 'Ahora, el medio', anular: 'Ahora, el anular', menique: 'Ahora, el meñique' }
export const HOLD_PROMPT = 'Formá una O suave'
export const OPEN_PROMPT = 'Separá las yemas'
export const PARTIAL_APPROACH = 'Acercá las yemas hasta donde acordaste'
export const PARTIAL_OPEN = 'Volvé a separar'
export const REST_PROMPT = 'Descansá un momento'
export const END_TITLE = '¡Salió el sol en tu tapiz!'
export const EARLY_TITLE = 'Guardamos tu tejido. Podés descansar'
export const POINT_TOAST = 'Un punto más'
export const ROW_TOAST = '¡Una hilera más!'

// Consigna de cada fase. «first» = primera pinza de la hilera (el índice se anuncia con su propia
// consigna; los demás, con «Ahora, el …»).
export function promptFor(finger, phase, { range = DEFAULT_RANGE, first = false } = {}) {
  const contact = isContact(range)
  if (phase === 'anticipation') return first || finger === 'indice' ? APPROACH[finger] : ANNOUNCE[finger]
  if (phase === 'approach') return contact ? APPROACH[finger] : PARTIAL_APPROACH
  if (phase === 'hold') return contact ? HOLD_PROMPT : PARTIAL_APPROACH
  return contact ? OPEN_PROMPT : PARTIAL_OPEN
}

// Datos de la actividad (un ejercicio de Rehabita por carpeta).
export const EXERCISE = {
  block: 'P',
  id: '09_telar_del_sol',
  slug: '09_telar_del_sol',
  title: 'Juntar el pulgar con cada dedo',
  activity: 'El telar del sol',
  rehabita: 'Mano · Prensiones',
  icon: '🧶',
}
export const SIDES = { derecha: 'Mano derecha', izquierda: 'Mano izquierda', ambas: 'Las dos manos' }
