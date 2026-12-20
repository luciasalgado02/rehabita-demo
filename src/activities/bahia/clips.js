// Giro del antebrazo (Antebrazo · Pronosupinación): clip Pronosupinacion · La bahía de los delfines.
// Actividad 06, independiente del muelle, el jardín, el valle, el puente y los faroles.
// Una vuelta: PALMA ABAJO → PALMA ARRIBA → PALMA ABAJO, con la mano abierta y la muñeca alineada.
// Tiempos base a 1× del recorte de 2,50 s (2,90 a 5,40 s del video original 06).
// Lógica pura, sin DOM ni Three.js.
import { REFERENCE } from './reference-data.js'

export const PHASES = ['prep', 'out', 'hold', 'back']
export const PHASE_LABELS = { prep: 'Palma abajo (inicio)', out: 'Supinación', hold: 'Palma arriba', back: 'Pronación y estabilización' }

// Línea de tiempo de la ficha (recorte, 1×): inicio 0–0,20 · supinación 0,20–0,80 (canto cerca de
// 0,50) · palma arriba 0,80–1,50 (H = 0,70) · pronación 1,50–2,10 (canto cerca de 1,80) +
// estabilización 2,10–2,50. El «regreso» incluye las dos últimas. T = 1,80 + H.
export const CLIPS = {
  D: {
    key: 'D',
    clipName: 'Pronosupinacion',
    blockName: 'Delfines',
    title: 'La bahía de los delfines',
    rewardOne: 'boya',
    rewardMany: 'boyas',
    timing: { prep: 0.2, out: 0.6, hold: 0.7, back: 1.0 },
    settleSeconds: 0.4,
    source: REFERENCE.clips.D,
    prompts: {
      // La supinación dura 0,6 s: la consigna se anticipa en el inicio (0,2 s).
      prep: 'Girá la palma hacia arriba',
      out: 'Girá la palma hacia arriba',
      hold: 'Quedate ahí un momento',
      back: 'Volvé con la palma hacia abajo',
    },
    // Con un recorrido reducido no se pide una orientación que no está en el plan.
    promptsPartial: {
      prep: 'Girá hasta donde acordaste',
      out: 'Girá hasta donde acordaste',
      hold: 'Quedate ahí un momento',
      back: 'Volvé al inicio',
    },
  },
}
// Preparación antes de correr el reloj (dos frases, una por vez) y consigna de los intervalos.
export const PREP_PROMPTS = ['Dejá el codo cerca del cuerpo y la mano abierta', 'Empezá con la palma hacia abajo']
export const START_PROMPT = 'Empezá con la palma hacia abajo'
export const START_PROMPT_PARTIAL = 'Empezá como acordaste con tu terapista'

// Datos de la actividad (un ejercicio de Rehabita por carpeta).
export const EXERCISE = {
  block: 'D',
  id: '06_bahia_de_los_delfines',
  slug: '06_bahia_de_los_delfines',
  title: 'Girar el antebrazo',
  activity: 'La bahía de los delfines',
  rehabita: 'Antebrazo · Pronosupinación',
  modality: 'delfines',
  icon: '🐬',
}
export const BLOCK_ORDER = ['D']
export const SIDES = { derecha: 'Antebrazo derecho', izquierda: 'Antebrazo izquierdo' }

