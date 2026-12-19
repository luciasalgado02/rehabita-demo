// Elevación frontal de ambos brazos (Hombro · Elevación hacia adelante): clip ElevacionFrontal ·
// El valle de los globos. Actividad 03, independiente del muelle y del jardín.
// El clip parte y termina en la pose de reposo. Tiempos base a 1× del recorte de 4,50 s
// (5,20 a 9,70 s del video de referencia 03, segunda vuelta).
// Lógica pura, sin DOM ni Three.js.
import { REFERENCE } from './reference-data.js'
import { smootherstep } from '../shared/easing.js'

export const PHASES = ['prep', 'out', 'hold', 'back']
export const PHASE_LABELS = { prep: 'Preparación', out: 'Subida', hold: 'Permanencia', back: 'Descenso y estabilización' }

// Marcas del recorte: reposo 0–0,20 · subida 0,20–1,60 · permanencia 1,60–2,70 ·
// descenso 2,70–4,20 + estabilización 4,20–4,50 (el «regreso» incluye los dos). T = 4,5 s.
export const CLIPS = {
  F: {
    key: 'F',
    clipName: 'ElevacionFrontal',
    blockName: 'Globos',
    title: 'El valle de los globos',
    rewardOne: 'globo',
    rewardMany: 'globos',
    timing: { prep: 0.2, out: 1.4, hold: 1.1, back: 1.8 },
    settleSeconds: 0.3,
    source: REFERENCE.clips.F,
    prompts: {
      prep: 'Dejá los brazos a los costados',
      out: ['Subí los dos brazos por delante'],
      hold: 'Quedate ahí un momento',
      back: 'Bajá despacio por delante',
    },
  },
}
// Datos de la actividad (un ejercicio de Rehabita por carpeta).
export const EXERCISE = {
  block: 'F',
  id: '03_valle_de_los_globos',
  slug: '03_valle_de_los_globos',
  title: 'Elevación frontal de ambos brazos',
  activity: 'El valle de los globos',
  rehabita: 'Hombro · Elevación hacia adelante',
  modality: 'globos',
  icon: '🎈',
}
export const BLOCK_ORDER = ['F']
export const B_REACH_PROGRESS = 2 // una sola consigna en la subida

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
// respeta la forma medida (incluido el tramo más lento de B) sin rebotes ni tirones.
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

// Avance a lo largo del recorrido (0 = reposo, 1 = arriba). La amplitud recorta el recorrido:
// con amplitud 0,7 las manos llegan más bajo y el ciclo vale lo mismo.
export function progressAt(block, time, { timing, amplitude = 1, profile = 'video' } = {}) {
  const t = normalizeTiming(timing ?? CLIPS[block].timing)
  const a = Math.min(Math.max(amplitude, 0), 1)
  const { phase, progress } = phaseAt(time, t)
  const out = profile === 'minjerk' ? smootherstep : curves[block].out
  const back = profile === 'minjerk' ? smootherstep : curves[block].back
  let s = 0
  if (phase === 'out') s = out(progress)
  else if (phase === 'hold') s = 1
  else if (phase === 'back') s = 1 - back(progress)
  return { phase, phaseProgress: progress, s: s * a }
}

// Consigna de la fase (una sola por fase).
export function promptAt(block, phase, s, amplitude = 1) {
  const p = CLIPS[block].prompts
  if (phase === 'out') {
    if (p.out.length > 1 && s >= B_REACH_PROGRESS * Math.min(amplitude, 1) && amplitude >= B_REACH_PROGRESS) return p.out[1]
    return p.out[0]
  }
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

// Energía de movimiento medida (0..1) en el instante del ciclo, para el gráfico.
export function measuredEnergyAt(block, time, timing) {
  const v = referenceVideoTime(block, time, timing)
  const series = REFERENCE.motionEnergy
  let lo = 0
  let hi = series.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (series[mid][0] <= v) lo = mid
    else hi = mid
  }
  const [t0, e0] = series[lo]
  const [t1, e1] = series[hi]
  return t1 > t0 ? e0 + ((e1 - e0) * (v - t0)) / (t1 - t0) : e0
}
