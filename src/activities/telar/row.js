// Una vuelta de Rehabita = una hilera del telar: el pulgar se junta con el índice, el medio, el anular
// y el meñique, en ese orden (una pinza de 1,5 + H s por dedo). Lógica pura, sin Three.js.
import { FINGERS, DEFAULT_HOLD, DEFAULT_RANGE, pinchAt, pinchDuration } from './clips.js'

// El plan de Rehabita no tiene lado, dedos, rango ni permanencia: se usan la mano derecha, los cuatro
// dedos en orden, el contacto completo (100 %) y la permanencia de la ficha (H = 0,5 s).
export const ROW = Object.freeze({ fingers: FINGERS, hold: DEFAULT_HOLD, range: DEFAULT_RANGE, side: 'derecha' })
export const PINCH_SECONDS = pinchDuration(ROW.hold)
export const cycleSeconds = ROW.fingers.length * PINCH_SECONDS

// Instante t de la hilera: qué pareja está activa, en qué fase va su pinza y cuántos puntos ya quedaron
// fijos (un punto al terminar cada apertura). level: el cierre de la pinza (0 reposo, 1 yemas juntas).
export function rowFrame(t) {
  const time = Math.min(Math.max(t, 0), cycleSeconds)
  const n = ROW.fingers.length
  if (time >= cycleSeconds) return { slot: n - 1, finger: ROW.fingers[n - 1], state: pinchAt(PINCH_SECONDS, ROW), points: n, level: 0 }
  const slot = Math.min(n - 1, Math.floor(time / PINCH_SECONDS))
  const state = pinchAt(time - slot * PINCH_SECONDS, ROW)
  return { slot, finger: ROW.fingers[slot], state, points: slot, level: state.k }
}
