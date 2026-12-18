const exerciseSessionDateFormatter = new Intl.DateTimeFormat('es-AR', {
  timeZone: 'UTC',
  dateStyle: 'long',
})

export function formatExerciseSessionDate(value) {
  if (typeof value !== 'string' || !value) return 'Fecha no disponible'
  const date = new Date(`${value}T12:00:00Z`)
  if (Number.isNaN(date.getTime())) return 'Fecha no disponible'
  return exerciseSessionDateFormatter.format(date)
}
