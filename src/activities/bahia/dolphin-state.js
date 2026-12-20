// Estado del delfín durante la vuelta (sin Three.js, para probarlo con node --test). Depende de la
// fase, no de cuánto gira el antebrazo: inicio = solo la aleta; supinación = asoma; palma arriba =
// flota; pronación = se sumerge y nada hasta la boya, adonde llega al terminar la vuelta (reward en
// index.js). En la vista previa no avanza (travel 0): ahí no se suman boyas.
import { phaseAt, progressAt, smootherstep } from './clips.js'

export function dolphinState(cycleTime, timing, { travel = true, block = 'D' } = {}) {
  const { phase, progress } = phaseAt(cycleTime, timing)
  const { shape } = progressAt(block, cycleTime, { timing, profile: 'guia' })
  if (phase === 'prep') return { surf: 0, travel: 0 }
  if (phase === 'out') return { surf: shape, travel: 0, rising: true }
  if (phase === 'hold') return { surf: 1, travel: 0 }
  return { surf: shape, travel: travel ? smootherstep(progress) : 0, diving: shape < 1 }
}
