import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  advanceCognitiveQuestionTimer,
  COGNITIVE_QUESTION_COUNT_LIMITS,
  COGNITIVE_QUESTION_DURATION_SECONDS,
  createCognitiveQuestionSchedule,
  getCognitiveQuestionCountProblem,
  getMaximumCognitiveQuestions,
  isValidCognitiveQuestionCount,
  selectCognitiveQuestions,
  storedCognitiveQuestionCount,
} from './cognitive-stimulation.js'

// Generador con semilla (mulberry32) para que la prueba sea repetible.
function seeded(seed) {
  let value = seed >>> 0
  return () => {
    value = (value + 0x6d2b79f5) >>> 0
    let t = value
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

test('each question stays 30 seconds and its timer stops while paused', () => {
  assert.equal(COGNITIVE_QUESTION_DURATION_SECONDS, 30)
  assert.ok(COGNITIVE_QUESTION_DURATION_SECONDS <= 60)
  assert.equal(advanceCognitiveQuestionTimer(30000, 1000, true), 29000)
  assert.equal(advanceCognitiveQuestionTimer(29000, 5000, false), 29000)
  assert.equal(advanceCognitiveQuestionTimer(500, 1000, true), 0)
  assert.equal(advanceCognitiveQuestionTimer(1000, -50, true), 1000)
})

test('the question count is a whole number from 1 to 10, and older intensities still load', () => {
  assert.deepEqual(COGNITIVE_QUESTION_COUNT_LIMITS, { min: 1, max: 10 })
  assert.ok(isValidCognitiveQuestionCount(1))
  assert.ok(isValidCognitiveQuestionCount(10))
  for (const value of [0, 11, 2.5, '3', null, undefined]) assert.equal(isValidCognitiveQuestionCount(value), false)
  assert.equal(storedCognitiveQuestionCount('4'), 4)
  assert.equal(storedCognitiveQuestionCount(7), 7)
  assert.equal(storedCognitiveQuestionCount('baja'), 1)
  assert.equal(storedCognitiveQuestionCount('media'), 2)
  assert.equal(storedCognitiveQuestionCount('alta'), 4)
  assert.equal(storedCognitiveQuestionCount(null), 2)
  assert.equal(storedCognitiveQuestionCount('99'), 2)
})

test('a count that does not fit the exercise is reported, never changed silently', () => {
  assert.equal(getMaximumCognitiveQuestions({ repetitions: 3, series: 2 }), 5)
  assert.equal(getMaximumCognitiveQuestions({ repetitions: 1, series: 1 }), 0)
  assert.equal(getMaximumCognitiveQuestions({ repetitions: 20, series: 3 }), 10)
  assert.equal(getCognitiveQuestionCountProblem({ repetitions: 3, series: 2 }, 5), null)
  assert.match(getCognitiveQuestionCountProblem({ repetitions: 3, series: 2 }, 6), /6 repeticiones en total caben hasta 5 preguntas/)
  assert.match(getCognitiveQuestionCountProblem({ repetitions: 1, series: 1 }, 1), /una sola repetición/)
  assert.match(getCognitiveQuestionCountProblem({ repetitions: 10, series: 2 }, 0), /entre 1 y 10/)
})

test('questions appear after random repetitions, one per equal stretch of the exercise, never twice at once', () => {
  for (const [repetitions, series, count] of [[3, 2, 5], [10, 2, 4], [5, 2, 3], [12, 3, 10], [2, 1, 1], [8, 1, 1]]) {
    const total = repetitions * series
    const seen = new Set()
    for (let seed = 1; seed <= 200; seed += 1) {
      const schedule = createCognitiveQuestionSchedule({ repetitions, series }, count, seeded(seed))
      assert.equal(schedule.length, count, `${repetitions}×${series}, ${count}: cantidad elegida`)
      // Siempre después de una repetición completa y antes de la última: nunca con el ejercicio terminado.
      assert.ok(schedule.every((rep) => Number.isInteger(rep) && rep >= 1 && rep <= total - 1))
      // Orden estricto: dos preguntas nunca comparten el mismo momento.
      assert.ok(schedule.every((rep, index) => index === 0 || rep > schedule[index - 1]))
      // Equilibrio: la pregunta i cae dentro de su tramo i de los cambios de repetición.
      schedule.forEach((rep, index) => {
        const from = Math.floor((index * (total - 1)) / count)
        const to = Math.floor(((index + 1) * (total - 1)) / count)
        assert.ok(rep - 1 >= from && rep - 1 < to, `${repetitions}×${series}: pregunta ${index + 1} en su tramo`)
      })
      seen.add(schedule.join(','))
    }
    // Aleatorio: si el tramo deja elegir, los momentos cambian de una sesión a otra.
    if (total - 1 > count) assert.ok(seen.size > 1, `${repetitions}×${series}: varía`)
  }
  assert.deepEqual(createCognitiveQuestionSchedule({ repetitions: 1, series: 1 }, 2), [])
  assert.deepEqual(createCognitiveQuestionSchedule({ repetitions: 4, series: 1 }, 0), [])
})

test('each batch uses distinct questions chosen at random from all categories', () => {
  const first = selectCognitiveQuestions(10, seeded(3))
  assert.equal(first.length, 10)
  assert.equal(new Set(first).size, 10)
  const second = selectCognitiveQuestions(10, seeded(11))
  assert.notDeepEqual(first, second)
  assert.equal(selectCognitiveQuestions(0).length, 0)
})
