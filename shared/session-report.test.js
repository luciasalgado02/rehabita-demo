import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  isValidIntervalSeconds,
  isValidPatientReport,
  isValidSessionReview,
  patientAnswerLabel,
  reviewStatusLabel,
} from './session-report.js'

test('the patient answer is optional and only «Hice una parte» can carry a count', () => {
  assert.equal(isValidPatientReport({ answer: 'todo' }, 6), true)
  assert.equal(isValidPatientReport({ answer: 'parte', repetitions: 4 }, 6), true)
  assert.equal(isValidPatientReport({ answer: 'parte' }, 6), true)
  assert.equal(isValidPatientReport({ answer: 'omitido' }, 6), true)
  assert.equal(isValidPatientReport({ answer: 'todo', repetitions: 6 }, 6), false)
  assert.equal(isValidPatientReport({ answer: 'parte', repetitions: 7 }, 6), false)
  assert.equal(isValidPatientReport({ answer: 'parte', repetitions: 1.5 }, 6), false)
  assert.equal(isValidPatientReport({ answer: 'tal vez' }, 6), false)
  assert.equal(isValidPatientReport(null, 6), false)
})

test('the therapist review needs a decision; count and note are optional and bounded', () => {
  assert.equal(isValidSessionReview({ status: 'realizado' }, 6), true)
  assert.equal(isValidSessionReview({ status: 'parcial', repetitions: 4, note: 'ok' }, 6), true)
  assert.equal(isValidSessionReview({ status: 'no_realizado', repetitions: 0 }, 6), true)
  assert.equal(isValidSessionReview({ status: 'pendiente' }, 6), false)
  assert.equal(isValidSessionReview({ status: 'parcial', repetitions: 7 }, 6), false)
  assert.equal(isValidSessionReview({ status: 'parcial', note: 'x'.repeat(501) }, 6), false)
  assert.equal(isValidSessionReview({ status: 'parcial', note: 5 }, 6), false)
})

test('the interval goes from 0 to 60 s in steps of 0.5 s and may be left out', () => {
  for (const value of [undefined, 0, 0.5, 2, 60]) assert.equal(isValidIntervalSeconds(value), true, String(value))
  for (const value of [-0.5, 60.5, 0.3, '2', null, Number.NaN]) assert.equal(isValidIntervalSeconds(value), false, String(value))
})

test('labels: no answer and no review read as such', () => {
  assert.equal(patientAnswerLabel(null), 'Sin respuesta')
  assert.equal(patientAnswerLabel('omitido'), 'Sin respuesta')
  assert.equal(patientAnswerLabel('parte'), 'Hice una parte')
  assert.equal(reviewStatusLabel(undefined), 'Pendiente de revisión')
  assert.equal(reviewStatusLabel('parcial'), 'Parcialmente realizado')
})
