export const COGNITIVE_QUESTION_DURATION_SECONDS = 10
export const COGNITIVE_CATEGORIES = [
  { id: 'lenguaje', label: 'Lenguaje' },
  { id: 'memoria', label: 'Memoria' },
  { id: 'calculo', label: 'Cálculo' },
  { id: 'cultura-general', label: 'Cultura general' },
]
export const COGNITIVE_INTENSITIES = [
  { id: 'baja', label: 'Baja' },
  { id: 'media', label: 'Media' },
  { id: 'alta', label: 'Alta' },
]

const QUESTION_BANK = {
  lenguaje: [
    'Decí tres palabras que comiencen con la letra M.',
    'Nombrá tres animales.',
    'Decí tres frutas de color rojo.',
  ],
  memoria: [
    'Recordá tres objetos que podrías encontrar en una cocina.',
    'Nombrá tres cosas que necesitás para salir de tu casa.',
  ],
  calculo: [
    '¿Cuánto es 5 más 3?',
    'Si tenés 10 caramelos y regalás 2, ¿cuántos te quedan?',
  ],
  'cultura-general': [
    'Nombrá una provincia de Argentina.',
    '¿Cuál es la capital de Argentina?',
    'Nombrá tres medios de transporte.',
  ],
}

const MAX_QUESTIONS_ABOVE_20_MINUTES = 4
const FIRST_QUESTION_AFTER_SECONDS = 60
const MAX_PROMPT_WINDOW_RATIO = 0.8
const MIN_QUESTION_GAP_SECONDS = 60

export function getMaximumCognitiveQuestions(durationSeconds) {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return 0
  if (durationSeconds <= 5 * 60) return 1
  if (durationSeconds <= 12 * 60) return 2
  if (durationSeconds <= 20 * 60) return 3
  return MAX_QUESTIONS_ABOVE_20_MINUTES
}

export function getCognitiveQuestionCount(durationSeconds, intensity) {
  const maximum = getMaximumCognitiveQuestions(durationSeconds)
  if (maximum === 0) return 0
  if (intensity === 'baja') return 1
  if (intensity === 'media') return Math.max(1, Math.ceil(maximum / 2))
  if (intensity === 'alta') return maximum
  return 0
}

export function advanceCognitiveQuestionTimer(remainingMilliseconds, elapsedMilliseconds, isActive) {
  if (!isActive) return remainingMilliseconds
  return Math.max(0, remainingMilliseconds - Math.max(0, elapsedMilliseconds))
}

function getTimeAtRepetitionBoundary(completedRepetitions, repetitions, repetitionDuration, restSeconds) {
  const completedRests = Math.floor((completedRepetitions - 1) / repetitions)
  return completedRepetitions * repetitionDuration + completedRests * restSeconds
}

function getPromptEndTime(startRepetitions, totalRepetitions, repetitions, repetitionDuration, restSeconds, startSeconds) {
  let completedRepetitions = startRepetitions
  let remainingActiveSeconds = COGNITIVE_QUESTION_DURATION_SECONDS
  let elapsedSeconds = startSeconds

  while (remainingActiveSeconds > 0) {
    if (completedRepetitions >= totalRepetitions) return Number.POSITIVE_INFINITY
    if (completedRepetitions > 0 && completedRepetitions % repetitions === 0) {
      elapsedSeconds += restSeconds
    }

    const activeSeconds = Math.min(repetitionDuration, remainingActiveSeconds)
    elapsedSeconds += activeSeconds
    remainingActiveSeconds -= activeSeconds
    if (activeSeconds === repetitionDuration) completedRepetitions += 1
  }

  return elapsedSeconds
}

export function createCognitivePromptSchedule(configuration, repetitionDurationSeconds, intensity) {
  const { repetitions, series, restSeconds } = configuration
  if (!Number.isInteger(repetitions) || repetitions < 1 ||
    !Number.isInteger(series) || series < 1 ||
    !Number.isFinite(repetitionDurationSeconds) || repetitionDurationSeconds <= 0 ||
    !Number.isFinite(restSeconds) || restSeconds < 0) {
    return []
  }

  const totalRepetitions = repetitions * series
  const totalDuration = totalRepetitions * repetitionDurationSeconds + Math.max(0, series - 1) * restSeconds
  const requestedQuestions = getCognitiveQuestionCount(totalDuration, intensity)
  const lastPromptDeadline = totalDuration * MAX_PROMPT_WINDOW_RATIO
  const candidates = []

  for (let completedRepetitions = 1; completedRepetitions < totalRepetitions; completedRepetitions += 1) {
    if (completedRepetitions % repetitions === 0) continue
    const startSeconds = getTimeAtRepetitionBoundary(
      completedRepetitions,
      repetitions,
      repetitionDurationSeconds,
      restSeconds
    )
    const endSeconds = getPromptEndTime(
      completedRepetitions,
      totalRepetitions,
      repetitions,
      repetitionDurationSeconds,
      restSeconds,
      startSeconds
    )
    if (startSeconds >= FIRST_QUESTION_AFTER_SECONDS && endSeconds <= lastPromptDeadline) {
      candidates.push({ completedRepetitions, atSeconds: startSeconds })
    }
  }

  if (candidates.length === 0 || requestedQuestions === 0) return []

  const firstTarget = Math.max(FIRST_QUESTION_AFTER_SECONDS, totalDuration * 0.2)
  const lastTarget = lastPromptDeadline - COGNITIVE_QUESTION_DURATION_SECONDS
  if (firstTarget > lastTarget) return []

  const targets = []
  for (let questionIndex = 0; questionIndex < requestedQuestions; questionIndex += 1) {
    targets.push(firstTarget + (lastTarget - firstTarget) *
      ((questionIndex + 1) / (requestedQuestions + 1))
    )
  }

  const schedule = []
  const selectedRepetitions = new Set()
  for (const targetSeconds of targets) {
    let closestCandidate = null
    let closestDistance = Number.POSITIVE_INFINITY
    for (const candidate of candidates) {
      if (selectedRepetitions.has(candidate.completedRepetitions) ||
        schedule.some(({ atSeconds }) =>
          Math.abs(candidate.atSeconds - atSeconds) < MIN_QUESTION_GAP_SECONDS
        )) {
        continue
      }

      const distance = Math.abs(candidate.atSeconds - targetSeconds)
      if (distance < closestDistance) {
        closestCandidate = candidate
        closestDistance = distance
      }
    }

    if (closestCandidate) {
      schedule.push(closestCandidate)
      selectedRepetitions.add(closestCandidate.completedRepetitions)
    }
  }

  return schedule.sort((first, second) => first.atSeconds - second.atSeconds)
}

export function selectCognitiveQuestions(categories, count, random = Math.random) {
  const categorySet = new Set(categories)
  const questionPool = COGNITIVE_CATEGORIES
    .filter(({ id }) => categorySet.has(id))
    .flatMap(({ id }) => QUESTION_BANK[id])

  for (let index = questionPool.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1))
    ;[questionPool[index], questionPool[swapIndex]] = [questionPool[swapIndex], questionPool[index]]
  }

  return questionPool.slice(0, Math.max(0, count))
}
