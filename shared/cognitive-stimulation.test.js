import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  advanceCognitiveQuestionTimer,
  COGNITIVE_QUESTION_COUNT_LIMITS,
  COGNITIVE_QUESTION_DURATION_SECONDS,
  createCognitiveQuestionSchedule,
  getCognitiveQuestionCountProblem,
  getCognitiveQuestionTimeFit,
  encodeCognitiveStimulation,
  isValidCognitiveQuestionSeconds,
  storedCognitiveStimulation,
  getCognitiveQuestionTimeWarning,
  repetitionEndSeconds,
  getMaximumCognitiveQuestions,
  isValidCognitiveQuestionCount,
  selectCognitiveQuestions,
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
  assert.equal(storedCognitiveStimulation('4').questionCount, 4)
  assert.equal(storedCognitiveStimulation(7).questionCount, 7)
  assert.equal(storedCognitiveStimulation('baja').questionCount, 1)
  assert.equal(storedCognitiveStimulation('media').questionCount, 2)
  assert.equal(storedCognitiveStimulation('alta').questionCount, 4)
  assert.equal(storedCognitiveStimulation(null).questionCount, 2)
  assert.equal(storedCognitiveStimulation('99').questionCount, 2)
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

test('the form warns when the exercise is too short to read every question, without blocking', () => {
  // Prensiones 2 × 2 a velocidad media (8 s por vuelta), intervalo 2 s y descanso 6 s: 46 s.
  const short = { repetitions: 2, series: 2, intervalSeconds: 2, restSeconds: 6 }
  assert.deepEqual([1, 2, 3, 4].map((k) => repetitionEndSeconds(short, 8, k)), [8, 18, 32, 42])
  assert.deepEqual(getCognitiveQuestionTimeFit(short, 8), { fit: 1, durationSeconds: 42 })
  assert.equal(getCognitiveQuestionTimeWarning(short, 8, 1), null)
  assert.match(getCognitiveQuestionTimeWarning(short, 8, 3), /dura unos 42 s.*30 s en pantalla.*solo se llega a leer 1 de las 3.*bajar la cantidad o los segundos/)
  // 10 × 2 a 4 s por vuelta, intervalo 1 s y descanso 20 s: 118 s, entran 3.
  const long = { repetitions: 10, series: 2, intervalSeconds: 1, restSeconds: 20 }
  assert.deepEqual(getCognitiveQuestionTimeFit(long, 4), { fit: 3, durationSeconds: 118 })
  assert.equal(getCognitiveQuestionTimeWarning(long, 4, 3), null)
  assert.match(getCognitiveQuestionTimeWarning(long, 4, 5), /dura unos 2 min.*solo se llegan a leer 3 de las 5/)
  // Una sola vuelta corta: no hay tiempo para ninguna.
  assert.match(getCognitiveQuestionTimeWarning({ repetitions: 2, series: 1 }, 3, 1), /no alcanza para leer ninguna/)
})

test('with a known repetition time, questions start at least 30 seconds apart', () => {
  const configuration = { repetitions: 15, series: 2, intervalSeconds: 1, restSeconds: 20 }
  assert.ok(getCognitiveQuestionTimeFit(configuration, 4).fit >= 4)
  for (let seed = 1; seed <= 200; seed += 1) {
    const schedule = createCognitiveQuestionSchedule(configuration, 4, seeded(seed), 4)
    assert.ok(schedule.length >= 1 && schedule.length <= 4)
    const times = schedule.map((k) => repetitionEndSeconds(configuration, 4, k))
    assert.ok(times.every((t, i) => i === 0 || t - times[i - 1] >= COGNITIVE_QUESTION_DURATION_SECONDS + 1), `semilla ${seed}: ${times}`)
    assert.ok(schedule.every((k) => k >= 1 && k <= 29))
    const end = repetitionEndSeconds(configuration, 4, 30)
    assert.ok(times.every((t) => t + COGNITIVE_QUESTION_DURATION_SECONDS <= end), 'cada una se lee entera')
  }
  // Si el formulario no avisa (la cantidad entra), se agendan todas, sea cual sea el sorteo.
  for (const [config, seconds] of [[{ repetitions: 15, series: 2, intervalSeconds: 1, restSeconds: 20 }, 4], [{ repetitions: 10, series: 2, intervalSeconds: 1, restSeconds: 20 }, 4], [{ repetitions: 12, series: 3, intervalSeconds: 0, restSeconds: 30 }, 3.2], [{ repetitions: 5, series: 2, intervalSeconds: 0, restSeconds: 10 }, 8]]) {
    const { fit } = getCognitiveQuestionTimeFit(config, seconds)
    for (let count = 1; count <= Math.min(fit, 10); count += 1) {
      assert.equal(getCognitiveQuestionTimeWarning(config, seconds, count), null)
      for (let seed = 1; seed <= 300; seed += 1) {
        assert.equal(createCognitiveQuestionSchedule(config, count, seeded(seed), seconds).length, count, `${JSON.stringify(config)} ${count} semilla ${seed}`)
      }
    }
  }
  // Si no entran, se agendan solo las que tienen sus 30 s (nunca dos encimadas).
  const short = createCognitiveQuestionSchedule({ repetitions: 2, series: 2, intervalSeconds: 2, restSeconds: 6 }, 3, seeded(5), 8)
  assert.ok(short.length >= 1 && short.length <= 2)
})

test('seconds per question are chosen per exercise and stored with the count', () => {
  assert.ok(isValidCognitiveQuestionSeconds(5) && isValidCognitiveQuestionSeconds(120))
  assert.ok(!isValidCognitiveQuestionSeconds(4) && !isValidCognitiveQuestionSeconds(121) && !isValidCognitiveQuestionSeconds(7.5))
  assert.equal(encodeCognitiveStimulation({ questionCount: 3, questionSeconds: 45 }), '3:45')
  assert.deepEqual(storedCognitiveStimulation('3:45'), { questionCount: 3, questionSeconds: 45 })
  // Valores guardados antes: solo cantidad o intensidad, con 30 s.
  assert.deepEqual(storedCognitiveStimulation('3'), { questionCount: 3, questionSeconds: 30 })
  assert.deepEqual(storedCognitiveStimulation('alta'), { questionCount: 4, questionSeconds: 30 })
  assert.deepEqual(storedCognitiveStimulation(null), { questionCount: 2, questionSeconds: 30 })
  // Con menos segundos por pregunta entran más en el mismo ejercicio.
  const short = { repetitions: 2, series: 2, intervalSeconds: 2, restSeconds: 6 }
  assert.equal(getCognitiveQuestionTimeFit(short, 8, 30).fit, 1)
  // 9 s: la primera (a los 8 s) se cierra a los 17 s, 1 s antes de que toque la segunda (18 s).
  assert.equal(getCognitiveQuestionTimeFit(short, 8, 9).fit, 3)
  assert.equal(getCognitiveQuestionTimeWarning(short, 8, 3, 9), null)
  // 10 s: la primera se cierra justo cuando tocaría la segunda; sin margen no entran las 3.
  assert.equal(getCognitiveQuestionTimeFit(short, 8, 10).fit, 2)
  assert.match(getCognitiveQuestionTimeWarning(short, 8, 3, 10), /solo se llegan a leer 2 de las 3/)
  assert.match(getCognitiveQuestionTimeWarning(short, 8, 3, 20), /queda 20 s en pantalla/)
  for (let seed = 1; seed <= 100; seed += 1) {
    const schedule = createCognitiveQuestionSchedule(short, 3, seeded(seed), 8, 9)
    assert.deepEqual(schedule, [1, 2, 3])
  }
})
