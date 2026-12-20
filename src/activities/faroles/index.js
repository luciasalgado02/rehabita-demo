// Actividad 05 · La noche de los faroles (Mano · Puños).
// Una sola mano se abre desde un puño suave y vuelve a cerrarse. Con la apertura se despliega el
// farol que viene; durante el cierre se insinúa su reflejo en el lago y, al terminar el regreso, el
// farol se enciende al costado de la mano (nunca la toca ni la tapa).
// La vuelta, el descanso y el conteo los maneja ExercisePlayer.
import characterUrl from './mano.glb?url'
import { createStage } from './scene.js'
import { cycleDuration, progressAt, promptAt, timingFor } from './clips.js'
import { lanternFill } from './lantern-fill.js'
import { relaxValue } from '../shared/motion.js'

const BLOCK = 'P'
// El plan de Rehabita no tiene mano, amplitudes, permanencia ni color: se usan la mano derecha,
// el recorrido completo, la permanencia del video (H = 1,3 s) y los faroles ámbar.
const SIDE = 'derecha'
const COLOR = 'ambar'
const timing = timingFor(BLOCK)
export const cycleSeconds = cycleDuration(timing)

export function createActivity(canvas, { reducedMotion = false } = {}) {
  const stage = createStage(canvas, { characterUrl })
  stage.setReducedMotion(reducedMotion)
  stage.setSide(SIDE)
  stage.setInsets({ top: 8, bottom: 8 })
  stage.setLanterns({ total: 1, color: COLOR })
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
        args: { s: p.s, fill: lanternFill(cycleTime, timing, BLOCK) },
        prompt: promptAt(BLOCK, p.phase),
        level: p.s,
      }
    },
    restFrame() {
      return { s: 0, fill: { unfold: 0, reflection: 0 } }
    },
    relaxFrame(fromLevel, elapsed) {
      // La vuelta interrumpida no cuenta: la mano vuelve al puño y el farol se pliega con ella.
      const s = relaxValue(fromLevel, elapsed)
      return { s, fill: { unfold: fromLevel > 0 ? s / fromLevel : 0, reflection: 0 } }
    },
    // Sesión real: un farol por vuelta asignada (si no entran, un farol grande y una tira de luces).
    prepare({ totalCycles }) {
      stage.setLanterns({ total: totalCycles, color: COLOR })
      stage.restoreLanterns({ lit: 0 })
    },
    // Recompensa sincronizada con la vuelta que contó ExercisePlayer: se enciende el farol (con
    // movimiento reducido, sin transición).
    reward(index) {
      stage.lightLantern(index)
    },
    setReducedMotion(value) {
      stage.setReducedMotion(value)
    },
    resize() {
      stage.resize()
    },
  }
}
