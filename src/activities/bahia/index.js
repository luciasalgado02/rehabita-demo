// Actividad 06 · La bahía de los delfines (Antebrazo · Pronosupinación).
// Un solo antebrazo con la mano abierta gira de palma abajo a palma arriba y vuelve (de canto, con
// el pulgar arriba, en la mitad de cada sentido). En la bahía, un delfín asoma con la supinación,
// flota con la palma arriba y, con la pronación, se sumerge y nada hasta la próxima boya. Cada
// vuelta contada es una boya; al final, el delfín se une a su grupo. La bahía nunca toca la mano.
// La vuelta, el descanso y el conteo los maneja ExercisePlayer.
import characterUrl from './antebrazo.glb?url'
import { createStage } from './scene.js'
import { cycleDuration, progressAt, promptAt, timingFor } from './clips.js'
import { dolphinState } from './dolphin-state.js'
import { relaxValue } from '../shared/motion.js'
import { smootherstep } from '../shared/easing.js'

const BLOCK = 'D'
// El plan de Rehabita no tiene lado, extremos de recorrido ni permanencia: se usan el antebrazo
// derecho, el recorrido completo (0° → 180°) y la permanencia de la ficha (H = 0,7 s).
const SIDE = 'derecha'
const RANGE = { pronation: 0, supination: 180 }
const timing = timingFor(BLOCK)
export const cycleSeconds = cycleDuration(timing)

export function createActivity(canvas, { reducedMotion = false } = {}) {
  const stage = createStage(canvas, { characterUrl })
  stage.setReducedMotion(reducedMotion)
  stage.setSide(SIDE)
  stage.setInsets({ top: 8, bottom: 8 })
  stage.setBuoys({ total: 1 })
  let session = false // en la vista previa el delfín no avanza de boya en boya
  let lastBay = { surf: 0, travel: 0 }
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
      lastBay = dolphinState(cycleTime, timing, { travel: session })
      return {
        args: { theta: p.theta, bay: lastBay },
        prompt: promptAt(BLOCK, p.phase, RANGE),
        level: p.shape,
      }
    },
    restFrame() {
      lastBay = { surf: 0, travel: 0 }
      return { theta: RANGE.pronation, bay: { surf: 0, travel: 0 } }
    },
    relaxFrame(fromLevel, elapsed) {
      // La vuelta interrumpida no cuenta: el antebrazo vuelve a palma abajo y el delfín, sin saltos,
      // a la aleta en la última boya alcanzada.
      const level = relaxValue(fromLevel, elapsed)
      const k = 1 - smootherstep(elapsed / 0.7)
      return { theta: RANGE.pronation + (RANGE.supination - RANGE.pronation) * level, bay: { surf: lastBay.surf * k, travel: lastBay.travel * k } }
    },
    // Sesión real: una boya por vuelta asignada (con muchas, se ven solo las próximas).
    prepare({ totalCycles }) {
      session = true
      stage.setBuoys({ total: totalCycles })
      stage.restoreBuoys({ reached: 0 })
    },
    // Recompensa sincronizada con la vuelta que contó ExercisePlayer: el delfín llega a la boya,
    // anillo de espuma y luz (con movimiento reducido, sin espuma). Con la última, se une al grupo.
    reward(index) {
      stage.reachBuoy(index)
    },
    setReducedMotion(value) {
      stage.setReducedMotion(value)
    },
    resize() {
      stage.resize()
    },
  }
}
