// Capa de movimiento secundario (etapa 1): acción superpuesta, poses vivas y retornos suaves.
// Es cosmética: no cambia el reloj de la guía ni el conteo. Lógica pura para node:test.
import { smootherstep } from './easing.js'

// Resorte con amortiguamiento crítico, resuelto en forma exacta para un objetivo fijo
// durante dt. Su respuesta al impulso es positiva: si el objetivo sube y después se queda
// quieto, la salida nunca lo supera (sin rebotes), sea cual sea la frecuencia de cuadros.
export function springStep(state, target, omega, dt) {
  if (dt <= 0) return state.x
  const e0 = state.x - target
  const c = state.v + omega * e0
  const decay = Math.exp(-omega * dt)
  state.x = target + (e0 + c * dt) * decay
  state.v = (state.v - omega * c * dt) * decay
  return state.x
}

export function createSpring(x = 0) {
  return { x, v: 0 }
}

const clamp = (v, a, b) => Math.min(Math.max(v, a), b)

// Parámetros de la cadena hombro → codo → muñeca → dedos (grados y rad/s del resorte).
export const SECONDARY = Object.freeze({
  elbowRestFlex: 7, // codos casi extendidos, sin bloquear
  elbowEndFlex: 4, // se estiran un poco al llegar atrás
  elbowOmega: 22,
  wristDragPerDegPerSec: 0.05, // la mano se retrasa según la velocidad del hombro
  wristMaxDrag: 10,
  wristOmega: 14,
  fingerRelaxedCurl: 12,
  fingerOpenCurl: 6, // en movimiento los dedos se abren apenas
  fingerOmega: 8,
  girdleMax: 5, // retracción de la cintura escapular
  girdleOmega: 10,
})

// Cadena de articulaciones que siguen al hombro con un leve retraso.
export function createSecondaryChain(params = SECONDARY) {
  const elbow = createSpring(params.elbowRestFlex)
  const wrist = createSpring(0)
  const fingers = createSpring(params.fingerRelaxedCurl)
  const girdle = createSpring(0)
  let previousExtension = 0
  let output = snapshot()

  function snapshot() {
    return { elbowFlexDeg: elbow.x, wristDeg: wrist.x, fingerCurlDeg: fingers.x, girdleDeg: girdle.x }
  }

  function reset(extensionDeg = 0, amplitudeDeg = 40) {
    const level = amplitudeDeg > 0 ? clamp(extensionDeg / amplitudeDeg, 0, 1) : 0
    elbow.x = params.elbowRestFlex + (params.elbowEndFlex - params.elbowRestFlex) * level
    wrist.x = 0
    fingers.x = params.fingerRelaxedCurl
    girdle.x = params.girdleMax * smootherstep((level - 0.33) / 0.67)
    for (const s of [elbow, wrist, fingers, girdle]) s.v = 0
    previousExtension = extensionDeg
    output = snapshot()
    return output
  }

  // dt en segundos reales; extensionDeg es la pose del hombro que marca la guía.
  function step(dt, extensionDeg, amplitudeDeg) {
    if (dt <= 0) return output
    const velocity = (extensionDeg - previousExtension) / dt // grados por segundo
    previousExtension = extensionDeg
    const level = amplitudeDeg > 0 ? clamp(extensionDeg / amplitudeDeg, 0, 1) : 0

    springStep(elbow, params.elbowRestFlex + (params.elbowEndFlex - params.elbowRestFlex) * level, params.elbowOmega, dt)
    const drag = clamp(-params.wristDragPerDegPerSec * velocity, -params.wristMaxDrag, params.wristMaxDrag)
    springStep(wrist, drag, params.wristOmega, dt)
    const openness = clamp(Math.abs(velocity) / 100, 0, 1)
    springStep(fingers, params.fingerRelaxedCurl + (params.fingerOpenCurl - params.fingerRelaxedCurl) * openness, params.fingerOmega, dt)
    // Los omóplatos acompañan en el último tercio del recorrido.
    springStep(girdle, params.girdleMax * smootherstep((level - 0.33) / 0.67), params.girdleOmega, dt)

    output = snapshot()
    return output
  }

  return { step, reset, get output() { return output } }
}

// Respiración tranquila (ciclo de 4 s) y balanceo de peso muy lento. Valores de -1 a 1.
export function livingLayer(time) {
  return {
    breath: 0.5 - 0.5 * Math.cos((2 * Math.PI * time) / 4), // 0 = exhalado, 1 = inhalado
    sway: Math.sin((2 * Math.PI * time) / 9.3),
    nod: Math.sin((2 * Math.PI * time) / 6.1) * 0.6 + Math.sin((2 * Math.PI * time) / 2.7) * 0.4,
  }
}

// Vuelo suave de una luciérnaga (metros). Suma de senos con períodos no múltiplos: no se repite a simple vista.
export function hoverOffset(time, seed = 0) {
  const s = seed * 1.7
  return {
    x: 0.012 * Math.sin(time * 1.9 + s) + 0.005 * Math.sin(time * 4.3 + s * 2),
    y: 0.014 * Math.sin(time * 1.3 + s * 0.5) + 0.004 * Math.sin(time * 5.1 + s),
    z: 0.01 * Math.sin(time * 1.6 + s * 3) + 0.004 * Math.sin(time * 3.7 + s),
  }
}

// Regreso suave a la pose de reposo (pausa, fin, detener la vista previa):
// misma curva de mínimo jerk que el regreso de la guía, sin saltos.
export const RELAX_SECONDS = 0.7

export function relaxValue(fromDeg, elapsedSeconds, duration = RELAX_SECONDS) {
  return fromDeg * (1 - smootherstep(elapsedSeconds / duration))
}

// ---------- jardín: capa secundaria de los brazos ----------
// La mano acompaña con un leve retraso según la velocidad del avance (solo en el trayecto,
// nunca en el contacto) y los dedos se relajan apenas cuando el brazo se mueve.
// Resortes críticos: sin rebotes y con el mismo resultado a cualquier cantidad de cuadros.
export function createArmSecondary() {
  const drag = createSpring(0)
  const curl = createSpring(10)
  let lastS = null
  const output = { wristDeg: 0, fingerCurlDeg: 10 }
  return {
    output,
    reset(s = 0) {
      drag.x = 0
      drag.v = 0
      curl.x = 10
      curl.v = 0
      lastS = s
      output.wristDeg = 0
      output.fingerCurlDeg = 10
    },
    step(dt, s) {
      if (lastS === null) lastS = s
      const speed = dt > 0 ? (s - lastS) / dt : 0
      lastS = s
      const transit = Math.sin(Math.PI * Math.min(Math.max(s, 0), 1)) // 0 en reposo y en el contacto
      const target = Math.max(-6, Math.min(6, -4 * speed)) * transit
      springStep(drag, target, 14, dt)
      springStep(curl, Math.abs(speed) > 0.05 ? 6 : 10, 8, dt)
      output.wristDeg = drag.x
      output.fingerCurlDeg = curl.x
      return output
    },
  }
}
