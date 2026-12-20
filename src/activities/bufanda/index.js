// Actividad 07 · La bufanda del zorro (Muñeca · Desviaciones).
// Una sola mano abierta, vista desde arriba con la palma hacia abajo, va del lado del pulgar al del
// meñique y vuelve; el antebrazo queda quieto. Al costado, el zorro de El puente de colores espera
// junto a una bufanda: cada vuelta contada teje una franja (el hilo cruza la fila en la ida y vuelve
// en el regreso). Con la última, el zorro se pone la bufanda y da unos pasos. El rincón del zorro
// nunca toca la mano. La vuelta, el descanso y el conteo los maneja ExercisePlayer.
import characterUrl from './muneca.glb?url'
import { createStage } from './scene.js'
import { cycleDuration, normalizeRange, progressAt, promptAt, startDeviation, timingFor } from './clips.js'
import { threadState } from './thread-state.js'
import { relaxValue } from '../shared/motion.js'
import { smootherstep } from '../shared/easing.js'

const BLOCK = 'M'
// El plan de Rehabita no tiene lado, apoyo, extremos ni permanencia: se usan la muñeca derecha, el
// antebrazo apoyado en la mesa (sin mano de apoyo), el recorrido de la ficha (15° hacia el pulgar y
// 25° hacia el meñique), la permanencia de la ficha (H = 0,3 s) y la lana mostaza y roja.
const SIDE = 'derecha'
const RANGE = normalizeRange()
const PALETTE = 'mostaza-rojo'
const PREVIEW_ROWS = 6
const timing = timingFor(BLOCK)
export const cycleSeconds = cycleDuration(timing)

const deviationAt = (level) => -RANGE.radial + (RANGE.radial + RANGE.ulnar) * level

export function createActivity(canvas, { reducedMotion = false } = {}) {
  const stage = createStage(canvas, { characterUrl })
  stage.setReducedMotion(reducedMotion)
  stage.setSide(SIDE)
  stage.setRange(RANGE)
  stage.setPalette(PALETTE)
  stage.setInsets({ top: 8, bottom: 8 })
  // En la vista previa la bufanda muestra seis franjas vacías (no se teje ninguna).
  stage.setRows({ total: PREVIEW_ROWS })
  let total = PREVIEW_ROWS
  let lastThread = { lay: 0, active: false }
  const ready = stage.characterReady.then((ok) => {
    if (ok) stage.setCharacter('modelado')
    return ok
  })

  return {
    stage,
    ready,
    cycleSeconds,
    frameAt(cycleTime) {
      const p = progressAt(BLOCK, cycleTime, { timing, range: RANGE })
      lastThread = threadState(cycleTime, timing)
      return {
        args: { deviation: p.deviation, thread: lastThread },
        prompt: promptAt(BLOCK, p.phase, RANGE),
        level: p.shape,
      }
    },
    restFrame() {
      lastThread = { lay: 0, active: false }
      return { deviation: startDeviation(RANGE), thread: lastThread }
    },
    relaxFrame(fromLevel, elapsed) {
      // La vuelta interrumpida no cuenta: la mano vuelve al lado del pulgar y la fila a medias se
      // deshace sin saltos.
      const level = relaxValue(fromLevel, elapsed)
      const lay = lastThread.lay * (1 - smootherstep(elapsed / 0.7))
      return { deviation: deviationAt(level), thread: { lay, active: lay > 0.01 } }
    },
    // Sesión real: una franja por vuelta asignada (con más de 12, se ven las últimas 12).
    prepare({ totalCycles }) {
      total = Math.max(1, totalCycles)
      stage.setRows({ total })
      stage.restoreRows({ knitted: 0 })
    },
    // Recompensa sincronizada con la vuelta que contó ExercisePlayer: la franja queda tejida. Con la
    // última, el zorro se pone la bufanda (con movimiento reducido, sin pasos).
    reward(index) {
      stage.knitRow(index)
      if (index >= total - 1) stage.celebrate()
    },
    setReducedMotion(value) {
      stage.setReducedMotion(value)
    },
    resize() {
      stage.resize()
    },
  }
}
