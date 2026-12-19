// Motor común de las actividades 3D: reproduce UNA vuelta de la guía y avisa cuando termina,
// igual que el video avisa con «ended». No cuenta repeticiones, no mide descansos ni guarda
// nada: eso lo hace ExercisePlayer con exercisePlayback.js (una sola parte controla la sesión).
//
// Cada actividad entrega un objeto con:
//   stage            escena con update(dt, args) y dispose()
//   cycleSeconds     duración de una vuelta a 1×
//   frameAt(t)       { args, prompt, level } para el instante t de la vuelta
//   restFrame()      args de la pose de reposo
//   relaxFrame(level, elapsed)  args para volver al reposo si la vuelta se interrumpe
//   onPreviewLoop()  (opcional) qué hacer al reiniciar la vista previa

export const MAX_TICK_SECONDS = 0.1
export const RELAX_SECONDS = 0.7

export function createGuideDriver(activity, { onCycleEnd, onPrompt, onPlayingChange, autoStart = true } = {}) {
  let mode = 'idle' // idle | cycle | paused
  let cycleTime = 0
  let speed = 1
  let loop = false
  let relax = null
  let startAfterRelax = false
  let lastLevel = 0
  let prompt = ''
  let playing = false
  let frameId = 0
  let lastNow = null
  let disposed = false

  const setPlaying = (value) => {
    if (value === playing) return
    playing = value
    onPlayingChange?.(value)
  }
  const setPrompt = (value) => {
    if (value === prompt) return
    prompt = value
    onPrompt?.(value)
  }
  const beginCycle = () => {
    relax = null
    startAfterRelax = false
    cycleTime = 0
    lastLevel = 0
    mode = 'cycle'
    setPlaying(true)
  }

  function step(dt) {
    let args
    if (mode === 'cycle') {
      cycleTime += dt * speed
      const T = activity.cycleSeconds
      if (cycleTime >= T) {
        args = activity.frameAt(T).args
        if (loop) {
          cycleTime = 0
          activity.onPreviewLoop?.()
        } else {
          // Fin del regreso completo: una sola notificación por vuelta.
          mode = 'idle'
          cycleTime = 0
          lastLevel = 0
          setPlaying(false)
          setPrompt('')
          activity.stage.update(dt, args)
          onCycleEnd?.()
          return
        }
      } else {
        const frame = activity.frameAt(cycleTime)
        args = frame.args
        lastLevel = frame.level
        setPrompt(frame.prompt)
      }
    } else if (relax) {
      relax.t += dt
      args = activity.relaxFrame(relax.from, relax.t)
      if (relax.t >= RELAX_SECONDS) {
        relax = null
        if (startAfterRelax) beginCycle()
      }
    } else {
      args = activity.restFrame()
    }
    activity.stage.update(dt, args)
  }

  function frame(now) {
    if (disposed) return
    const dt = lastNow === null ? 0 : Math.min(Math.max((now - lastNow) / 1000, 0), MAX_TICK_SECONDS)
    lastNow = now
    step(dt)
    frameId = requestAnimationFrame(frame)
  }
  if (autoStart) frameId = requestAnimationFrame(frame)

  return {
    // Empieza una vuelta nueva desde el reposo.
    playCycle() {
      if (relax) startAfterRelax = true
      else beginCycle()
    },
    // La vuelta interrumpida no cuenta: los brazos vuelven al reposo y, al retomar, la vuelta
    // empieza de nuevo desde el principio.
    pause() {
      if (mode !== 'cycle') return
      mode = 'paused'
      relax = lastLevel > 0 ? { from: lastLevel, t: 0 } : null
      setPlaying(false)
      setPrompt('')
    },
    resume() {
      if (mode !== 'paused') return
      mode = 'idle'
      if (relax) startAfterRelax = true
      else beginCycle()
    },
    stop() {
      if (mode === 'cycle') relax = lastLevel > 0 ? { from: lastLevel, t: 0 } : null
      mode = 'idle'
      startAfterRelax = false
      setPlaying(false)
      setPrompt('')
    },
    setSpeed(rate) {
      speed = Number.isFinite(rate) && rate > 0 ? rate : 1
    },
    setLoop(value) {
      loop = Boolean(value)
    },
    // Para las pruebas: avanza el reloj sin esperar cuadros reales.
    advance(seconds, tick = 1 / 60) {
      for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += tick) step(Math.min(tick, seconds - elapsed))
    },
    get mode() {
      return mode
    },
    get cycleTime() {
      return cycleTime
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(frameId)
      setPlaying(false)
      activity.stage.dispose()
    },
  }
}
