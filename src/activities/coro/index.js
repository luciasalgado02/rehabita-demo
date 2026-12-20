// Actividad 08 · El coro del amanecer (Codo · Flexoextensión).
// El personaje de la serie, de cuerpo entero y de perfil estricto (cámara fija del lado del codo que
// trabaja), dobla el codo acercando la mano al hombro, se queda un momento y baja la mano despacio.
// Delante de él, un pájaro azul de pecho amarillo en una rama levanta la cabeza en la flexión, se
// prepara en la pausa y, con cada vuelta contada, canta y suma una nota. Con sonido: el canto de cada
// nota va armando una melodía, suena una música suave de fondo mientras dura la sesión y, con la
// última nota, la melodía completa. La vuelta, el descanso y el conteo los maneja ExercisePlayer.
import characterUrl from './personaje.glb?url'
import { createStage } from './scene.js'
import { cycleDuration, normalizeRange, progressAt, promptAt, startAngle, timingFor } from './clips.js'
import { birdState } from './bird-state.js'
import { createMelody } from './melody.js'
import { relaxValue } from '../shared/motion.js'

const BLOCK = 'C'
// El plan de Rehabita no tiene lado, extremos ni permanencia: se usan el codo derecho, el recorrido
// base de la ficha (de 10° a 140° de flexión, de brazo al costado a mano cerca del hombro) y la
// permanencia de la ficha (H = 0,8 s).
const SIDE = 'derecha'
const RANGE = normalizeRange()
const PREVIEW_NOTES = 8
const FINALE_MELODY_DELAY = 2.6 // el pájaro canta con todas las notas y después suena la melodía
const timing = timingFor(BLOCK)
export const cycleSeconds = cycleDuration(timing)

const thetaAt = (level) => RANGE.extension + (RANGE.flexion - RANGE.extension) * level
const REST_BIRD = { lift: 0, ready: 0 }

export function createActivity(canvas, { reducedMotion = false } = {}) {
  const stage = createStage(canvas, { characterUrl })
  stage.setReducedMotion(reducedMotion)
  stage.setSide(SIDE)
  stage.setRange(RANGE)
  stage.setInsets({ top: 8, bottom: 8 })
  // En la vista previa la rama muestra ocho lugares vacíos (no se suma ninguna nota).
  stage.setNotes({ total: PREVIEW_NOTES })
  let total = PREVIEW_NOTES
  let lastBird = REST_BIRD
  const ready = stage.characterReady.then((ok) => {
    if (ok) stage.setCharacter('modelado')
    return ok
  })

  // Sonido: solo en la sesión real (setSound lo llama ExercisePlayer) y con el botón para silenciar.
  const melody = createMelody()
  let soundActive = false
  let finished = false
  let finaleTimer = null
  const disposeStage = stage.dispose
  stage.dispose = () => {
    clearTimeout(finaleTimer)
    melody.dispose()
    disposeStage()
  }

  return {
    stage,
    ready,
    cycleSeconds,
    melody,
    frameAt(cycleTime) {
      const p = progressAt(BLOCK, cycleTime, { timing, range: RANGE })
      lastBird = birdState(cycleTime, timing)
      return {
        args: { theta: p.theta, bird: lastBird },
        prompt: promptAt(BLOCK, p.phase, RANGE, { phaseProgress: p.phaseProgress, timing }),
        level: p.shape,
      }
    },
    restFrame() {
      lastBird = REST_BIRD
      return { theta: startAngle(RANGE), bird: REST_BIRD }
    },
    relaxFrame(fromLevel, elapsed) {
      // La vuelta interrumpida no cuenta: el brazo vuelve suave al costado y el pájaro baja la cabeza.
      const level = relaxValue(fromLevel, elapsed)
      const k = fromLevel > 0 ? level / fromLevel : 0
      return { theta: thetaAt(level), bird: { lift: lastBird.lift * k, ready: lastBird.ready * k } }
    },
    // Sesión real: un lugar por vuelta asignada (con más de 12, 12 lugares proporcionales y un contador).
    prepare({ totalCycles }) {
      total = Math.max(1, totalCycles)
      finished = false
      stage.setNotes({ total })
      stage.restoreNotes({ notes: 0 })
    },
    // Recompensa sincronizada con la vuelta que contó ExercisePlayer: el pájaro canta y la nota queda
    // en la rama. Con la última, todas las notas cantan juntas y suena la melodía completa.
    reward(index) {
      stage.addNote(index)
      melody.chirp(index)
      if (index >= total - 1) {
        finished = true
        stage.celebrate()
        melody.stopMusic(2.5)
        clearTimeout(finaleTimer)
        finaleTimer = setTimeout(() => {
          if (!melody.muted) melody.play()
        }, FINALE_MELODY_DELAY * 1000)
      }
    },
    // active: la sesión corre (también en intervalos y descansos), sin pausa y sin terminar.
    // La música de fondo sigue ese estado; muted silencia todo (canto, música y melodía).
    setSound({ active = false, muted = false } = {}) {
      melody.setMuted(muted)
      if (muted) melody.stop()
      const wantMusic = active && !finished
      if (wantMusic === soundActive) return
      soundActive = wantMusic
      if (wantMusic) melody.startMusic()
      else melody.stopMusic(0.8)
    },
    setReducedMotion(value) {
      stage.setReducedMotion(value)
    },
    resize() {
      stage.resize()
    },
  }
}
