// Actividad 09 · El telar del sol (Mano · Prensiones).
// Primer plano de una mano derecha con la palma a la vista: el pulgar se junta yema con yema con el
// índice, el medio, el anular y el meñique, en ese orden. Al costado, un telar teje un punto con el
// hilo de cada dedo al separar las yemas; cada vuelta contada completa una hilera, que sube y deja ver
// una franja del paisaje, y la última completa el amanecer. Con sonido: la nota del hilo de cada dedo,
// el roce de la lana, el «pom» de las yemas, el peine de madera con un acorde por hilera, un vals suave
// de fondo y el amanecer final en el arpa. La vuelta, el descanso y el conteo los maneja ExercisePlayer.
import handUrl from './mano.glb?url'
import { createStage } from './scene.js'
import { promptFor } from './clips.js'
import { ROW, cycleSeconds, rowFrame } from './row.js'
import { createSound } from './sound.js'
import { relaxValue } from '../shared/motion.js'

export { cycleSeconds }
const PREVIEW_ROWS = 3

export function createActivity(canvas, { reducedMotion = false } = {}) {
  const stage = createStage(canvas, { handUrl })
  stage.setReducedMotion(reducedMotion)
  stage.setSide(ROW.side)
  stage.setInsets({ top: 8, bottom: 8 })
  const loom = stage.loom
  loom.setup({ total: PREVIEW_ROWS, fingers: ROW.fingers })
  const ready = stage.characterReady.then((ok) => {
    if (ok) stage.setCharacter('modelado')
    return ok
  })

  // Estado del tapiz: hileras contadas y puntos fijos de la hilera en curso.
  let rowsDone = 0
  let points = 0
  let lastFinger = null
  let phaseKey = ''
  let total = PREVIEW_ROWS

  // Sonido: solo en la sesión real (setSound lo llama ExercisePlayer) y con el botón para silenciar.
  const sound = createSound()
  let soundActive = false
  let finished = false
  const effects = () => soundActive && !sound.muted
  const disposeStage = stage.dispose
  stage.dispose = () => {
    sound.dispose()
    disposeStage()
  }

  // Los puntos de la hilera en curso quedan fijos al terminar cada apertura.
  function fixPointsUpTo(n) {
    while (points < n) {
      loom.fixPoint(points, ROW.fingers[points])
      points += 1
      if (effects()) sound.point()
    }
  }
  function clearRow() {
    if (points > 0) loom.restore({ rowsDone, pointsInRow: 0 })
    else loom.undoLoop()
    points = 0
    phaseKey = ''
  }

  return {
    stage,
    ready,
    cycleSeconds,
    sound,
    frameAt(cycleTime) {
      const f = rowFrame(cycleTime)
      if (f.points < points) clearRow() // empezó otra vuelta
      fixPointsUpTo(f.points)
      lastFinger = f.finger
      if (f.points >= ROW.fingers.length) {
        loom.setActive(null)
        return { args: { finger: null, state: null }, prompt: '', level: 0 }
      }
      const key = `${f.slot}:${f.state.phase}`
      if (key !== phaseKey) {
        phaseKey = key
        if (effects()) {
          if (f.state.phase === 'anticipation') sound.announce(f.finger)
          if (f.state.phase === 'approach') sound.swish(0.7)
          if (f.state.phase === 'hold') sound.touch()
        }
      }
      loom.setActive({ slot: f.slot, finger: f.finger, loop: f.state.loop, tighten: f.state.tighten, glow: reducedMotion ? 0 : f.state.glow })
      return {
        args: { finger: f.finger, state: f.state },
        prompt: promptFor(f.finger, f.state.phase, { range: ROW.range, first: f.slot === 0 }),
        level: f.level,
      }
    },
    restFrame() {
      loom.setActive(null)
      return { finger: null, state: null }
    },
    relaxFrame(fromLevel, elapsed) {
      // La vuelta interrumpida no cuenta: se deshacen el lazo y los puntos de esa hilera, y las yemas se
      // separan suave hasta el reposo.
      if (points > 0 || phaseKey) clearRow()
      loom.setActive(null)
      const k = relaxValue(fromLevel, elapsed)
      return { finger: lastFinger, state: { phase: 'open', progress: 1, k, kmax: 1, lift: 0, loop: 0, tighten: 0, glow: 0 } }
    },
    // Vista previa (sin conteo): cada hilera sube y, después de tres, el tapiz vuelve a empezar.
    onPreviewLoop() {
      if (rowsDone + 1 >= PREVIEW_ROWS) {
        rowsDone = 0
        loom.restore({ rowsDone: 0, pointsInRow: 0 })
      } else {
        fixPointsUpTo(ROW.fingers.length)
        loom.completeRow()
        rowsDone += 1
      }
      points = 0
      phaseKey = ''
    },
    // Sesión real: una hilera por vuelta asignada.
    prepare({ totalCycles }) {
      total = Math.max(1, totalCycles)
      finished = false
      rowsDone = 0
      points = 0
      phaseKey = ''
      loom.setup({ total, fingers: ROW.fingers })
    },
    // Recompensa sincronizada con la vuelta que contó ExercisePlayer: la hilera sube con el peine. Con
    // la última sale el sol en el tapiz y suena el amanecer.
    reward(index) {
      fixPointsUpTo(ROW.fingers.length)
      loom.setActive(null)
      loom.completeRow()
      rowsDone = Math.min(total, rowsDone + 1)
      points = 0
      phaseKey = ''
      if (effects()) sound.row(index)
      if (index >= total - 1) {
        finished = true
        loom.celebrate()
        sound.stopMusic(1.5)
        if (!sound.muted) sound.sunrise()
      }
    },
    // active: la sesión corre (también en intervalos y descansos), sin pausa y sin terminar.
    // La música de fondo sigue ese estado; muted silencia todo.
    setSound({ active = false, muted = false } = {}) {
      sound.setMuted(muted)
      if (muted) sound.stopFinale()
      const wantMusic = active && !finished
      if (wantMusic === soundActive) return
      soundActive = wantMusic
      if (wantMusic) sound.startMusic()
      else sound.stopMusic(0.8)
    },
    setReducedMotion(value) {
      reducedMotion = !!value
      stage.setReducedMotion(value)
    },
    resize() {
      stage.resize()
    },
  }
}
