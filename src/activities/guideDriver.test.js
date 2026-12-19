// El motor de la guía 3D junto con el conteo de ExercisePlayer (exercisePlayback.js):
// se simula una sesión completa sin navegador, con una actividad de prueba.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createGuideDriver, RELAX_SECONDS } from './guideDriver.js'
import {
  advanceExercisePlayback,
  advanceExerciseWait,
  createExercisePlaybackState,
  plannedDurationSeconds,
} from '../exercisePlayback.js'

const CYCLE = 4.5

function fakeActivity() {
  const updates = []
  return {
    updates,
    cycleSeconds: CYCLE,
    stage: { update: (dt, args) => updates.push(args), dispose() {} },
    frameAt: (t) => {
      const level = Math.sin((Math.PI * t) / CYCLE)
      return { args: { level }, prompt: t < CYCLE / 2 ? 'Subí' : 'Bajá', level }
    },
    restFrame: () => ({ level: 0 }),
    relaxFrame: (from, elapsed) => ({ level: from * Math.max(0, 1 - elapsed / RELAX_SECONDS) }),
  }
}

// Reproduce lo que hace ExercisePlayer: una vuelta por repetición, recompensa al terminar,
// intervalos y descansos en segundos reales, sin descanso final.
function simulateSession(configuration, speedRate, { tick = 1 / 60 } = {}) {
  let state = createExercisePlaybackState()
  let rewards = 0
  let rests = 0
  let intervals = 0
  let seconds = 0
  let cycleEnded = false
  const driver = createGuideDriver(fakeActivity(), { autoStart: false, onCycleEnd: () => { cycleEnded = true } })
  driver.setSpeed(speedRate)
  driver.playCycle()
  while (state.phase !== 'complete') {
    if (state.phase === 'playing') {
      driver.advance(tick, tick)
      seconds += tick
      if (cycleEnded) {
        cycleEnded = false
        rewards += 1
        state = advanceExercisePlayback(state, configuration)
        if (state.phase === 'rest') rests += 1
        if (state.phase === 'interval') intervals += 1
        if (state.phase === 'playing') driver.playCycle()
      }
    } else {
      state = advanceExerciseWait(state, tick)
      seconds += tick
      if (state.phase === 'playing') driver.playCycle()
    }
    assert.ok(seconds < 3600, 'la sesión no termina')
  }
  return { state, rewards, rests, intervals, seconds }
}

test('2 series × 3 repetitions: exactly 6 cycles, 6 rewards, 1 rest and no final rest', () => {
  const configuration = { repetitions: 3, series: 2, restSeconds: 15, intervalSeconds: 2 }
  const result = simulateSession(configuration, 0.75)
  assert.equal(result.state.completedRepetitions, 6)
  assert.equal(result.rewards, 6)
  assert.equal(result.rests, 1)
  assert.equal(result.intervals, 4)
  // 6 × 4,5 s / 0,75 + 4 × 2 s + 1 × 15 s = 59 s (igual que la medición en el navegador).
  assert.equal(plannedDurationSeconds(configuration, CYCLE, 0.75), 59)
  assert.ok(Math.abs(result.seconds - 59) < 0.2, `duró ${result.seconds}`)
})

test('1 × 1 ends at the first full return', () => {
  const result = simulateSession({ repetitions: 1, series: 1, restSeconds: 30, intervalSeconds: 5 }, 1)
  assert.equal(result.rewards, 1)
  assert.equal(result.rests, 0)
  assert.equal(result.intervals, 0)
  assert.ok(Math.abs(result.seconds - CYCLE) < 0.05)
})

test('speed changes the duration but never the count', () => {
  const configuration = { repetitions: 2, series: 2, restSeconds: 3, intervalSeconds: 0 }
  const slow = simulateSession(configuration, 0.75)
  const fast = simulateSession(configuration, 1.25)
  assert.equal(slow.rewards, 4)
  assert.equal(fast.rewards, 4)
  assert.ok(slow.seconds > fast.seconds)
  assert.ok(Math.abs(fast.seconds - plannedDurationSeconds(configuration, CYCLE, 1.25)) < 0.2)
})

test('a cycle notifies its end exactly once, even if the clock keeps running', () => {
  let ends = 0
  const driver = createGuideDriver(fakeActivity(), { autoStart: false, onCycleEnd: () => { ends += 1 } })
  driver.playCycle()
  driver.advance(CYCLE + 3)
  assert.equal(ends, 1)
  assert.equal(driver.mode, 'idle')
})

test('pausing mid-cycle gives no progress; resuming restarts the cycle from rest', () => {
  let ends = 0
  const prompts = []
  const playing = []
  const driver = createGuideDriver(fakeActivity(), {
    autoStart: false,
    onCycleEnd: () => { ends += 1 },
    onPrompt: (text) => prompts.push(text),
    onPlayingChange: (value) => playing.push(value),
  })
  driver.playCycle()
  driver.advance(CYCLE * 0.8)
  driver.pause()
  driver.advance(30)
  assert.equal(ends, 0)
  assert.equal(driver.mode, 'paused')
  driver.resume()
  assert.equal(driver.cycleTime, 0, 'la vuelta vuelve a empezar desde el reposo')
  driver.advance(CYCLE + 0.05)
  assert.equal(ends, 1)
  assert.deepEqual(playing, [true, false, true, false])
  assert.equal(prompts.at(-1), '')
})

test('resuming while the arms are still relaxing waits for the rest pose before restarting', () => {
  const driver = createGuideDriver(fakeActivity(), { autoStart: false })
  driver.playCycle()
  driver.advance(CYCLE / 2)
  driver.pause()
  driver.advance(RELAX_SECONDS / 2)
  driver.resume()
  assert.equal(driver.mode, 'idle')
  driver.advance(RELAX_SECONDS / 2 + 0.02)
  assert.equal(driver.mode, 'cycle')
  assert.ok(driver.cycleTime < 0.05)
})

test('the preview loops without ever reporting a cycle', () => {
  let ends = 0
  const driver = createGuideDriver(fakeActivity(), { autoStart: false, onCycleEnd: () => { ends += 1 } })
  driver.setLoop(true)
  driver.playCycle()
  driver.advance(CYCLE * 5)
  assert.equal(ends, 0)
  assert.equal(driver.mode, 'cycle')
})

test('a hidden tab or slow frames cannot jump the guide forward', () => {
  let ends = 0
  let nextFrame = null
  globalThis.requestAnimationFrame = (callback) => { nextFrame = callback; return 1 }
  globalThis.cancelAnimationFrame = () => { nextFrame = null }
  try {
    const driver = createGuideDriver(fakeActivity(), { onCycleEnd: () => { ends += 1 } })
    driver.playCycle()
    nextFrame(0)
    // Un solo cuadro 10 s después (pestaña en segundo plano) avanza como máximo 0,1 s.
    nextFrame(10_000)
    assert.ok(Math.abs(driver.cycleTime - 0.1) < 1e-9)
    assert.equal(ends, 0)
    driver.dispose()
    assert.equal(nextFrame, null)
  } finally {
    delete globalThis.requestAnimationFrame
    delete globalThis.cancelAnimationFrame
  }
})
