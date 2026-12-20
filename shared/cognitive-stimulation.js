// Cada pregunta queda a la vista 30 s seguidos (tiempo de lectura holgado) y se cierra sola.
export const COGNITIVE_QUESTION_DURATION_SECONDS = 30
// Cantidad de preguntas por ejercicio: la elige la terapeuta en cada ejercicio de la planificación.
export const COGNITIVE_QUESTION_COUNT_LIMITS = Object.freeze({ min: 1, max: 10 })
export const DEFAULT_COGNITIVE_QUESTION_COUNT = 2
// Las planificaciones guardadas antes de este cambio tenían intensidad en lugar de cantidad.
const LEGACY_INTENSITY_COUNTS = { baja: 1, media: 2, alta: 4 }
// Las categorías organizan el banco de preguntas; se mezclan al azar en cada tanda.
export const COGNITIVE_CATEGORIES = [
  { id: 'lenguaje', label: 'Lenguaje' },
  { id: 'memoria', label: 'Memoria' },
  { id: 'calculo', label: 'Cálculo' },
  { id: 'cultura-general', label: 'Cultura general' },
]

const QUESTION_BANK = {
  lenguaje: [
    'Decí tres palabras que comiencen con la letra M.',
    'Nombrá tres animales.',
    'Decí tres frutas de color rojo.',
    'Decí tres palabras que terminen con la letra A.',
    'Nombrá tres colores.',
  ],
  memoria: [
    'Recordá tres objetos que podrías encontrar en una cocina.',
    'Nombrá tres cosas que necesitás para salir de tu casa.',
    '¿Qué comiste ayer al mediodía?',
    'Nombrá tres personas de tu familia.',
  ],
  calculo: [
    '¿Cuánto es 5 más 3?',
    'Si tenés 10 caramelos y regalás 2, ¿cuántos te quedan?',
    '¿Cuánto es 4 por 2?',
    'Contá de 20 a 15 hacia atrás.',
  ],
  'cultura-general': [
    'Nombrá una provincia de Argentina.',
    '¿Cuál es la capital de Argentina?',
    'Nombrá tres medios de transporte.',
    '¿En qué estación del año estamos?',
    'Nombrá tres instrumentos musicales.',
  ],
}

export function advanceCognitiveQuestionTimer(remainingMilliseconds, elapsedMilliseconds, isActive) {
  if (!isActive) return remainingMilliseconds
  return Math.max(0, remainingMilliseconds - Math.max(0, elapsedMilliseconds))
}

export function isValidCognitiveQuestionCount(value) {
  return Number.isInteger(value) &&
    value >= COGNITIVE_QUESTION_COUNT_LIMITS.min &&
    value <= COGNITIVE_QUESTION_COUNT_LIMITS.max
}

// Cantidad guardada en la base (columna cognitive_intensity): un número, o una intensidad anterior.
export function storedCognitiveQuestionCount(value) {
  const count = Number(value)
  if (isValidCognitiveQuestionCount(count)) return count
  return LEGACY_INTENSITY_COUNTS[value] ?? DEFAULT_COGNITIVE_QUESTION_COUNT
}

// Cada pregunta aparece al terminar una repetición (nunca al final del ejercicio), así que caben
// tantas como cambios de repetición hay.
export function getMaximumCognitiveQuestions(configuration) {
  const total = (configuration?.repetitions ?? 0) * (configuration?.series ?? 0)
  if (!Number.isInteger(total) || total < 2) return 0
  return Math.min(COGNITIVE_QUESTION_COUNT_LIMITS.max, total - 1)
}

// Mensaje para la terapeuta si la cantidad elegida no entra en el ejercicio (null si entra). La
// cantidad no se cambia sola: la terapeuta decide si suma repeticiones o pide menos preguntas.
export function getCognitiveQuestionCountProblem(configuration, count) {
  const { min, max } = COGNITIVE_QUESTION_COUNT_LIMITS
  if (!isValidCognitiveQuestionCount(count)) return `Elegí entre ${min} y ${max} preguntas.`
  const available = getMaximumCognitiveQuestions(configuration)
  if (count <= available) return null
  const total = configuration.repetitions * configuration.series
  if (available === 0) return 'Con una sola repetición no hay momento para preguntas. Sumá repeticiones o desactivá la estimulación cognitiva.'
  return `Con ${total} repeticiones en total caben hasta ${available} ${available === 1 ? 'pregunta' : 'preguntas'} (una al terminar cada repetición). Sumá repeticiones o bajá la cantidad.`
}

// Momentos de aparición: tras qué repetición completada se muestra cada pregunta. Los cambios de
// repetición se reparten en tantos tramos iguales como preguntas, y en cada tramo se elige uno al
// azar: aparecen en distintos momentos cada vez, pero repartidas a lo largo del ejercicio.
export function createCognitiveQuestionSchedule(configuration, count, random = Math.random) {
  const total = (configuration?.repetitions ?? 0) * (configuration?.series ?? 0)
  const boundaries = Number.isInteger(total) && total > 1 ? total - 1 : 0
  const questions = Math.min(Number.isInteger(count) ? count : 0, boundaries)
  if (questions <= 0) return []
  return Array.from({ length: questions }, (_, index) => {
    const from = Math.floor((index * boundaries) / questions)
    const to = Math.floor(((index + 1) * boundaries) / questions)
    return 1 + from + Math.min(to - from - 1, Math.floor(random() * (to - from)))
  })
}

function getCognitiveQuestionPool(categories) {
  const categorySet = new Set(Array.isArray(categories) ? categories : [])
  return COGNITIVE_CATEGORIES
    .filter(({ id }) => categorySet.has(id))
    .flatMap(({ id }) => QUESTION_BANK[id])
}

// Preguntas de la tanda: distintas entre sí, de categorías mezcladas al azar.
export function selectCognitiveQuestions(count, random = Math.random) {
  const questionPool = getCognitiveQuestionPool(COGNITIVE_CATEGORIES.map(({ id }) => id))
  for (let index = questionPool.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1))
    ;[questionPool[index], questionPool[swapIndex]] = [questionPool[swapIndex], questionPool[index]]
  }

  return questionPool.slice(0, Math.max(0, count))
}
