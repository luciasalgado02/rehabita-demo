// Actividad 03 · El valle de los globos (Hombro · Elevación hacia adelante).
// Ambos brazos suben por delante; con la subida se llena un globo y, al terminar el regreso,
// despega. La vuelta, el descanso y el conteo los maneja ExercisePlayer.
import characterUrl from './personaje.glb?url'
import { createStage } from './scene.js'
import { cycleDuration, phaseAt, progressAt, promptAt, timingFor } from './clips.js'
import { relaxValue } from '../shared/motion.js'

const BLOCK = 'F'
const timing = timingFor(BLOCK)
export const cycleSeconds = cycleDuration(timing)

// Cuánto se llenó el globo: el avance de la subida, no la altura de las manos.
function fillFor(cycleTime) {
  const { phase } = phaseAt(cycleTime, timing)
  if (phase === 'prep') return 0
  if (phase === 'out') return progressAt(BLOCK, cycleTime, { timing }).s
  return 1
}

export function createActivity(canvas, { reducedMotion = false } = {}) {
  const stage = createStage(canvas, { characterUrl })
  stage.setReducedMotion(reducedMotion)
  stage.setValley({ balloons: 1 })
  const ready = stage.characterReady.then((ok) => {
    if (ok) stage.setCharacter('modelado')
    return ok
  })

  return {
    stage,
    ready,
    cycleSeconds,
    frameAt(cycleTime) {
      const p = progressAt(BLOCK, cycleTime, { timing })
      return {
        args: { block: BLOCK, phase: p.phase, s: p.s, phaseProgress: p.phaseProgress, effects: true, fill: fillFor(cycleTime) },
        prompt: promptAt(BLOCK, p.phase, p.s),
        level: p.s,
      }
    },
    restFrame() {
      return { block: BLOCK, phase: 'prep', s: 0, phaseProgress: 0, effects: false, fill: 0 }
    },
    relaxFrame(fromLevel, elapsed) {
      const s = relaxValue(fromLevel, elapsed)
      return { block: BLOCK, phase: 'back', s, phaseProgress: fromLevel > 0 ? 1 - s / fromLevel : 1, effects: false, fill: 0 }
    },
    // Sesión real: un globo por vuelta asignada.
    prepare({ totalCycles }) {
      stage.setValley({ balloons: totalCycles })
    },
    // Recompensa sincronizada con la vuelta que contó ExercisePlayer.
    reward(index) {
      stage.launchBalloon(index)
    },
    setReducedMotion(value) {
      stage.setReducedMotion(value)
    },
    resize() {
      stage.resize()
    },
  }
}
