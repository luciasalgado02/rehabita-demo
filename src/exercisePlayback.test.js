import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  advanceExercisePlayback,
  advanceExerciseRest,
  advanceExerciseWait,
  createExercisePlaybackState,
  getIntervalSeconds,
  plannedDurationSeconds,
  shouldSetPlaybackPaused,
} from './exercisePlayback.js'

test('marks a paused video for resumption only while an exercise is playing', () => {
  const playing = createExercisePlaybackState()

  assert.equal(shouldSetPlaybackPaused(playing, false), true)
  assert.equal(shouldSetPlaybackPaused({ ...playing, phase: 'rest' }, false), false)
  assert.equal(shouldSetPlaybackPaused(playing, true), false)
})

test('counts exactly five complete repetitions in each of three series', () => {
  const configuration = { repetitions: 5, series: 3, restSeconds: 30 }
  let state = createExercisePlaybackState()
  let completedCount = 0
  let restCount = 0

  while (state.phase !== 'complete') {
    if (state.phase === 'rest') {
      assert.equal(state.remainingSeconds, 30)
      restCount += 1
      for (let second = 0; second < 30; second += 1) state = advanceExerciseRest(state)
      continue
    }
    const previousCount = state.completedRepetitions
    state = advanceExercisePlayback(state, configuration)
    if (state.completedRepetitions > previousCount) completedCount += 1
  }

  assert.equal(completedCount, 15)
  assert.equal(state.completedRepetitions, 15)
  assert.equal(restCount, 2)
  assert.equal(state.series, 3)
  assert.equal(state.repetition, 5)
})

test('does not count video events during rest or after completion', () => {
  const configuration = { repetitions: 1, series: 2, restSeconds: 1 }
  const firstRep = advanceExercisePlayback(createExercisePlaybackState(), configuration)
  assert.equal(firstRep.phase, 'rest')
  assert.equal(advanceExercisePlayback(firstRep, configuration), firstRep)
  const secondSeries = advanceExerciseRest(firstRep)
  const completed = advanceExercisePlayback(secondSeries, configuration)
  assert.equal(completed.phase, 'complete')
  assert.equal(advanceExercisePlayback(completed, configuration), completed)
})

test('starts the next series immediately when no rest is configured', () => {
  const configuration = { repetitions: 2, series: 2, restSeconds: 0 }
  const first = advanceExercisePlayback(createExercisePlaybackState(), configuration)
  const nextRep = advanceExercisePlayback(first, configuration)
  assert.deepEqual(nextRep, {
    series: 2,
    repetition: 1,
    completedRepetitions: 2,
    phase: 'playing',
    remainingSeconds: 0,
  })
})

test('waits the configured interval between repetitions, but not before a rest or at the end', () => {
  const configuration = { repetitions: 2, series: 2, restSeconds: 10, intervalSeconds: 1.5 }
  const first = advanceExercisePlayback(createExercisePlaybackState(), configuration)
  assert.equal(first.phase, 'interval')
  assert.equal(first.remainingSeconds, 1.5)
  assert.equal(first.completedRepetitions, 1)
  // Un aviso de fin de vuelta durante el intervalo no cuenta.
  assert.equal(advanceExercisePlayback(first, configuration), first)
  const stillWaiting = advanceExerciseWait(first, 1)
  assert.equal(stillWaiting.phase, 'interval')
  const second = advanceExerciseWait(stillWaiting, 0.5)
  assert.equal(second.phase, 'playing')
  assert.equal(second.repetition, 2)
  const rest = advanceExercisePlayback(second, configuration)
  assert.equal(rest.phase, 'rest')
  const nextSeries = advanceExerciseWait(rest, 10)
  assert.deepEqual([nextSeries.phase, nextSeries.series, nextSeries.repetition], ['playing', 2, 1])
  const third = advanceExerciseWait(advanceExercisePlayback(nextSeries, configuration), 1.5)
  const done = advanceExercisePlayback(third, configuration)
  assert.equal(done.phase, 'complete')
  assert.equal(done.completedRepetitions, 4)
})

test('plans saved before the interval existed play without waiting', () => {
  assert.equal(getIntervalSeconds({}), 0)
  assert.equal(getIntervalSeconds({ intervalSeconds: null }), 0)
  const next = advanceExercisePlayback(createExercisePlaybackState(), { repetitions: 3, series: 1, restSeconds: 0 })
  assert.equal(next.phase, 'playing')
})

test('planned duration: series × reps × cycle / speed + intervals + rests, with no final rest', () => {
  assert.equal(plannedDurationSeconds({ repetitions: 3, series: 2, restSeconds: 15, intervalSeconds: 2 }, 4.5, 0.75), 59)
  assert.equal(plannedDurationSeconds({ repetitions: 1, series: 1, restSeconds: 30, intervalSeconds: 5 }, 4.5, 1), 4.5)
  assert.equal(plannedDurationSeconds({ repetitions: 2, series: 1, restSeconds: 5 }, 5, 1.25), 8)
})
