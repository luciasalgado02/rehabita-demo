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

const REPETITIONS_PER_COGNITIVE_QUESTION = 10
const MAX_COGNITIVE_QUESTIONS = 4
const MIN_PROMPT_PROGRESS_RATIO = 0.2
const MAX_PROMPT_WINDOW_RATIO = 0.8

export function getMaximumCognitiveQuestions(totalRepetitions) {
  if (!Number.isInteger(totalRepetitions) || totalRepetitions <= 0) return 0
  return Math.min(
    MAX_COGNITIVE_QUESTIONS,
    Math.floor(totalRepetitions / REPETITIONS_PER_COGNITIVE_QUESTION)
  )
}

export function getCognitiveQuestionCount(totalRepetitions, intensity) {
  const intensityLimit = intensity === 'baja'
    ? 1
    : intensity === 'media'
      ? 2
      : intensity === 'alta'
        ? MAX_COGNITIVE_QUESTIONS
        : 0
  return Math.min(getMaximumCognitiveQuestions(totalRepetitions), intensityLimit)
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

function getTargetSeries(availableSeries, questionCount) {
  if (questionCount === 1) {
    return [availableSeries[Math.floor((availableSeries.length - 1) / 2)]]
  }

  return Array.from({ length: questionCount }, (_, index) => {
    const targetIndex = Math.round(index * (availableSeries.length - 1) / (questionCount - 1))
    return availableSeries[targetIndex]
  })
}

export function createCognitivePromptSchedule(configuration, repetitionDurationSeconds, intensity, categories) {
  const { repetitions, series, restSeconds } = configuration
  if (!Number.isInteger(repetitions) || repetitions < 1 ||
    !Number.isInteger(series) || series < 1 ||
    !Number.isFinite(repetitionDurationSeconds) || repetitionDurationSeconds <= 0 ||
    !Number.isFinite(restSeconds) || restSeconds < 0) {
    return []
  }

  const totalRepetitions = repetitions * series
  const totalDuration = totalRepetitions * repetitionDurationSeconds + Math.max(0, series - 1) * restSeconds
  const categoryLimit = categories === undefined
    ? MAX_COGNITIVE_QUESTIONS
    : getCognitiveQuestionPool(categories).length
  const requestedQuestions = Math.min(
    getCognitiveQuestionCount(totalRepetitions, intensity),
    categoryLimit
  )
  if (requestedQuestions === 0) return []

  const firstPromptRepetition = Math.ceil(totalRepetitions * MIN_PROMPT_PROGRESS_RATIO)
  const lastPromptRepetition = Math.ceil(totalRepetitions * MAX_PROMPT_WINDOW_RATIO) - 1
  const lastPromptDeadline = totalDuration * MAX_PROMPT_WINDOW_RATIO
  const candidates = []

  for (let completedRepetitions = 1; completedRepetitions < totalRepetitions; completedRepetitions += 1) {
    if (completedRepetitions % repetitions === 0 ||
      completedRepetitions < firstPromptRepetition ||
      completedRepetitions > lastPromptRepetition) continue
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
    if (endSeconds <= lastPromptDeadline) {
      candidates.push({
        completedRepetitions,
        atSeconds: startSeconds,
        seriesIndex: Math.floor((completedRepetitions - 1) / repetitions),
      })
    }
  }

  if (candidates.length === 0) return []

  const availableSeries = [...new Set(candidates.map(({ seriesIndex }) => seriesIndex))]
  const targetSeries = getTargetSeries(availableSeries, requestedQuestions)
  const assignmentsPerSeries = new Map()
  for (const seriesIndex of targetSeries) {
    assignmentsPerSeries.set(seriesIndex, (assignmentsPerSeries.get(seriesIndex) || 0) + 1)
  }

  const schedule = []
  const assignmentsInSeries = new Map()
  const minimumRepetitionGap = Math.max(1, Math.floor(totalRepetitions / (requestedQuestions + 1)))

  for (const seriesIndex of targetSeries) {
    const candidatesInSeries = candidates.filter((candidate) => candidate.seriesIndex === seriesIndex)
    const assignmentCount = assignmentsPerSeries.get(seriesIndex)
    const assignmentIndex = assignmentsInSeries.get(seriesIndex) || 0
    assignmentsInSeries.set(seriesIndex, assignmentIndex + 1)
    const targetProgress = assignmentCount === 1
      ? 0.9
      : 0.2 + 0.6 * ((assignmentIndex + 1) / (assignmentCount + 1))
    const firstCandidate = candidatesInSeries[0]
    const lastCandidate = candidatesInSeries[candidatesInSeries.length - 1]
    const targetRepetition = firstCandidate.completedRepetitions +
      (lastCandidate.completedRepetitions - firstCandidate.completedRepetitions) * targetProgress

    const selectedCandidate = candidatesInSeries
      .filter((candidate) => schedule.every((scheduled) => {
        const repetitionGap = Math.abs(candidate.completedRepetitions - scheduled.completedRepetitions)
        return repetitionGap >= minimumRepetitionGap &&
          repetitionGap * repetitionDurationSeconds >= COGNITIVE_QUESTION_DURATION_SECONDS
      }))
      .sort((first, second) =>
        Math.abs(first.completedRepetitions - targetRepetition) -
        Math.abs(second.completedRepetitions - targetRepetition) ||
        first.completedRepetitions - second.completedRepetitions
      )[0]

    if (selectedCandidate) schedule.push(selectedCandidate)
  }

  return schedule
    .sort((first, second) => first.completedRepetitions - second.completedRepetitions)
    .map(({ completedRepetitions, atSeconds }) => ({ completedRepetitions, atSeconds }))
}

function getCognitiveQuestionPool(categories) {
  const categorySet = new Set(Array.isArray(categories) ? categories : [])
  return COGNITIVE_CATEGORIES
    .filter(({ id }) => categorySet.has(id))
    .flatMap(({ id }) => QUESTION_BANK[id])
}

export function selectCognitiveQuestions(categories, count, random = Math.random) {
  const questionPool = getCognitiveQuestionPool(categories)
  for (let index = questionPool.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1))
    ;[questionPool[index], questionPool[swapIndex]] = [questionPool[swapIndex], questionPool[index]]
  }

  return questionPool.slice(0, Math.max(0, count))
}
