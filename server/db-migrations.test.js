import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import Database from 'better-sqlite3'
import { openDatabase } from './db.js'

test('adds plan versions and disabled cognitive settings to an existing SQLite database', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'rehabita-plan-version-'))
  const filename = path.join(directory, 'legacy.sqlite')
  const legacyDb = new Database(filename)
  legacyDb.exec(`
    CREATE TABLE plans (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      therapist_id TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT 'Planificación',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    )
    ;
    CREATE TABLE plan_exercises (
      plan_id TEXT NOT NULL,
      exercise_id TEXT NOT NULL,
      repetitions INTEGER,
      series INTEGER,
      speed TEXT,
      rest_seconds INTEGER,
      PRIMARY KEY (plan_id, exercise_id)
    )
  `)
  legacyDb.prepare('INSERT INTO plans (id, patient_id, therapist_id) VALUES (?, ?, ?)').run(
    'legacy-plan', 'legacy-patient', 'legacy-therapist'
  )
  legacyDb.prepare(`
    INSERT INTO plan_exercises
      (plan_id, exercise_id, repetitions, series, speed, rest_seconds)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run('legacy-plan', 'legacy-exercise', 8, 2, 'media', 30)
  legacyDb.close()

  const db = openDatabase(filename)
  try {
    const plan = db.prepare('SELECT id, version_number FROM plans WHERE id = ?').get('legacy-plan')
    assert.deepEqual(plan, { id: 'legacy-plan', version_number: 1 })
    const exercise = db.prepare(`
      SELECT cognitive_enabled, cognitive_intensity, cognitive_categories
      FROM plan_exercises WHERE plan_id = ?
    `).get('legacy-plan')
    assert.deepEqual(exercise, {
      cognitive_enabled: 0,
      cognitive_intensity: null,
      cognitive_categories: null,
    })
  } finally {
    db.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
