// Actividad 02 · El jardín de las mariposas, adaptada al reproductor de Rehabita.
// Un mismo escenario para dos ejercicios distintos:
//   A · Hombro · Rotación interna → cada vuelta abre una flor.
//   B · Hombro · Rotación externa → cada vuelta suelta una mariposa sobre el jardín ya florecido.
// La vuelta, los intervalos, los descansos y el conteo los maneja ExercisePlayer.
import { createStage } from './scene.js'
import { cycleDuration, progressAt, promptAt, timingFor } from './clips.js'
import { relaxValue } from '../shared/motion.js'

const PREVIEW_PLANTS = 6

function gardenFor(block, totalCycles) {
  return block === 'A'
    ? { flowers: totalCycles, butterflies: 0 }
    : { flowers: 0, butterflies: totalCycles, preOpen: true }
}

export function createJardinActivity(block, characterUrl) {
  const timing = timingFor(block)
  const cycleSeconds = cycleDuration(timing)

  return function createActivity(canvas, { reducedMotion = false } = {}) {
    const stage = createStage(canvas, { characterUrl, blocks: [block] })
    stage.setReducedMotion(reducedMotion)
    stage.setGarden(block === 'A' ? { flowers: PREVIEW_PLANTS } : { flowers: PREVIEW_PLANTS, preOpen: true })
    // En la sesión, el pimpollo que se ilumina es el de la vuelta en curso.
    let rewarded = 0
    let inSession = false
    const ready = stage.characterReady.then((ok) => {
      if (ok) stage.setCharacter('modelado')
      return ok
    })

    return {
      stage,
      ready,
      cycleSeconds,
      frameAt(cycleTime) {
        const p = progressAt(block, cycleTime, { timing })
        return {
          args: {
            block,
            phase: p.phase,
            s: p.s,
            phaseProgress: p.phaseProgress,
            effects: true,
            budIndex: block === 'A' && inSession ? rewarded : -1,
          },
          prompt: promptAt(block, p.phase, p.s),
          level: p.s,
        }
      },
      restFrame() {
        return { block, phase: 'prep', s: 0, phaseProgress: 0, effects: false, budIndex: -1 }
      },
      relaxFrame(fromLevel, elapsed) {
        const s = relaxValue(fromLevel, elapsed)
        return { block, phase: 'back', s, phaseProgress: fromLevel > 0 ? 1 - s / fromLevel : 1, effects: false, budIndex: -1 }
      },
      // Sesión real: una flor (A) o una mariposa (B) por vuelta asignada.
      prepare({ totalCycles }) {
        inSession = true
        rewarded = 0
        stage.setGarden(gardenFor(block, totalCycles))
      },
      // Recompensa sincronizada con la vuelta que contó ExercisePlayer.
      reward(index) {
        rewarded = index + 1
        if (block === 'A') stage.openFlower(index)
        else stage.releaseButterfly(index)
      },
      setReducedMotion(value) {
        stage.setReducedMotion(value)
      },
      resize() {
        stage.resize()
      },
    }
  }
}

export const cycleSecondsFor = (block) => cycleDuration(timingFor(block))
