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

test('caps planned questions at the requested duration thresholds', () => {
  assert.equal(getMaximumCognitiveQuestions(3 * 60), 1)
  assert.equal(getMaximumCognitiveQuestions(5 * 60), 1)
  assert.equal(getMaximumCognitiveQuestions(6 * 60), 2)
  assert.equal(getMaximumCognitiveQuestions(12 * 60), 2)
  assert.equal(getMaximumCognitiveQuestions(13 * 60), 3)
  assert.equal(getMaximumCognitiveQuestions(20 * 60), 3)
  assert.equal(getMaximumCognitiveQuestions(21 * 60), 4)
  assert.equal(getMaximumCognitiveQuestions(Number.POSITIVE_INFINITY), 0)
})

test('intensity reduces the maximum while short exercises can produce no schedule', () => {
  assert.equal(getCognitiveQuestionCount(15 * 60, 'baja'), 1)
  assert.equal(getCognitiveQuestionCount(15 * 60, 'media'), 2)
  assert.equal(getCognitiveQuestionCount(15 * 60, 'alta'), 3)
  assert.deepEqual(
    createCognitivePromptSchedule({ repetitions: 2, series: 2, restSeconds: 30 }, 8, 'alta'),
    []
  )
})

test('chooses the nearest safe boundary before the target for the reported video configuration', () => {
  const videoDurationSeconds = 5.041667
  const mediaSpeedRate = 1
  const schedule = createCognitivePromptSchedule(
    { repetitions: 5, series: 3, restSeconds: 30 },
    videoDurationSeconds / mediaSpeedRate,
    'media'
  )

  assert.deepEqual(schedule, [{
    completedRepetitions: 8,
    atSeconds: 8 * videoDurationSeconds + 30,
  }])
})

test('uses the only safe candidate when it is before the target', () => {
  const schedule = createCognitivePromptSchedule(
    { repetitions: 2, series: 3, restSeconds: 30 },
    10,
    'alta'
  )

  assert.deepEqual(schedule, [{ completedRepetitions: 3, atSeconds: 60 }])
})

test('uses the only safe candidate when it is after the target', () => {
  const schedule = createCognitivePromptSchedule(
    { repetitions: 2, series: 3, restSeconds: 60 },
    25,
    'alta'
  )

  assert.deepEqual(schedule, [{ completedRepetitions: 3, atSeconds: 135 }])
})

test('chooses the closer candidate when safe boundaries are on both sides of the target', () => {
  const schedule = createCognitivePromptSchedule(
    { repetitions: 2, series: 4, restSeconds: 30 },
    10,
    'alta'
  )

  assert.deepEqual(schedule, [{ completedRepetitions: 5, atSeconds: 110 }])
})

test('does not schedule a prompt that would cross a series rest past the final-fifth deadline', () => {
  const configuration = { repetitions: 5, series: 3, restSeconds: 30 }
  const schedule = createCognitivePromptSchedule(configuration, 5, 'alta')
  const estimatedDuration = configuration.repetitions * configuration.series * 5 +
    (configuration.series - 1) * configuration.restSeconds

  assert.deepEqual(schedule, [{ completedRepetitions: 8, atSeconds: 70 }])
  assert.ok(schedule.every(({ atSeconds }) =>
    atSeconds + COGNITIVE_QUESTION_DURATION_SECONDS <= estimatedDuration * 0.8
  ))
})

test('schedules prompts at repetition boundaries, spaced apart, and outside the final fifth', () => {
  const configuration = { repetitions: 20, series: 3, restSeconds: 60 }
  const schedule = createCognitivePromptSchedule(configuration, 12, 'alta')
  const estimatedDuration = 60 * 12 + 2 * 60

  assert.equal(schedule.length, 3)
  assert.ok(schedule.every(({ completedRepetitions, atSeconds }, index) => {
    const atSeriesBoundary = completedRepetitions % configuration.repetitions === 0
    const lastQuestionFits = atSeconds + COGNITIVE_QUESTION_DURATION_SECONDS <= estimatedDuration * 0.8
    const isSpaced = index === 0 || atSeconds - schedule[index - 1].atSeconds >= 60
    return !atSeriesBoundary && atSeconds >= 60 && lastQuestionFits && isSpaced
  }))
})

test('schedules multiple unique questions at least 60 seconds apart', () => {
  const schedule = createCognitivePromptSchedule(
    { repetitions: 2, series: 5, restSeconds: 60 },
    10,
    'alta'
  )

  assert.deepEqual(schedule.map(({ completedRepetitions }) => completedRepetitions), [5, 7])
  assert.equal(new Set(schedule.map(({ completedRepetitions }) => completedRepetitions)).size, schedule.length)
  assert.ok(schedule.slice(1).every((prompt, index) =>
    prompt.atSeconds - schedule[index].atSeconds >= 60
  ))
})

test('question visibility time pauses when playback is paused or resting', () => {
  const remaining = COGNITIVE_QUESTION_DURATION_SECONDS * 1000

  assert.equal(advanceCognitiveQuestionTimer(remaining, 4000, false), remaining)
  assert.equal(advanceCognitiveQuestionTimer(remaining, 4000, true), 6000)
  assert.equal(advanceCognitiveQuestionTimer(1000, 1200, true), 0)
})

test('uses only enabled categories and never repeats a question in one exercise', () => {
  const selected = selectCognitiveQuestions(['calculo'], 10, () => 0)

  assert.equal(selected.length, 2)
  assert.equal(new Set(selected).size, selected.length)
  assert.ok(selected.every((question) => question.includes('¿') || question.includes('Si tenés')))
  assert.deepEqual(selectCognitiveQuestions([], 3), [])
})
