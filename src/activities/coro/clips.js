// Flexoextensión del codo (Codo · Flexoextensión): clip FlexoextensionCodo · El coro del amanecer.
// Actividad 08, independiente de las anteriores. Una vuelta: BRAZO AL COSTADO → FLEXIÓN → PAUSA
// OPCIONAL → EXTENSIÓN → REGRESO AL COSTADO, con el avatar de cuerpo entero de perfil. Tiempos base a
// 1× del recorte de 3,20 s (3,00 a 6,20 s del video original 08). Lógica pura, sin DOM ni Three.js.
import { REFERENCE } from './reference-data.js'

export const PHASES = ['prep', 'out', 'hold', 'back']
export const PHASE_LABELS = { prep: 'Brazo al costado (inicio)', out: 'Flexión del codo', hold: 'Pausa en flexión', back: 'Extensión y estabilización' }

// Línea de tiempo de la ficha (recorte, 1×): inicio 0–0,20 · flexión 0,20–1,20 (horizontal ≈ 0,67)
// · permanencia 1,20–2,00 (H = 0,80) · extensión 2,00–2,90 (horizontal ≈ 2,53) + estabilización
// 2,90–3,20. El «regreso» incluye las dos últimas. T = 2,40 + H.
export const CLIPS = {
  C: {
    key: 'C',
    clipName: 'FlexoextensionCodo',
    sweepName: 'RecorridoCodo',
    blockName: 'Coro',
    title: 'El coro del amanecer',
    rewardOne: 'nota',
    rewardMany: 'notas',
    timing: { prep: 0.2, out: 1.0, hold: 0.8, back: 1.2 },
    settleSeconds: 0.3,
    source: REFERENCE.clips.C,
  },
}
// Preparación antes de correr el reloj (una frase por vez).
export const PREP_PROMPTS = ['Parate derecho, con los dos pies apoyados', 'Dejá el brazo al costado']
export const START_PROMPT = 'Dejá el brazo al costado'
export const START_PROMPT_PARTIAL = 'Empezá en la posición que acordaste'

// Datos de la actividad (un ejercicio de Rehabita por carpeta).
export const EXERCISE = {
  block: 'C',
  id: '08_coro_del_amanecer',
  slug: '08_coro_del_amanecer',
  title: 'Doblar y estirar el codo',
  activity: 'El coro del amanecer',
  rehabita: 'Codo · Flexoextensión',
  modality: 'coro',
  icon: '🐦',
}
export const BLOCK_ORDER = ['C']
export const SIDES = { derecha: 'Codo derecho', izquierda: 'Codo izquierdo' }
// Postura de la guía (propuesta para que la revise la terapista): siempre de pie.
export const POSTURE = 'De pie, con los dos pies apoyados'

export function normalizeTiming(timing) {
  const t = {}
  for (const key of PHASES) {
    const v = Number(timing?.[key])
    if (!Number.isFinite(v) || v < 0) throw new Error(`Tiempo inválido para la fase ${PHASE_LABELS[key]}.`)
    t[key] = v
  }
  if (t.out <= 0 || t.back <= 0) throw new Error('La ida y el regreso tienen que durar más de 0 s.')
  return t
}

export function timingFor(block, { hold } = {}) {
  const base = CLIPS[block].timing
  return normalizeTiming({ ...base, hold: hold ?? base.hold })
}

export function cycleDuration(timing) {
  const t = normalizeTiming(timing)
  return PHASES.reduce((sum, k) => sum + t[k], 0)
}

// Fase y avance dentro de la fase (0..1). Las fases de duración 0 se saltean (H = 0).
export function phaseAt(time, timing) {
  const t = normalizeTiming(timing)
  let start = 0
  for (const key of PHASES) {
    const d = t[key]
    if (d > 0 && time < start + d) return { phase: key, progress: (time - start) / d, start, duration: d }
    start += d
  }
  return { phase: 'back', progress: 1, start: start - t.back, duration: t.back }
}