export function normalizeTiming(timing) {
  const t = {}
  for (const key of PHASES) {
    const v = Number(timing?.[key])
    if (!Number.isFinite(v) || v < 0) throw new Error(`Tiempo inválido para la fase ${PHASE_LABELS[key]}.`)
    t[key] = v
  }
  if (t.out <= 0 || t.back <= 0) throw new Error('La supinación y la pronación tienen que durar más de 0 s.')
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

// Interpolación cúbica monótona (Fritsch-Carlson) con pendiente 0 en los extremos.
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

// «guia»: la línea de tiempo de la ficha, simétrica (mínimo jerk), con el canto en 0,50 y 1,80 s.
// «video»: la forma leída en el recorte (el canto llega un poco antes).
export const CURVE_PROFILES = { guia: 'Línea de tiempo de la ficha', video: 'Forma leída en el video' }
const RETURN_FRACTION = (CLIPS.D.timing.back - CLIPS.D.settleSeconds) / CLIPS.D.timing.back // 0,6 de 1,0 s
const curves = {}
for (const key of BLOCK_ORDER) {
  curves[key] = {
    video: { out: monotoneCurve(CLIPS[key].source.outCurve), back: monotoneCurve(CLIPS[key].source.backCurve) },
    guia: { out: smootherstep, back: (p) => smootherstep(p / RETURN_FRACTION) },
  }
}

// ---------- recorrido acordado ----------
// Grados de la guía 3D (no son una medición): 0° = palma hacia abajo, 90° = de canto con el pulgar
// arriba, 180° = palma hacia arriba. La terapista fija por separado el extremo de pronación (donde
// empieza y termina la vuelta) y el de supinación (hasta dónde gira). Cualquier arco válido vale
// una vuelta completa, aunque la palma no llegue a quedar horizontal.
export const CANTO = 90
export const RANGE_LIMITS = { pronationMax: 160, supinationMin: 20, minArc: 20 }
export function normalizeRange({ pronation = 0, supination = 180 } = {}) {
  const p = Number(pronation)
  const s = Number(supination)
  if (!Number.isFinite(p) || p < 0 || p > RANGE_LIMITS.pronationMax) throw new Error(`El extremo de pronación tiene que estar entre 0° y ${RANGE_LIMITS.pronationMax}°.`)
  if (!Number.isFinite(s) || s < RANGE_LIMITS.supinationMin || s > 180) throw new Error(`El extremo de supinación tiene que estar entre ${RANGE_LIMITS.supinationMin}° y 180°.`)
  if (s - p < RANGE_LIMITS.minArc) throw new Error(`Los dos extremos tienen que estar separados por al menos ${RANGE_LIMITS.minArc}°.`)
  return { pronation: p, supination: s }
}
export function isFullRange(range) {
  const r = normalizeRange(range)
  return r.pronation === 0 && r.supination === 180
}
export function crossesCanto(range) {
  const r = normalizeRange(range)
  return r.pronation < CANTO && r.supination > CANTO
}
// Poses clave de la vuelta, en orden: inicio, canto (solo si el arco lo atraviesa), extremo de
// supinación, canto de regreso y otra vez el inicio. El canto explícito en los dos sentidos impide
// que el giro tome el arco contrario; si el arco no lo atraviesa, se omite.
export function waypoints(range) {
  const r = normalizeRange(range)
  const mid = crossesCanto(r) ? [CANTO] : []
  return [r.pronation, ...mid, r.supination, ...mid, r.pronation]
}

// Avance de la vuelta. «shape» es el avance del arco (0 en el extremo de pronación, 1 en el de
// supinación) y «theta» el giro que se dibuja (grados de la guía).
export function progressAt(block, time, { timing, range = {}, profile = 'guia' } = {}) {
  const t = normalizeTiming(timing ?? CLIPS[block].timing)
  const { phase, progress } = phaseAt(time, t)
  const c = curves[block][profile] ?? curves[block].guia
  let shape = 0
  if (phase === 'out') shape = c.out(progress)
  else if (phase === 'hold') shape = 1
  else if (phase === 'back') shape = 1 - c.back(progress)
  const r = normalizeRange(range)
  return { phase, phaseProgress: progress, shape, theta: r.pronation + (r.supination - r.pronation) * shape }
}

// Consigna de la fase (una sola por fase). Con H = 0 no hay fase «hold» y no se pide sostener.
export function promptAt(block, phase, range = {}) {
  const p = isFullRange(range) ? CLIPS[block].prompts : CLIPS[block].promptsPartial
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
