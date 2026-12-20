// Segundos que cada pregunta queda a la vista antes de cerrarse sola: los elige la terapeuta en
// cada ejercicio. 30 s es el valor inicial (tiempo de lectura holgado).
export const COGNITIVE_QUESTION_DURATION_SECONDS = 30
export const COGNITIVE_QUESTION_SECONDS_LIMITS = Object.freeze({ min: 5, max: 120 })
// Margen entre que se cierra una pregunta y puede aparecer la siguiente (la tarjeta tarda un instante
// en irse); sin él, una pregunta que tocaba justo al cerrarse la anterior pasaba a la vuelta siguiente.
const COGNITIVE_QUESTION_GAP_SECONDS = 1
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

export function isValidCognitiveQuestionSeconds(value) {
  return Number.isInteger(value) &&
    value >= COGNITIVE_QUESTION_SECONDS_LIMITS.min &&
    value <= COGNITIVE_QUESTION_SECONDS_LIMITS.max
}

// Cantidad y segundos guardados en la base, en la columna cognitive_intensity como «3:45»
// (3 preguntas de 45 s). Antes se guardaba solo la cantidad («3») o una intensidad («media»):
// esos valores se siguen leyendo, con 30 s por pregunta.
export function storedCognitiveStimulation(value) {
  const [countText, secondsText] = String(value ?? '').split(':')
  const count = Number(countText)
  const seconds = Number(secondsText)
  return {
    questionCount: isValidCognitiveQuestionCount(count)
      ? count
      : LEGACY_INTENSITY_COUNTS[countText] ?? DEFAULT_COGNITIVE_QUESTION_COUNT,
    questionSeconds: isValidCognitiveQuestionSeconds(seconds) ? seconds : COGNITIVE_QUESTION_DURATION_SECONDS,
  }
}

