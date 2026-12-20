// Estado del pájaro durante la vuelta (sin Three.js, para probarlo con node --test). Depende de la
// fase, no de cuántos grados se mueve el codo, así la recompensa es igual con cualquier recorrido o
// velocidad: levanta la cabeza en la flexión, se prepara en la pausa y, cuando ExercisePlayer cuenta
// la vuelta, canta y suma una nota (reward en index.js).
import { phaseAt, progressAt } from './clips.js'

export function birdState(cycleTime, timing, { block = 'C' } = {}) {
  const { phase, progress } = phaseAt(cycleTime, timing)
  if (phase === 'prep') return { lift: 0, ready: 0 }
  const shape = progressAt(block, cycleTime, { timing, profile: 'guia' }).shape
  if (phase === 'out') return { lift: shape, ready: 0.3 * shape }
  if (phase === 'hold') return { lift: 1, ready: 1 }
  return { lift: shape, ready: 1 - 0.4 * progress }
}
