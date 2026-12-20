import assert from 'node:assert/strict'
import { test } from 'node:test'
import { exerciseCategories, exercisesById, renamedExerciseIds } from './exercises.js'
import { guestAllowedExerciseIds } from '../src/exerciseAccess.js'

const namesIn = (categoryId) => exerciseCategories.find(({ id }) => id === categoryId).items.map(({ name }) => name)

test('flexoextension sits in Codo and pronosupination replaces supination and pronation in Antebrazo', () => {
  assert.deepEqual(namesIn('codo'), ['Flexoextensión'])
  assert.deepEqual(namesIn('antebrazo'), ['Pronosupinación'])
  assert.deepEqual(namesIn('muneca'), ['Desviaciones'])
})

test('renamed and guest exercise ids point to exercises in the catalog', () => {
  for (const [from, to] of Object.entries(renamedExerciseIds)) {
    assert.ok(!exercisesById.has(from), `${from} ya no está en el catálogo`)
    assert.ok(exercisesById.has(to), `${to} está en el catálogo`)
  }
  for (const id of guestAllowedExerciseIds) assert.ok(exercisesById.has(id), id)
})
