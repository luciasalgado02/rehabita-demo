// Estado de la sesión guiada: el único lugar que cuenta repeticiones y decide intervalos,
// descansos y el final. El video o la actividad 3D solo avisan cuando termina una vuelta.
export function createExercisePlaybackState() {
  return {
    series: 1,
    repetition: 1,
    completedRepetitions: 0,
    phase: 'playing',
    remainingSeconds: 0,
  }
}

export function shouldSetPlaybackPaused(state, videoEnded) {
  return state.phase === 'playing' && !videoEnded
}

export function getIntervalSeconds(configuration) {
  const value = Number(configuration?.intervalSeconds)
  return Number.isFinite(value) && value > 0 ? value : 0
}

export function advanceExercisePlayback(state, configuration) {
  if (state.phase !== 'playing') return state

  const completedRepetitions = state.completedRepetitions + 1
  if (state.repetition < configuration.repetitions) {
    const intervalSeconds = getIntervalSeconds(configuration)
    return {
      ...state,
      repetition: state.repetition + 1,
      completedRepetitions,
      ...(intervalSeconds > 0 ? { phase: 'interval', remainingSeconds: intervalSeconds } : {}),
    }
  }
  if (state.series >= configuration.series) {
    return {
      ...state,
      completedRepetitions,
      phase: 'complete',
    }
  }
  if (configuration.restSeconds > 0) {
    return {
      ...state,
      completedRepetitions,
      phase: 'rest',
      remainingSeconds: configuration.restSeconds,
    }
  }
  return {
    ...state,
    series: state.series + 1,
    repetition: 1,
    completedRepetitions,
  }
}

// Descuenta segundos reales de un descanso entre series o de un intervalo entre repeticiones.
export function advanceExerciseWait(state, elapsedSeconds) {
  if (state.phase !== 'rest' && state.phase !== 'interval') return state
  const remainingSeconds = state.remainingSeconds - Math.max(0, elapsedSeconds)
  if (remainingSeconds > 1e-9) return { ...state, remainingSeconds }
  if (state.phase === 'interval') return { ...state, phase: 'playing', remainingSeconds: 0 }
  return {
    ...state,
    series: state.series + 1,
    repetition: 1,
    phase: 'playing',
    remainingSeconds: 0,
  }
}

export function advanceExerciseRest(state) {
  if (state.phase !== 'rest') return state
  return advanceExerciseWait(state, 1)
}

// Duración prevista sin pausas voluntarias ni carga:
// S × R × (T / v) + S × (R − 1) × I + (S − 1) × D. Sin descanso al final.
export function plannedDurationSeconds(configuration, cycleSeconds, speedRate = 1) {
  const { series, repetitions, restSeconds = 0 } = configuration
  return series * repetitions * (cycleSeconds / speedRate) +
    series * (repetitions - 1) * getIntervalSeconds(configuration) +
    (series - 1) * restSeconds
}
