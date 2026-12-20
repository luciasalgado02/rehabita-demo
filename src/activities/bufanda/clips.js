// Vaivén de la muñeca (Muñeca · Desviaciones): clip DesviacionesMuneca · La bufanda del zorro.
// Actividad 07, independiente del muelle, el jardín, el valle, el puente, los faroles y la bahía.
// Una vuelta: LADO DEL PULGAR → LADO DEL MEÑIQUE → LADO DEL PULGAR, con la mano abierta, el dorso a
// la vista y el antebrazo quieto. Tiempos base a 1× del recorte de 1,60 s (6,50 a 8,10 s del
// video original 07). Lógica pura, sin DOM ni Three.js.
import { REFERENCE } from './reference-data.js'

export const PHASES = ['prep', 'out', 'hold', 'back']
export const PHASE_LABELS = { prep: 'Lado del pulgar (inicio)', out: 'Desviación cubital', hold: 'Lado del meñique', back: 'Desviación radial y estabilización' }

// Línea de tiempo de la ficha (recorte, 1×): inicio 0–0,20 · hacia el meñique 0,20–0,60 ·
// permanencia 0,60–0,90 (H = 0,30) · hacia el pulgar 0,90–1,30 + estabilización 1,30–1,60. El
// «regreso» incluye las dos últimas. T = 1,30 + H.
export const CLIPS = {
  M: {
    key: 'M',
    clipName: 'DesviacionesMuneca',
    blockName: 'Bufanda',
    title: 'La bufanda del zorro',
    rewardOne: 'franja',
    rewardMany: 'franjas',
    timing: { prep: 0.2, out: 0.4, hold: 0.3, back: 0.7 },
    settleSeconds: 0.3,
    source: REFERENCE.clips.M,
  },
}
// Preparación antes de correr el reloj (dos frases, una por vez).
export const PREP_PROMPTS = ['Apoyá el antebrazo como acordaste con tu terapista', 'Empezá del lado del pulgar']
export const START_PROMPT = 'Empezá del lado del pulgar'
export const START_PROMPT_CENTER = 'Empezá con la mano en el centro'

// Datos de la actividad (un ejercicio de Rehabita por carpeta).
export const EXERCISE = {
  block: 'M',
  id: '07_bufanda_del_zorro',
  slug: '07_bufanda_del_zorro',
  title: 'Mover la muñeca de lado a lado',
  activity: 'La bufanda del zorro',
  rehabita: 'Muñeca · Desviaciones',
  modality: 'bufanda',
  icon: '🦊',
}
export const BLOCK_ORDER = ['M']
export const SIDES = { derecha: 'Muñeca derecha', izquierda: 'Muñeca izquierda' }
// Cómo se prepara el antebrazo (lo decide la terapista). La mano de apoyo se muestra solo en la
// preparación, quieta por debajo del antebrazo; durante las vueltas queda la mano que guía.
export const SUPPORTS = {
  mesa: 'Antebrazo apoyado en la mesa',
  mano: 'La otra mano sostiene el antebrazo',
  libre: 'Como indique la terapista',
}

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

// «guia»: la línea de tiempo de la ficha, simétrica (mínimo jerk): arranque, frenado e inversión
// suaves y poses inicial y final iguales. «video»: la forma leída en el recorte.
export const CURVE_PROFILES = { guia: 'Línea de tiempo de la ficha', video: 'Forma leída en el video' }
const RETURN_FRACTION = (CLIPS.M.timing.back - CLIPS.M.settleSeconds) / CLIPS.M.timing.back // 0,4 de 0,7 s
const curves = {}
for (const key of BLOCK_ORDER) {
  curves[key] = {
    video: { out: monotoneCurve(CLIPS[key].source.outCurve), back: monotoneCurve(CLIPS[key].source.backCurve) },
    guia: { out: smootherstep, back: (p) => smootherstep(p / RETURN_FRACTION) },
  }
}

