// Lógica pura de las actividades integradas (sin navegador ni WebGL).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as valle from './valle/clips.js'
import * as jardin from './jardin/clips.js'
import * as puente from './puente/clips.js'
import { applyClipPose, createSkeleton, waypoints as puenteWaypoints } from './puente/poses.js'
import { waypoints } from './jardin/poses.js'
import * as gesture from './muelle/gesture.js'
import { lanternLevels, lanternRangesFor } from './muelle/lanterns.js'
import { exerciseAnimations } from '../exerciseAnimations.js'
import { exerciseCategories } from '../../shared/exercises.js'

test('each activity cycle starts and ends at rest, with the durations of the reference videos', () => {
  const cases = [
    ['valle F', valle.cycleDuration(valle.timingFor('F')), (t) => valle.progressAt('F', t).s, 4.5],
    ['jardín A', jardin.cycleDuration(jardin.timingFor('A')), (t) => jardin.progressAt('A', t).s, 4.5],
    ['jardín B', jardin.cycleDuration(jardin.timingFor('B')), (t) => jardin.progressAt('B', t).s, 5],
    ['muelle', gesture.cycleDuration(gesture.REFERENCE_TIMING), (t) => gesture.poseAt(t).level, 3.4],
    ['puente L', puente.cycleDuration(puente.timingFor('L')), (t) => puente.progressAt('L', t).s, 6.5],
  ]
  for (const [name, T, levelAt, expected] of cases) {
    assert.ok(Math.abs(T - expected) < 1e-9, `${name}: ${T}`)
    assert.ok(levelAt(0) < 1e-6, `${name} empieza en reposo`)
    assert.ok(levelAt(T) < 1e-6, `${name} termina en reposo`)
    assert.ok(Math.max(...Array.from({ length: 50 }, (_, i) => levelAt((T * i) / 49))) > 0.9, `${name} llega al final del recorrido`)
  }
})

test('the garden keeps its two routes apart: flowers (internal rotation) and butterflies (external rotation)', () => {
  assert.deepEqual(jardin.BLOCK_ORDER, ['A', 'B'])
  assert.equal(jardin.CLIPS.A.clipName, 'A_Espalda')
  assert.equal(jardin.CLIPS.B.clipName, 'B_Cabeza')
  assert.equal(jardin.promptAt('A', 'out', 0.9), 'Llevá las manos hacia tu espalda')
  assert.equal(jardin.promptAt('B', 'out', 0.1), 'Abrí los brazos por los lados')
  assert.equal(jardin.promptAt('B', 'out', 0.9), 'Acercá las manos detrás de la cabeza')
  // A lleva las manos a la espalda (debajo de los hombros); B, detrás de la cabeza.
  for (const side of [1, -1]) {
    assert.ok(waypoints('A', side).at(-1).W.y < 1.1)
    assert.ok(waypoints('B', side).at(-1).W.y > 1.5)
  }
  assert.throws(() => waypoints('C', 1))
})

test('muelle lanterns: one per cycle, grouped into stretches when there are many', () => {
  assert.deepEqual(lanternRangesFor(4), [[0, 1], [1, 2], [2, 3], [3, 4]])
  const many = lanternRangesFor(40)
  assert.equal(many.length, 16)
  assert.equal(many[0][0], 0)
  assert.equal(many.at(-1)[1], 40)
  assert.deepEqual(lanternLevels(lanternRangesFor(4), 2), [1, 1, 0, 0])
  assert.ok(lanternLevels(many, 40).every((level) => level === 1))
  assert.ok(lanternLevels(many, 1)[0] > 0 && lanternLevels(many, 1)[0] < 1)
})

test('every registered activity points to an exercise in the catalog and has its texts', () => {
  const catalog = new Set(exerciseCategories.flatMap(({ items }) => items.map(({ id }) => id)))
  const withActivity = Object.entries(exerciseAnimations).filter(([, animation]) => animation.activity)
  assert.deepEqual(withActivity.map(([id]) => id).sort(), [
    'hombro-elevacion-hacia-adelante',
    'hombro-elevacion-laterales',
    'hombro-extension',
    'hombro-rotacion-externa',
    'hombro-rotacion-interna',
  ])
  for (const [id, { activity, speedRates }] of withActivity) {
    assert.ok(catalog.has(id), id)
    assert.equal(typeof activity.load, 'function')
    for (const key of ['title', 'intervalPrompt', 'completeTitle', 'endedTitle', 'rewardToast']) assert.ok(activity[key], `${id}.${key}`)
    assert.match(activity.rewardText(1), /^1 /)
    assert.deepEqual(speedRates, { lenta: 0.75, media: 1, rápida: 1.25 })
  }
})

test('the bridge raises both arms out to the sides, with its own route and prompts', () => {
  assert.deepEqual(puente.BLOCK_ORDER, ['L'])
  assert.equal(puente.CLIPS.L.clipName, 'ElevacionLateral')
  assert.equal(puente.promptAt('L', 'out', 0.5), 'Abrí los brazos por los lados y subí hasta donde acordaste')
  assert.equal(puente.promptAt('L', 'back', 0.5), 'Bajá despacio por los lados')
  // Permanencia 0: la vuelta dura 5,2 s y no pide sostener.
  assert.ok(Math.abs(puente.cycleDuration(puente.timingFor('L', { hold: 0 })) - 5.2) < 1e-9)
  // La horizontal llega cerca de 1,2 s al subir; arriba las manos quedan a los lados de la cabeza.
  const timing = puente.timingFor('L')
  const horizontal = Array.from({ length: 231 }, (_, i) => i / 100).find((t) => puente.progressAt('L', t, { timing }).s >= 0.5)
  assert.ok(Math.abs(horizontal - 1.2) < 0.15, `horizontal a ${horizontal} s`)
  const top = applyClipPose(createSkeleton(), 'L', 1)
  for (const K of ['L', 'R']) assert.ok(top[K].flexDeg > 4 && top[K].flexDeg < 15, `codo ${K} ${top[K].flexDeg}`)
  assert.ok(puenteWaypoints('L', 1).at(-1).W.y > 1.5, 'arriba, a los lados de la cabeza')
  assert.throws(() => puenteWaypoints('F', 1))
})
