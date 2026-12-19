// Gesto: extensión bilateral de hombros en el plano sagital y regreso.
// Lógica pura (sin Three.js) para poder probarla con node:test.
import { REFERENCE_MEASUREMENT } from './reference-data.js'
import { smootherstep } from '../shared/easing.js'

// Tiempos del PRIMER ciclo del video de referencia (0,0 a 3,4 s), a velocidad 1×.
// Son una guía para animar, no una indicación terapéutica.
export const REFERENCE_TIMING = Object.freeze({
  prep: 0.4, // brazos a los costados
  out: 0.6, // recorrido hacia atrás
  hold: 1.6, // permanencia atrás (configurable; 0 la omite)
  back: 0.8, // regreso a los costados
})

// Amplitud visual estimada en los fotogramas de máxima posición (≈ 35-40° respecto
// de la vertical, en una sola vista casi lateral). Es un valor del avatar, no del paciente.
export const REFERENCE_AMPLITUDE_DEG = 40

export const PHASES = ['prep', 'out', 'hold', 'back']

export const PHASE_PROMPTS = Object.freeze({
  prep: 'Dejá los brazos a los costados',
  out: 'Llevá los brazos hacia atrás, hasta donde acordaste con tu terapista',
  hold: 'Quedate ahí un momento',
  back: 'Volvé suave a los costados',
})

export const PHASE_LABELS = Object.freeze({
  prep: 'Preparación',
  out: 'Ida',
  hold: 'Permanencia',
  back: 'Regreso',
})

export function normalizeTiming(timing = {}) {
  const merged = { ...REFERENCE_TIMING, ...timing }
  for (const key of PHASES) {
    const value = Number(merged[key])
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError(`La duración de la fase «${key}» debe ser un número mayor o igual a 0.`)
    }
    merged[key] = value
  }
  if (merged.out <= 0 || merged.back <= 0) {
    throw new RangeError('La ida y el regreso tienen que durar más de 0 segundos.')
  }
  return merged
}

// Duración T de un ciclo a 1×.
export function cycleDuration(timing = REFERENCE_TIMING) {
  const t = normalizeTiming(timing)
  return PHASES.reduce((sum, key) => sum + t[key], 0)
}

// Fase y avance (0..1) en el instante t (segundos de animación a 1×).
export function phaseAt(time, timing = REFERENCE_TIMING) {
  const t = normalizeTiming(timing)
  const total = cycleDuration(t)
  const clamped = Math.min(Math.max(time, 0), total)
  let start = 0
  for (const key of PHASES) {
    const duration = t[key]
    if (duration === 0) continue // permanencia 0: la fase no existe
    const end = start + duration
    if (clamped < end || key === 'back') {
      return { phase: key, progress: Math.min(1, (clamped - start) / duration), start, end }
    }
    start = end
  }
  return { phase: 'back', progress: 1, start: total - t.back, end: total }
}

// Aceleración y frenado suaves, sin rebote (derivadas 1.ª y 2.ª nulas en los extremos).
export { smootherstep }

// Pose del avatar en el instante t del ciclo.
// shoulderExtensionDeg: rotación de cada brazo en su hombro (0 = junto al cuerpo).
// girdle: acompañamiento sutil de la cintura escapular (0..1).
// ---------- curvas del gesto ----------
// «video»: forma medida cuadro a cuadro en el primer movimiento del video (src/reference-data.js).
//   La ida y el regreso siguen la curva ajustada a la medición; al llegar atrás el brazo cede un poco y se
//   estabiliza, como en el video (allí cedió un 11 %; acá se limita a HOLD_RELEASE).
// «minjerk»: curva matemática de mínimo jerk; la permanencia se completa despacio (+3 %).
export const CURVE_PROFILES = Object.freeze({ video: 'Medida del video', minjerk: 'Mínimo jerk (matemática)' })
export const DEFAULT_PROFILE = 'video'
export const HOLD_SETTLE = 0.03 // «minjerk»: la ida llega al 97 % y el resto se completa en la permanencia
export const HOLD_RELEASE = 0.06 // «video»: al llegar, el brazo cede hasta 6 % y se estabiliza
export const HOLD_RELEASE_SECONDS = 0.35 // en el video cedió en unos 0,35 s

