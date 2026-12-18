import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatExerciseSessionDate } from './exerciseSessionDate.js'

test('formats exercise session dates without shifting the calendar day', () => {
  assert.equal(formatExerciseSessionDate('2026-12-03'), '3 de diciembre de 2026')
})

test('shows a readable fallback when the session date is missing or invalid', () => {
  assert.equal(formatExerciseSessionDate(null), 'Fecha no disponible')
  assert.equal(formatExerciseSessionDate(undefined), 'Fecha no disponible')
  assert.equal(formatExerciseSessionDate(''), 'Fecha no disponible')
  assert.equal(formatExerciseSessionDate('no-es-una-fecha'), 'Fecha no disponible')
})
