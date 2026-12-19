// Registros que se guardan aparte de lo que mostró la guía:
// la respuesta opcional del paciente y la revisión posterior de la terapeuta.

export const PATIENT_ANSWERS = Object.freeze([
  { id: 'todo', label: 'Sí, todo' },
  { id: 'parte', label: 'Hice una parte' },
  { id: 'nada', label: 'No lo hice' },
  { id: 'omitido', label: 'Sin respuesta' },
])

export const REVIEW_STATUSES = Object.freeze([
  { id: 'realizado', label: 'Realizado' },
  { id: 'parcial', label: 'Parcialmente realizado' },
  { id: 'no_realizado', label: 'No realizado' },
])

export const PENDING_REVIEW_LABEL = 'Pendiente de revisión'
export const MAX_REVIEW_NOTE_LENGTH = 500
export const MAX_INTERVAL_SECONDS = 60

const answerIds = new Set(PATIENT_ANSWERS.map(({ id }) => id))
const reviewIds = new Set(REVIEW_STATUSES.map(({ id }) => id))

export function patientAnswerLabel(answer) {
  return PATIENT_ANSWERS.find(({ id }) => id === answer)?.label ?? 'Sin respuesta'
}

export function reviewStatusLabel(status) {
  return REVIEW_STATUSES.find(({ id }) => id === status)?.label ?? PENDING_REVIEW_LABEL
}

export function isValidPatientReport(body, maxRepetitions) {
  if (!body || !answerIds.has(body.answer)) return false
  if (body.repetitions === undefined || body.repetitions === null) return true
  return body.answer === 'parte' && Number.isInteger(body.repetitions) &&
    body.repetitions >= 0 && body.repetitions <= maxRepetitions
}

export function isValidSessionReview(body, maxRepetitions) {
  if (!body || !reviewIds.has(body.status)) return false
  if (body.note !== undefined && (typeof body.note !== 'string' || body.note.length > MAX_REVIEW_NOTE_LENGTH)) return false
  if (body.repetitions === undefined || body.repetitions === null) return true
  return Number.isInteger(body.repetitions) && body.repetitions >= 0 && body.repetitions <= maxRepetitions
}

// Intervalo entre repeticiones: opcional (0 si falta), de 0 a 60 s en pasos de 0,5 s.
export function isValidIntervalSeconds(value) {
  return value === undefined || (typeof value === 'number' && Number.isFinite(value) &&
    value >= 0 && value <= MAX_INTERVAL_SECONDS && Number.isInteger(value * 2))
}