// Curva medida y limpiada: los puntos del video tienen ruido de medición (oscilaciones que
// se verían como tirones). Igual que al limpiar curvas en un editor de animación, se ajusta
// una curva suave a los datos: mínimo jerk con el tiempo deformado (u^p). El ajuste quedó
// con p ≈ 1,2: el video es casi mínimo jerk, con arranque un poco más lento y llegada más
// decidida. Velocidad 0 al empezar y al terminar, una sola campana de velocidad.
export const OUT_WARP = REFERENCE_MEASUREMENT.outWarp
export const BACK_WARP = REFERENCE_MEASUREMENT.backWarp
export function warpedMinJerk(u, p) {
  return smootherstep(Math.min(Math.max(u, 0), 1) ** p)
}
const measuredOut = (u) => warpedMinJerk(u, OUT_WARP)
const measuredBack = (u) => warpedMinJerk(u, BACK_WARP)

// Nivel del gesto (0 = brazos al costado, 1 = amplitud configurada) en el instante t.
export function levelAt(time, { timing = REFERENCE_TIMING, profile = DEFAULT_PROFILE } = {}) {
  const { phase, progress } = phaseAt(time, timing)
  const t = normalizeTiming(timing)
  if (profile === 'minjerk') {
    const outReach = t.hold > 0 ? 1 - HOLD_SETTLE : 1
    if (phase === 'out') return { phase, progress, level: outReach * smootherstep(progress) }
    if (phase === 'hold') return { phase, progress, level: outReach + (1 - outReach) * smootherstep(progress) }
    if (phase === 'back') return { phase, progress, level: 1 - smootherstep(progress) }
    return { phase, progress, level: 0 }
  }
  const releaseSeconds = Math.min(HOLD_RELEASE_SECONDS, t.hold * 0.5)
  const holdEnd = t.hold > 0 ? 1 - HOLD_RELEASE : 1
  if (phase === 'out') return { phase, progress, level: measuredOut(progress) }
  if (phase === 'hold') {
    const p = releaseSeconds > 0 ? (progress * t.hold) / releaseSeconds : 1
    return { phase, progress, level: 1 - HOLD_RELEASE * smootherstep(p) }
  }
  if (phase === 'back') return { phase, progress, level: holdEnd * (1 - measuredBack(progress)) }
  return { phase, progress, level: 0 }
}

export function poseAt(time, { timing = REFERENCE_TIMING, amplitudeDeg = REFERENCE_AMPLITUDE_DEG, profile = DEFAULT_PROFILE } = {}) {
  const { phase, progress, level } = levelAt(time, { timing, profile })
  return {
    phase,
    progress,
    level,
    shoulderExtensionDeg: amplitudeDeg * level,
    girdle: level,
  }
}

// Medición del video ubicada en el tiempo del ciclo actual (para el gráfico de comparación).
// Devuelve el nivel medido (0 = reposo inicial, 1 = pico) o null si no hay dato.
export function measuredLevelAt(time, timing = REFERENCE_TIMING) {
  const ref = referenceVideoTime(time, timing)
  const series = REFERENCE_MEASUREMENT.series
  const dt = 1 / REFERENCE_MEASUREMENT.fps
  const i = Math.min(series.length - 2, Math.max(0, Math.floor(ref / dt)))
  const [t0, a] = series[i]
  const [t1, b] = series[i + 1]
  if (a == null || b == null) return a ?? b ?? null
  const k = Math.min(Math.max((ref - t0) / (t1 - t0), 0), 1)
  return a + (b - a) * k
}

// Instante equivalente en el video de referencia (primer ciclo, 0 a 3,4 s),
// para comparar poses aunque la terapista cambie la duración de las fases.
export function referenceVideoTime(time, timing = REFERENCE_TIMING) {
  const { phase, progress } = phaseAt(time, timing)
  let start = 0
  for (const key of PHASES) {
    if (key === phase) return start + progress * REFERENCE_TIMING[key]
    start += REFERENCE_TIMING[key]
  }
  return start
}
