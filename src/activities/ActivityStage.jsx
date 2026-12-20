import { useEffect, useRef, useState } from 'react'
import { createGuideDriver } from './guideDriver'

// Lienzo de una actividad 3D dentro de ExercisePlayer. Cumple el mismo papel que el <video>:
// reproduce la vuelta que le piden (cycleKey) mientras «running» sea verdadero y avisa una
// sola vez cuando la vuelta termina. No cuenta, no mide descansos ni guarda: eso es de
// ExercisePlayer.
export default function ActivityStage({
  load,
  mode = 'session',
  cycleKey = 'preview',
  running = false,
  speedRate = 1,
  totalCycles = 0,
  sound = null,
  ariaLabel,
  onCycleComplete,
  onPlayingChange,
  onPrompt,
  onReady,
  onError,
}) {
  const containerRef = useRef(null)
  const instanceRef = useRef(null)
  const callbacksRef = useRef({})
  const cycleKeyRef = useRef(cycleKey)
  const startedKeyRef = useRef(null)
  const totalCyclesRef = useRef(totalCycles)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    callbacksRef.current = { onCycleComplete, onPlayingChange, onPrompt, onReady, onError }
  })

  useEffect(() => {
    let cancelled = false
    let instance = null
    // Lienzo nuevo en cada montaje: un contexto WebGL liberado no se puede reutilizar.
    const canvas = document.createElement('canvas')
    canvas.className = 'exercise-activity-canvas'
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', ariaLabel || 'Animación del ejercicio')
    containerRef.current.appendChild(canvas)
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

    load()
      .then((module) => {
        if (cancelled) return
        const activity = module.createActivity(canvas, { reducedMotion })
        const rewarded = new Set()
        let rewards = 0
        const driver = createGuideDriver(activity, {
          onCycleEnd: () => {
            const key = cycleKeyRef.current
            if (rewarded.has(key)) return
            rewarded.add(key)
            if (mode === 'session') activity.reward?.(rewards++)
            callbacksRef.current.onCycleComplete?.(key)
          },
          onPrompt: (text) => callbacksRef.current.onPrompt?.(text),
          onPlayingChange: (isPlaying) => callbacksRef.current.onPlayingChange?.(isPlaying),
        })
        if (mode === 'session') activity.prepare?.({ totalCycles: totalCyclesRef.current })
        else driver.setLoop(true)
        const resizeObserver = new ResizeObserver(() => activity.resize())
        resizeObserver.observe(canvas)
        instance = { activity, driver, resizeObserver }
        instanceRef.current = instance
        if (import.meta.env.DEV) window.__rehabitaActivity = instance
        return activity.ready.then(() => {
          if (cancelled) return
          setReady(true)
          callbacksRef.current.onReady?.({ cycleSeconds: activity.cycleSeconds })
        })
      })
      .catch(() => {
        if (!cancelled) callbacksRef.current.onError?.('No se pudo cargar la animación de este ejercicio. Probá recargar la página.')
      })

    return () => {
      cancelled = true
      if (instance) {
        instance.resizeObserver.disconnect()
        instance.driver.dispose()
      }
      if (import.meta.env.DEV && window.__rehabitaActivity === instance) delete window.__rehabitaActivity
      instanceRef.current = null
      startedKeyRef.current = null
      canvas.remove()
      setReady(false)
    }
  }, [load, mode, ariaLabel])

  useEffect(() => {
    instanceRef.current?.driver.setSpeed(speedRate)
  }, [speedRate, ready])

  // Sonido de la actividad (solo en la sesión real y si la actividad lo tiene): si la sesión corre y
  // si el paciente lo silenció.
  const soundActive = Boolean(sound?.active)
  const soundMuted = Boolean(sound?.muted)
  useEffect(() => {
    if (!ready || mode !== 'session' || !sound) return
    instanceRef.current?.activity.setSound?.({ active: soundActive, muted: soundMuted })
  }, [ready, mode, sound, soundActive, soundMuted])

  useEffect(() => {
    cycleKeyRef.current = cycleKey
    const driver = instanceRef.current?.driver
    if (!ready || !driver) return
    if (!running) {
      if (driver.mode === 'cycle') driver.pause()
      return
    }
    if (startedKeyRef.current !== cycleKey) {
      startedKeyRef.current = cycleKey
      driver.playCycle()
    } else if (driver.mode === 'paused') {
      driver.resume()
    }
  }, [cycleKey, running, ready])

  return <div ref={containerRef} className="exercise-activity-stage" />
}