export function smootherstep(x) {
  const t = Math.min(Math.max(x, 0), 1)
  return t * t * t * (t * (t * 6 - 15) + 10)
}

// Interpolación cúbica monótona (Fritsch-Carlson) por puntos [x, y] no equiespaciados, con pendiente
// 0 en los extremos: pasa por las marcas sin rebotes ni tirones.
export function keyCurve(points) {
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  const n = points.length
  const h = []
  const d = []
  for (let i = 0; i < n - 1; i++) {
    h.push(xs[i + 1] - xs[i])
    d.push((ys[i + 1] - ys[i]) / h[i])
  }
  const m = new Array(n).fill(0)
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) continue
    const w1 = 2 * h[i] + h[i - 1]
    const w2 = h[i] + 2 * h[i - 1]
    m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
  }
  return (x) => {
    const u = Math.min(Math.max(x, xs[0]), xs[n - 1])
    let i = 0
    while (i < n - 2 && u > xs[i + 1]) i++
    const t = (u - xs[i]) / h[i]
    const t2 = t * t
    const t3 = t2 * t
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1]
  }
}

// «guia»: la línea de tiempo de la ficha. La flexión pasa por la horizontal hacia 0,67 s y la
// extensión hacia 2,53 s (con el recorrido de referencia, 10° → 140°, la horizontal es el 61,5 % del
// arco); la extensión termina a 2,90 s y siguen 0,3 s de estabilización. «video»: la forma leída en
// los fotogramas de la ficha.
export const CURVE_PROFILES = { guia: 'Línea de tiempo de la ficha', video: 'Forma leída en el video' }
const HORIZONTAL_SHARE = (90 - 10) / (140 - 10)
const RETURN_FRACTION = (CLIPS.C.timing.back - CLIPS.C.settleSeconds) / CLIPS.C.timing.back // 0,9 de 1,2 s
const curves = {
  C: {
    guia: {
      out: keyCurve([[0, 0], [(0.67 - 0.2) / 1.0, HORIZONTAL_SHARE], [1, 1]]),
      back: keyCurve([[0, 0], [(2.53 - 2.0) / 1.2, 1 - HORIZONTAL_SHARE], [RETURN_FRACTION, 1], [1, 1]]),
    },
    video: { out: keyCurve(CLIPS.C.source.outKeys), back: keyCurve(CLIPS.C.source.backKeys) },
  },
}

// ---------- recorrido acordado ----------
// Grados de flexión del codo de la guía 3D (no son una medición): 0° = codo extendido del todo. La
// terapista fija por separado el inicio (extensión) y el extremo de flexión. Un arco menor vale una
// vuelta completa: la mano puede detenerse antes del hombro y volver con el codo algo doblado.
export const RANGE_LIMITS = { extensionMin: 5, extensionMax: 70, flexionMin: 40, flexionMax: 145, minArc: 20 }
export const DEFAULT_RANGE = { extension: 10, flexion: 140 }
export function normalizeRange({ extension = DEFAULT_RANGE.extension, flexion = DEFAULT_RANGE.flexion } = {}) {
  const e = Number(extension)
  const f = Number(flexion)
  const L = RANGE_LIMITS
  if (!Number.isFinite(e) || e < L.extensionMin || e > L.extensionMax) throw new Error(`El inicio (extensión) tiene que estar entre ${L.extensionMin}° y ${L.extensionMax}° de flexión.`)
  if (!Number.isFinite(f) || f < L.flexionMin || f > L.flexionMax) throw new Error(`El extremo de flexión tiene que estar entre ${L.flexionMin}° y ${L.flexionMax}°.`)
  if (f - e < L.minArc) throw new Error(`Entre el inicio y la flexión tiene que quedar un recorrido de al menos ${L.minArc}°.`)
  return { extension: e, flexion: f }
}
export function isDefaultRange(range) {
  const r = normalizeRange(range)
  return r.extension === DEFAULT_RANGE.extension && r.flexion === DEFAULT_RANGE.flexion
}
// El inicio es «parcial» cuando el codo ya arranca doblado (más de 25°).
export function isPartialStart(range) {
  return normalizeRange(range).extension > 25
}
export function startAngle(range) {
  return normalizeRange(range).extension
}
// Poses clave de la vuelta: inicio, extremo de flexión y otra vez el inicio.
export function waypoints(range) {
  const r = normalizeRange(range)
  return [r.extension, r.flexion, r.extension]
}

