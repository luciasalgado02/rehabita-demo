// Abrir y cerrar la mano (Mano · Puños): clip PunoAbrirCerrar · La noche de los faroles.
// Actividad 05, independiente del muelle, del jardín, del valle y del puente.
// Una vuelta: PUÑO SUAVE → MANO ABIERTA → PUÑO SUAVE. Tiempos base a 1× del recorte de 4,00 s
// (2,00 a 6,00 s del video original 05). Lógica pura, sin DOM ni Three.js.
import { REFERENCE } from './reference-data.js'
import { smootherstep } from '../shared/easing.js'

export const PHASES = ['prep', 'out', 'hold', 'back']
export const PHASE_LABELS = { prep: 'Puño inicial', out: 'Apertura', hold: 'Mano abierta', back: 'Cierre y estabilización' }

// Marcas del recorte: puño 0–0,70 · apertura 0,70–1,10 · mano abierta 1,10–2,40 (H = 1,30) ·
// cierre 2,40–3,50 + estabilización 3,50–4,00 (el «regreso» incluye los dos). T = 2,70 + H.
export const CLIPS = {
  P: {
    key: 'P',
    clipName: 'PunoAbrirCerrar',
    blockName: 'Faroles',
    title: 'La noche de los faroles',
    rewardOne: 'farol',
    rewardMany: 'faroles',
    timing: { prep: 0.7, out: 0.4, hold: 1.3, back: 1.6 },
    settleSeconds: 0.5,
    source: REFERENCE.clips.P,
    prompts: {
      // La apertura dura 0,4 s: la consigna se anticipa en el puño inicial.
      prep: 'Abrí la mano',
      out: ['Abrí la mano'],
      hold: 'Dejala abierta un momento',
      back: 'Volvé a cerrar sin apretar',
    },
  },
}
// Antes de correr el reloj se presenta la primera postura.
export const START_PROMPT = 'Cerrá la mano suavemente'
export const START_PROMPT_PARTIAL = 'Empezá como acordaste con tu terapista'

// Datos de la actividad (un ejercicio de Rehabita por carpeta).
export const EXERCISE = {
  block: 'P',
  id: '05_noche_de_los_faroles',
  slug: '05_noche_de_los_faroles',
  title: 'Abrir y cerrar la mano',
  activity: 'La noche de los faroles',
  rehabita: 'Mano · Puños',
  modality: 'faroles',
  icon: '🏮',
}
export const BLOCK_ORDER = ['P']
export const B_REACH_PROGRESS = 2 // una sola consigna en la apertura
export const SIDES = { derecha: 'Mano derecha', izquierda: 'Mano izquierda' }

export function normalizeTiming(timing) {
  const t = {}
  for (const key of PHASES) {
    const v = Number(timing?.[key])
    if (!Number.isFinite(v) || v < 0) throw new Error(`Tiempo inválido para la fase ${PHASE_LABELS[key]}.`)
    t[key] = v
  }
  if (t.out <= 0 || t.back <= 0) throw new Error('La apertura y el cierre tienen que durar más de 0 s.')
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

// Fase y avance dentro de la fase (0..1). Las fases de duración 0 se saltean.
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

export { smootherstep }

// Interpolación cúbica monótona (Fritsch-Carlson) con pendiente 0 en los extremos:
// respeta la forma medida sin rebotes ni tirones.
export function monotoneCurve(samples) {
  const n = samples.length
  const h = 1 / (n - 1)
  const d = []
  for (let i = 0; i < n - 1; i++) d.push((samples[i + 1] - samples[i]) / h)
  const m = new Array(n).fill(0)
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0
      m[i + 1] = 0
      continue
    }
    const a = m[i] / d[i]
    const b = m[i + 1] / d[i]
    const s = a * a + b * b
    if (s > 9) {
      const k = 3 / Math.sqrt(s)
      m[i] = k * a * d[i]
      m[i + 1] = k * b * d[i]
    }
  }
  m[0] = 0
  m[n - 1] = 0
  return (x) => {
    const u = Math.min(Math.max(x, 0), 1)
    const i = Math.min(n - 2, Math.floor(u / h))
    const t = (u - i * h) / h
    const t2 = t * t
    const t3 = t2 * t
    return (2 * t3 - 3 * t2 + 1) * samples[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * samples[i + 1] + (t3 - t2) * h * m[i + 1]
  }
}

export const CURVE_PROFILES = { video: 'Medida del video', minjerk: 'Mínimo jerk (matemática)' }
const curves = {}
for (const key of BLOCK_ORDER) {
  curves[key] = { out: monotoneCurve(CLIPS[key].source.outCurve), back: monotoneCurve(CLIPS[key].source.backCurve) }
}

// Amplitudes de la terapista: «apertura» (cuánto se abre, 1 = mano abierta) y «cierre» (cuánto se
// cierra al empezar y al terminar, 1 = puño suave completo). La apertura de la mano va de
// 1 − cierre (pose inicial configurada) a «apertura». Cualquier amplitud válida vale una vuelta.
export const AMPLITUDE_MIN = 0.3
export function clampAmplitude(v, fallback = 1) {
  const n = Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.min(Math.max(n, AMPLITUDE_MIN), 1)
}
export function opennessRange({ amplitude = 1, closeAmplitude = 1 } = {}) {
  const open = clampAmplitude(amplitude)
  const start = 1 - clampAmplitude(closeAmplitude)
  return { start, open: Math.max(open, start + 0.05) }
}

// Avance de la vuelta. «shape» es el avance de la fase medido (0 en el puño inicial, 1 con la mano
// abierta) y «s» es la apertura de la mano que se dibuja, dentro del recorrido acordado.
export function progressAt(block, time, { timing, amplitude = 1, closeAmplitude = 1, profile = 'video' } = {}) {
  const t = normalizeTiming(timing ?? CLIPS[block].timing)
  const { phase, progress } = phaseAt(time, t)
  const out = profile === 'minjerk' ? smootherstep : curves[block].out
  const back = profile === 'minjerk' ? smootherstep : curves[block].back
  let shape = 0
  if (phase === 'out') shape = out(progress)
  else if (phase === 'hold') shape = 1
  else if (phase === 'back') shape = 1 - back(progress)
  const range = opennessRange({ amplitude, closeAmplitude })
  return { phase, phaseProgress: progress, shape, s: range.start + (range.open - range.start) * shape }
}

// Consigna de la fase (una sola por fase).
export function promptAt(block, phase) {
  const p = CLIPS[block].prompts
  if (phase === 'out') return p.out[0]
  return p[phase]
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

// Apertura leída en el video (0..1) en el instante del ciclo, para el gráfico.
export function measuredOpennessAt(block, time, timing) {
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
export const measuredEnergyAt = measuredOpennessAt
