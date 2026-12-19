// Actividad 04 · El puente de colores (Hombro · Elevación hacia los laterales).
// Ambos brazos se abren y suben por los costados; con la subida brilla el tramo que viene y, al
// terminar el regreso, el tramo toma color y el zorro avanza hasta su refugio.
// La vuelta, el descanso y el conteo los maneja ExercisePlayer.
import characterUrl from './personaje.glb?url'
import { createStage } from './scene.js'
import { cycleDuration, phaseAt, progressAt, promptAt, timingFor } from './clips.js'
import { relaxValue } from '../shared/motion.js'

const BLOCK = 'L'
const SKY = 'amanecer'
const timing = timingFor(BLOCK)
export const cycleSeconds = cycleDuration(timing)

// Cuánto brilla el tramo que viene: el avance de la subida, no la altura de las manos.
function fillFor(cycleTime) {
  const { phase } = phaseAt(cycleTime, timing)
  if (phase === 'prep') return 0
  if (phase === 'out') return progressAt(BLOCK, cycleTime, { timing }).s
  return 1
}

export function createActivity(canvas, { reducedMotion = false } = {}) {
  const stage = createStage(canvas, { characterUrl })
  stage.setReducedMotion(reducedMotion)
  stage.setBridge({ segments: 1, sky: SKY })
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
    // Sesión real: un tramo del puente por vuelta asignada (con muchas, una barra continua).
    prepare({ totalCycles }) {
      stage.setBridge({ segments: totalCycles, sky: SKY })
    },
    // Recompensa sincronizada con la vuelta que contó ExercisePlayer: se pinta el tramo y el
    // zorro camina hasta su final (con movimiento reducido, aparece directo en su lugar).
    reward(index) {
      stage.paintSegment(index)
    },
    setReducedMotion(value) {
      stage.setReducedMotion(value)
    },
    resize() {
      stage.resize()
    },
  }
}