// Avance de la vuelta. «shape» es el avance del arco (0 en el inicio, 1 en el extremo de flexión) y
// «theta» la flexión del codo que se dibuja (grados de la guía).
export function progressAt(block, time, { timing, range = {}, profile = 'guia' } = {}) {
  const t = normalizeTiming(timing ?? CLIPS[block].timing)
  const { phase, progress } = phaseAt(time, t)
  const c = curves[block][profile] ?? curves[block].guia
  let shape = 0
  if (phase === 'out') shape = c.out(progress)
  else if (phase === 'hold') shape = 1
  else if (phase === 'back') shape = 1 - c.back(progress)
  shape = Math.min(Math.max(shape, 0), 1)
  const r = normalizeRange(range)
  return { phase, phaseProgress: progress, shape, theta: r.extension + (r.flexion - r.extension) * shape }
}

// Consignas: una por fase. La flexión dura 1 s a 1×: la consigna se anticipa en el inicio. Si la
// flexión real dura al menos 1,6 s y el extremo acordado se acerca al hombro, en su segunda mitad se
// agrega «Acercá la mano al hombro hasta donde acordaste».
export const PROMPTS = {
  out: 'Doblá el codo',
  reach: 'Acercá la mano al hombro hasta donde acordaste',
  hold: 'Quedate ahí un momento',
  back: 'Bajá la mano despacio',
}
export function promptsFor() {
  return { prep: PROMPTS.out, out: PROMPTS.out, hold: PROMPTS.hold, back: PROMPTS.back }
}
// Rótulos cortos de la secuencia que queda a la vista durante la vuelta.
export function stepLabels() {
  return { out: 'Doblá el codo', hold: 'Quedate', back: 'Bajá la mano' }
}
export function startPrompt(range = {}) {
  return isPartialStart(range) ? START_PROMPT_PARTIAL : START_PROMPT
}

// Consigna de la fase. Con H = 0 no hay fase «hold» y no se pide sostener.
export function promptAt(block, phase, range = {}, { phaseProgress = 0, speed = 1, timing } = {}) {
  if (phase === 'out') {
    const t = normalizeTiming(timing ?? CLIPS[block].timing)
    const longEnough = t.out / speed >= 1.6
    if (longEnough && phaseProgress >= 0.5 && normalizeRange(range).flexion >= 110) return PROMPTS.reach
  }
  return promptsFor(range)[phase]
}

// Tiempo del recorte del video que corresponde al instante del ciclo (para comparar).
export function referenceVideoTime(block, time, timing) {
  const t = normalizeTiming(timing)
  const ref = CLIPS[block].source
  const { phase, progress } = phaseAt(time, t)
  const [w0] = ref.window
  if (phase === 'prep') return w0 + progress * Math.max(0, ref.out[0] - w0)
  if (phase === 'out') return ref.out[0] + progress * (ref.out[1] - ref.out[0])
  if (phase === 'hold') return ref.hold[0] + progress * (ref.hold[1] - ref.hold[0])
  return ref.back[0] + progress * (ref.back[1] - ref.back[0])
}

// Avance del arco leído en el video (0..1) en el instante del ciclo, para el gráfico.
export function measuredShapeAt(block, time, timing) {
  const v = referenceVideoTime(block, time, timing) + REFERENCE.video.cut[0]
  const series = REFERENCE.readings
  if (v <= series[0][0]) return series[0][1]
  for (let i = 1; i < series.length; i++) {
    const [t1, e1] = series[i]
    if (v <= t1) {
      const [t0, e0] = series[i - 1]
      return t1 > t0 ? e0 + ((e1 - e0) * (v - t0)) / (t1 - t0) : e1
    }
  }
  return series.at(-1)[1]
}
