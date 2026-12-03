import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getArgentinaDateTime,
  getNextArgentinaMinute,
  isAppointmentStartInPast,
} from './appointment-time.js'

test('formats instants in the Argentina time zone', () => {
  assert.deepEqual(getArgentinaDateTime(new Date('2026-12-03T00:14:00.000Z')), {
    date: '2026-12-02',
    time: '21:14',
  })
})

test('next minute rolls over midnight in Argentina', () => {
  assert.deepEqual(getNextArgentinaMinute(new Date('2026-12-03T02:59:30.000Z')), {
    date: '2026-12-03',
    time: '00:00',
  })
})

test('rejects equal and earlier appointment start times', () => {
  const now = { date: '2026-12-02', time: '21:14' }
  assert.equal(isAppointmentStartInPast('2026-12-01', '23:59', now), true)
  assert.equal(isAppointmentStartInPast('2026-12-02', '21:13', now), true)
  assert.equal(isAppointmentStartInPast('2026-12-02', '21:14', now), true)
  assert.equal(isAppointmentStartInPast('2026-12-02', '21:15', now), false)
  assert.equal(isAppointmentStartInPast('2026-12-03', '00:00', now), false)
})
