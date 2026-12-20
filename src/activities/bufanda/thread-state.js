// Estado del hilo durante la vuelta (sin Three.js, para probarlo con node --test). Depende de la
// fase, no de cuántos grados se mueve la mano, así la recompensa es igual con cualquier recorrido:
// cruza la fila en la ida, espera del lado del meñique y vuelve en el regreso. La franja queda
// tejida cuando ExercisePlayer cuenta la vuelta (reward en index.js).
import { phaseAt, progressAt } from './clips.js'

export function threadState(cycleTime, timing, { block = 'M' } = {}) {
  const { phase } = phaseAt(cycleTime, timing)
  if (phase === 'prep') return { lay: 0, active: true }
  return { lay: progressAt(block, cycleTime, { timing, profile: 'guia' }).shape, active: true }
}
