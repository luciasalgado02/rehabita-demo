// Estado del farol activo durante la vuelta (sin Three.js, para probarlo con node --test): se
// despliega con los dedos, queda abierto y apagado con la mano abierta y su reflejo aparece
// mientras la mano se cierra. Se enciende al terminar la vuelta (reward en index.js).
import { phaseAt, progressAt } from './clips.js'

export function lanternFill(cycleTime, timing, block = 'P') {
  const { phase } = phaseAt(cycleTime, timing)
  if (phase === 'prep') return { unfold: 0, reflection: 0 }
  const { shape } = progressAt(block, cycleTime, { timing })
  if (phase === 'out') return { unfold: shape, reflection: 0 }
  if (phase === 'hold') return { unfold: 1, reflection: 0 }
  return { unfold: 1, reflection: 1 - shape }
}
