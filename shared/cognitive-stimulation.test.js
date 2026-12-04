import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  advanceCognitiveQuestionTimer,
  COGNITIVE_QUESTION_DURATION_SECONDS,
  createCognitivePromptSchedule,
  getCognitiveQuestionCount,
  getMaximumCognitiveQuestions,
  selectCognitiveQuestions,
} from './cognitive-stimulation.js'

function assertSafeSchedule(schedule, configuration, repetitionDuration, intensity) {
  const totalRepetitions = configuration.repetitions * configuration.series
  const totalDuration = totalRepetitions * repetitionDuration +
    Math.max(0, configuration.series - 1) * configuration.restSeconds
  const requestedQuestions = getCognitiveQuestionCount(totalRepetitions, intensity)
  const minimumRepetitionGap = Math.floor(totalRepetitions / (requestedQuestions + 1))

  assert.ok(schedule.every(({ completedRepetitions, atSeconds }) =>
    completedRepetitions >= Math.ceil(totalRepetitions * 0.2) &&
    completedRepetitions < totalRepetitions * 0.8 &&
    completedRepetitions % configuration.repetitions !== 0 &&
    atSeconds + COGNITIVE_QUESTION_DURATION_SECONDS <= totalDuration * 0.8
  ))
  assert.ok(schedule.every((prompt, index) => schedule.every((other, otherIndex) =>
    index === otherIndex ||
    Math.abs(prompt.completedRepetitions - other.completedRepetitions) >= minimumRepetitionGap &&
    Math.abs(prompt.completedRepetitions - other.completedRepetitions) * repetitionDuration >=
      COGNITIVE_QUESTION_DURATION_SECONDS
  )))
}

test('question budget is based on repetitions and intensity, not estimated minutes', () => {
  assert.equal(getMaximumCognitiveQuestions(9), 0)
  assert.equal(getMaximumCognitiveQuestions(10), 1)
  assert.equal(getMaximumCognitiveQuestions(30), 3)
  assert.equal(getMaximumCognitiveQuestions(60), 4)
  assert.equal(getMaximumCognitiveQuestions(Number.POSITIVE_INFINITY), 0)

  assert.equal(getCognitiveQuestionCount(10, 'baja'), 1)
  assert.equal(getCognitiveQuestionCount(30, 'media'), 2)
  assert.equal(getCognitiveQuestionCount(60, 'alta'), 4)
  assert.equal(getCognitiveQuestionCount(3, 'alta'), 0)
  assert.equal(getCognitiveQuestionCount(60, 'desconocida'), 0)
})

test('case A: low intensity schedules at most one question for two series of five', () => {
  const configuration = { repetitions: 5, series: 2, restSeconds: 30 }
  const schedule = createCognitivePromptSchedule(configuration, 8, 'baja')

  assert.equal(schedule.length, 1)
  assert.equal(schedule[0].completedRepetitions, 4)
  assertSafeSchedule(schedule, configuration, 8, 'baja')
})

test('case B: medium intensity distributes two questions across three series', () => {
  const configuration = { repetitions: 10, series: 3, restSeconds: 30 }
  const schedule = createCognitivePromptSchedule(configuration, 8, 'media')
  const scheduledSeries = schedule.map(({ completedRepetitions }) =>
    Math.ceil(completedRepetitions / configuration.repetitions)
  )

  assert.equal(schedule.length, 2)
  assert.deepEqual(scheduledSeries, [1, 3])
  assertSafeSchedule(schedule, configuration, 8, 'media')
})

test('case C: high intensity uses more opportunities for four series of fifteen without clustering', () => {
  const configuration = { repetitions: 15, series: 4, restSeconds: 30 }
  const schedule = createCognitivePromptSchedule(configuration, 8, 'alta')
  const scheduledSeries = schedule.map(({ completedRepetitions }) =>
    Math.ceil(completedRepetitions / configuration.repetitions)
  )

  assert.ok(schedule.length > 2)
  assert.ok(schedule.length <= 4)
  assert.deepEqual(scheduledSeries, [1, 2, 3])
  assertSafeSchedule(schedule, configuration, 8, 'alta')
})

test('case D: high intensity does not force prompts into one series of three', () => {
  const configuration = { repetitions: 3, series: 1, restSeconds: 0 }

  assert.deepEqual(createCognitivePromptSchedule(configuration, 8, 'alta'), [])
})

test('enabled categories cap the schedule to questions that exist in their banks', () => {
  const configuration = { repetitions: 20, series: 3, restSeconds: 0 }
  const categories = ['memoria']
  const schedule = createCognitivePromptSchedule(configuration, 5, 'alta', categories)
  const questions = selectCognitiveQuestions(categories, schedule.length, () => 0)

  assert.equal(schedule.length, 2)
  assert.equal(questions.length, 2)
  assert.equal(new Set(questions).size, questions.length)
})

test('does not schedule at the start, inside a repetition, at a rest, or near completion', () => {
  const configuration = { repetitions: 20, series: 3, restSeconds: 60 }
  const schedule = createCognitivePromptSchedule(configuration, 12, 'alta')

  assert.ok(schedule.length > 0)
  assertSafeSchedule(schedule, configuration, 12, 'alta')
})

test('does not schedule prompts too close to finish the previous ten-second display', () => {
  const configuration = { repetitions: 60, series: 1, restSeconds: 0 }
  const schedule = createCognitivePromptSchedule(configuration, 1.5, 'alta')
  const minimumRepetitionGap = Math.floor(
    configuration.repetitions / (getCognitiveQuestionCount(configuration.repetitions, 'alta') + 1)
  )

  assert.ok(schedule.length >= 2)
  assert.ok(schedule.slice(1).every((prompt, index) =>
    prompt.completedRepetitions - schedule[index].completedRepetitions >= minimumRepetitionGap &&
    (prompt.completedRepetitions - schedule[index].completedRepetitions) * 1.5 >=
      COGNITIVE_QUESTION_DURATION_SECONDS
  ))
  assertSafeSchedule(schedule, configuration, 1.5, 'alta')
})

test('question visibility time pauses and resumes with exercise playback', () => {
  const remaining = COGNITIVE_QUESTION_DURATION_SECONDS * 1000

  assert.equal(advanceCognitiveQuestionTimer(remaining, 4000, false), remaining)
  assert.equal(advanceCognitiveQuestionTimer(remaining, 4000, true), 6000)
  assert.equal(advanceCognitiveQuestionTimer(1000, 1200, true), 0)
})

test('uses enabled categories and selects no duplicate questions', () => {
  const selected = selectCognitiveQuestions(['calculo'], 10, () => 0)

  assert.equal(selected.length, 2)
  assert.equal(new Set(selected).size, selected.length)
  assert.ok(selected.every((question) => question.includes('¿') || question.includes('Si tenés')))
  assert.deepEqual(selectCognitiveQuestions([], 3), [])
})
