import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getCalendarDays, isDateBeforeMinimum, parseDateKey, toDateKey } from './datePickerUtils.js'

test('date keys round-trip without shifting the calendar day', () => {
  const date = parseDateKey('2026-12-03')

  assert.ok(date)
  assert.equal(toDateKey(date), '2026-12-03')
  assert.equal(parseDateKey('2026-02-30'), null)
  assert.equal(parseDateKey('03/12/2026'), null)
})

test('calendar grids start on Monday and include six complete weeks', () => {
  const days = getCalendarDays(new Date(2026, 11, 15, 12))

  assert.equal(days.length, 42)
  assert.equal(days[0].getDay(), 1)
  assert.equal(toDateKey(days[0]), '2026-11-30')
  assert.ok(days.some((day) => toDateKey(day) === '2026-12-31'))
})

test('calendar grids include leap days and honor the appointment minimum date', () => {
  const februaryDays = getCalendarDays(new Date(2024, 1, 10, 12))
  const leapDay = februaryDays.find((day) => toDateKey(day) === '2024-02-29')
  const date = parseDateKey('2026-12-03')

  assert.ok(leapDay)
  assert.equal(isDateBeforeMinimum(date, '2026-12-04'), true)
  assert.equal(isDateBeforeMinimum(date, '2026-12-03'), false)
  assert.equal(isDateBeforeMinimum(date, undefined), false)
})