export function encodeCognitiveStimulation({ questionCount, questionSeconds } = {}) {
  const count = isValidCognitiveQuestionCount(questionCount) ? questionCount : DEFAULT_COGNITIVE_QUESTION_COUNT
  const seconds = isValidCognitiveQuestionSeconds(questionSeconds) ? questionSeconds : COGNITIVE_QUESTION_DURATION_SECONDS
  return `${count}:${seconds}`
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

// Momento (en segundos desde el inicio) en que termina la repetición número k, contando los
// intervalos entre repeticiones y los descansos entre series. Ahí puede aparecer una pregunta.
export function repetitionEndSeconds(configuration, repetitionSeconds, k) {
  const { repetitions, intervalSeconds = 0, restSeconds = 0 } = configuration
  const before = k - 1
  const rests = Math.floor(before / repetitions)
  return k * repetitionSeconds + (before - rests) * Number(intervalSeconds || 0) + rests * Number(restSeconds || 0)
}

// Cuántas preguntas entran como mucho, questionSeconds cada una, sin superponerse y leídas enteras
// antes de que termine el ejercicio. repetitionSeconds: lo que dura una vuelta a la velocidad elegida.
export function getCognitiveQuestionTimeFit(configuration, repetitionSeconds, questionSeconds = COGNITIVE_QUESTION_DURATION_SECONDS) {
  const total = (configuration?.repetitions ?? 0) * (configuration?.series ?? 0)
  if (!Number.isInteger(total) || total < 2 || !(repetitionSeconds > 0)) return { fit: 0, durationSeconds: 0 }
  const durationSeconds = repetitionEndSeconds(configuration, repetitionSeconds, total)
  let fit = 0
  let freeAt = -Infinity
  for (let k = 1; k < total; k += 1) {
    const at = repetitionEndSeconds(configuration, repetitionSeconds, k)
    if (at >= freeAt && at + questionSeconds <= durationSeconds) {
      fit += 1
      freeAt = at + questionSeconds + COGNITIVE_QUESTION_GAP_SECONDS
    }
  }
  return { fit, durationSeconds }
}

// Aviso (no bloquea) si el ejercicio dura poco para leer todas las preguntas; null si alcanza.
export function getCognitiveQuestionTimeWarning(configuration, repetitionSeconds, count, questionSeconds = COGNITIVE_QUESTION_DURATION_SECONDS) {
  if (!isValidCognitiveQuestionCount(count) || !isValidCognitiveQuestionSeconds(questionSeconds)) return null
  const { fit, durationSeconds } = getCognitiveQuestionTimeFit(configuration, repetitionSeconds, questionSeconds)
  if (!(durationSeconds > 0) || count <= fit) return null
  const minutes = durationSeconds >= 90
    ? `unos ${Math.round(durationSeconds / 60)} min`
    : `unos ${Math.round(durationSeconds)} s`
  const reach = fit === 0
    ? 'no alcanza para leer ninguna'
    : `solo se ${fit === 1 ? 'llega' : 'llegan'} a leer ${fit} de las ${count}`
  return `Este ejercicio dura ${minutes}. Cada pregunta queda ${questionSeconds} s en pantalla, así que ${reach}. Podés sumar repeticiones, bajar la cantidad o los segundos.`
}

// Momentos de aparición: tras qué repetición completada se muestra cada pregunta. Los cambios de
// repetición se reparten en tantos tramos iguales como preguntas, y en cada tramo se elige uno al
// azar: aparecen en distintos momentos cada vez, pero repartidas a lo largo del ejercicio.
// Si se conoce lo que dura cada vuelta a la velocidad elegida (repetitionSeconds), además cada
// pregunta tiene sus questionSeconds completos antes de la siguiente y antes del final del ejercicio.
export function createCognitiveQuestionSchedule(configuration, count, random = Math.random, repetitionSeconds = 0, questionSeconds = COGNITIVE_QUESTION_DURATION_SECONDS) {
  const total = (configuration?.repetitions ?? 0) * (configuration?.series ?? 0)
  if (!Number.isInteger(total) || total < 2) return []
  const timed = repetitionSeconds > 0
  const endAt = (k) => repetitionEndSeconds(configuration, repetitionSeconds, k)
  const duration = timed ? endAt(total) : 0
  // Cambios de repetición posibles; con tiempo conocido, solo los que dejan leer la pregunta entera.
  const candidates = Array.from({ length: total - 1 }, (_, index) => index + 1)
    .filter((k) => !timed || endAt(k) + questionSeconds <= duration)
  const questions = Math.min(Number.isInteger(count) ? count : 0, candidates.length)
  if (questions <= 0) return []
  const picks = Array.from({ length: questions }, (_, index) => {
    const from = Math.floor((index * candidates.length) / questions)
    const to = Math.floor(((index + 1) * candidates.length) / questions)
    return from + Math.min(to - from - 1, Math.floor(random() * (to - from)))
  })
  if (!timed) return picks.map((index) => candidates[index])
  // Cada pregunta se corre hasta que la anterior haya tenido su tiempo completo. Una que ya no llega a tener
  // su lugar no se agenda (igual quedaría esperando sin aparecer); el formulario avisa a la
  // terapeuta cuando el ejercicio es corto para la cantidad elegida.
  // latest[i]: el momento más tardío para la pregunta i que todavía deja lugar a las siguientes.
  const latest = new Array(questions)
  let limit = candidates.length - 1
  for (let i = questions - 1; i >= 0; i -= 1) {
    if (i < questions - 1) {
      const nextAt = endAt(candidates[latest[i + 1]])
      while (limit >= 0 && endAt(candidates[limit]) + questionSeconds + COGNITIVE_QUESTION_GAP_SECONDS > nextAt) limit -= 1
    }
    latest[i] = Math.max(limit, 0)
    limit -= 1
  }
  const spaced = []
  let freeAt = -Infinity
  let last = -1
  for (const [i, pick] of picks.entries()) {
    let index = Math.max(Math.min(pick, latest[i]), last + 1)
    while (index < candidates.length && endAt(candidates[index]) < freeAt) index += 1
    if (index >= candidates.length) break
    spaced.push(candidates[index])
    last = index
    freeAt = endAt(candidates[index]) + questionSeconds + COGNITIVE_QUESTION_GAP_SECONDS
  }
  return spaced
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