// ---------- recorrido acordado ----------
// Grados de la guía 3D (no son una medición): 0° = mano alineada con el antebrazo (centro); hacia el
// pulgar es desviación radial y hacia el meñique, cubital. La terapista fija por separado los dos
// extremos y cualquiera puede ser el centro (0°). La vuelta empieza y termina en el extremo radial.
// Cualquier arco válido, aunque sea corto, vale una vuelta completa.
export const RANGE_LIMITS = { radialMax: 25, ulnarMax: 40, minArc: 5 }
export const DEFAULT_RANGE = { radial: 15, ulnar: 25 }
export function normalizeRange({ radial = DEFAULT_RANGE.radial, ulnar = DEFAULT_RANGE.ulnar } = {}) {
  const r = Number(radial)
  const u = Number(ulnar)
  if (!Number.isFinite(r) || r < 0 || r > RANGE_LIMITS.radialMax) throw new Error(`El extremo hacia el pulgar tiene que estar entre 0° y ${RANGE_LIMITS.radialMax}°.`)
  if (!Number.isFinite(u) || u < 0 || u > RANGE_LIMITS.ulnarMax) throw new Error(`El extremo hacia el meñique tiene que estar entre 0° y ${RANGE_LIMITS.ulnarMax}°.`)
  if (r + u < RANGE_LIMITS.minArc) throw new Error(`Entre los dos extremos tiene que quedar un recorrido de al menos ${RANGE_LIMITS.minArc}°.`)
  return { radial: r, ulnar: u }
}
export function isDefaultRange(range) {
  const r = normalizeRange(range)
  return r.radial === DEFAULT_RANGE.radial && r.ulnar === DEFAULT_RANGE.ulnar
}
// Desviación firmada de la guía: negativa hacia el pulgar, positiva hacia el meñique.
export function startDeviation(range) {
  return -normalizeRange(range).radial || 0 // sin «−0» cuando el extremo es el centro
}
// Poses clave de la vuelta: inicio (radial), extremo cubital y otra vez el inicio.
export function waypoints(range) {
  const r = normalizeRange(range)
  return [-r.radial, r.ulnar, -r.radial]
}

// Avance de la vuelta. «shape» es el avance del arco (0 en el extremo radial, 1 en el cubital) y
// «deviation» la desviación que se dibuja (grados de la guía, + hacia el meñique).
export function progressAt(block, time, { timing, range = {}, profile = 'guia' } = {}) {
  const t = normalizeTiming(timing ?? CLIPS[block].timing)
  const { phase, progress } = phaseAt(time, t)
  const c = curves[block][profile] ?? curves[block].guia
  let shape = 0
  if (phase === 'out') shape = c.out(progress)
  else if (phase === 'hold') shape = 1
  else if (phase === 'back') shape = 1 - c.back(progress)
  const r = normalizeRange(range)
  return { phase, phaseProgress: progress, shape, deviation: -r.radial + (r.radial + r.ulnar) * shape }
}

// Consignas. Con un extremo en el centro se dice «Hasta el centro» o «Volvé al centro» (nunca se
// pide un lado que no está en el plan). La ida dura 0,4 s: la consigna se anticipa en el inicio.
export function promptsFor(range = {}) {
  const r = normalizeRange(range)
  const out = r.ulnar > 0 ? 'Mové la mano hacia el meñique' : 'Llevá la mano hasta el centro'
  return {
    prep: out,
    out,
    hold: 'Quedate ahí un momento',
    back: r.radial > 0 ? 'Volvé hacia el pulgar' : 'Volvé al centro',
  }
}
// Rótulos cortos de la secuencia que queda a la vista durante la vuelta.
export function stepLabels(range = {}) {
  const r = normalizeRange(range)
  return { out: r.ulnar > 0 ? 'Hacia el meñique' : 'Hasta el centro', hold: 'Quedate', back: r.radial > 0 ? 'Volvé hacia el pulgar' : 'Volvé al centro' }
}
export function startPrompt(range = {}) {
  return normalizeRange(range).radial > 0 ? START_PROMPT : START_PROMPT_CENTER
}

// Consigna de la fase (una sola por fase). Con H = 0 no hay fase «hold» y no se pide sostener.
export function promptAt(block, phase, range = {}) {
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
