// Actividad 01 · El muelle de las luciérnagas (Hombro · Extensión).
// Los dos brazos van hacia atrás y vuelven; al terminar cada regreso se enciende un farol
// y el barco avanza hacia el muelle. La vuelta, el descanso y el conteo los maneja ExercisePlayer.
import characterUrl from './personaje.glb?url'
import { createStage } from './scene.js'
import { cycleDuration, PHASE_PROMPTS, poseAt, REFERENCE_AMPLITUDE_DEG, REFERENCE_TIMING } from './gesture.js'
import { relaxValue } from '../shared/motion.js'
import { lanternLevels, lanternRangesFor } from './lanterns.js'

const timing = REFERENCE_TIMING
const amplitudeDeg = REFERENCE_AMPLITUDE_DEG
const PREVIEW_LANTERNS = 6
export const cycleSeconds = cycleDuration(timing)

export function createActivity(canvas, { reducedMotion = false } = {}) {
  const stage = createStage(canvas, { characterUrl })
  stage.setReducedMotion(reducedMotion)
  let ranges = lanternRangesFor(PREVIEW_LANTERNS)
  let total = PREVIEW_LANTERNS
  stage.setLanterns(ranges.length)
  stage.resetJourney()
  stage.lightDock(false)
  // Si el personaje modelado no carga, el prototipo usa el de piezas: la guía sigue igual.
  const ready = stage.characterReady.then(() => true)

  const args = (level, phase) => ({ extDeg: amplitudeDeg * level, amplitudeDeg, hold: phase === 'hold', secondary: null })

  return {
    stage,
    ready,
    cycleSeconds,
    frameAt(cycleTime) {
      const pose = poseAt(cycleTime, { timing, amplitudeDeg })
      return { args: args(pose.level, pose.phase), prompt: PHASE_PROMPTS[pose.phase], level: pose.level }
    },
    restFrame() {
      return args(0, 'prep')
    },
    relaxFrame(fromLevel, elapsed) {
      return args(relaxValue(fromLevel, elapsed), 'back')
    },
    // Sesión real: un farol por vuelta asignada (o por tramo, si son muchas).
    prepare({ totalCycles }) {
      total = totalCycles
      ranges = lanternRangesFor(totalCycles)
      stage.setLanterns(ranges.length)
      stage.resetJourney()
      stage.lightDock(false)
    },
    // Recompensa sincronizada con la vuelta que contó ExercisePlayer.
    reward(index) {
      const completed = index + 1
      lanternLevels(ranges, completed).forEach((level, i) => stage.setLanternLevel(i, level))
      stage.setBoatProgress(completed / total)
      if (completed >= total) stage.lightDock(true)
    },
    setReducedMotion(value) {
      stage.setReducedMotion(value)
    },
    resize() {
      stage.resize()
    },
  }
}
