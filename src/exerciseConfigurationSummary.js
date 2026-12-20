// Resumen de los parámetros que asignó la terapeuta, igual en el catálogo y en el historial.
export function formatIntervalSeconds(value) {
  return `${Number(value).toLocaleString('es-AR', { maximumFractionDigits: 1 })} s`
}

export function formatConfigurationSummary(configuration, { includeCognitive = false } = {}) {
  if (!configuration) return ''
  const interval = Number(configuration.intervalSeconds) > 0
    ? ` · Intervalo ${formatIntervalSeconds(configuration.intervalSeconds)}`
    : ''
  const count = configuration.cognitiveStimulation?.questionCount
  const seconds = configuration.cognitiveStimulation?.questionSeconds
  const cognitive = includeCognitive && configuration.cognitiveStimulation?.enabled
    ? ` · Estimulación cognitiva${count ? `: ${count} ${count === 1 ? 'pregunta' : 'preguntas'}${seconds ? ` de ${seconds} s` : ''}` : ' activa'}`
    : ''
  return `${configuration.repetitions} repeticiones · ${configuration.series} series · Velocidad ${configuration.speed}${interval} · Descanso ${configuration.restSeconds} s${cognitive}`
}
