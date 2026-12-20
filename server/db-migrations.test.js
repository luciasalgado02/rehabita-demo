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

test('moves plans and history of the renamed exercises to their new ids', () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'rehabita-renamed-exercises-'))
  const filename = path.join(directory, 'legacy.sqlite')
  const legacyDb = new Database(filename)
  legacyDb.exec(`
    CREATE TABLE plan_exercises (
      plan_id TEXT NOT NULL,
      exercise_id TEXT NOT NULL,
      repetitions INTEGER,
      series INTEGER,
      speed TEXT,
      rest_seconds INTEGER,
      PRIMARY KEY (plan_id, exercise_id)
    );
    CREATE TABLE session_records (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL,
      plan_id TEXT,
      started_at TEXT NOT NULL,
      exercise_id TEXT
    )
  `)
  const insertExercise = legacyDb.prepare('INSERT INTO plan_exercises (plan_id, exercise_id, repetitions) VALUES (?, ?, ?)')
  // Plan con Supinación y Pronación: queda una sola Pronosupinación, con la configuración de Supinación.
  insertExercise.run('both', 'antebrazo-supinacion', 8)
  insertExercise.run('both', 'antebrazo-pronacion', 5)
  insertExercise.run('both', 'muneca-flexoextension', 6)
  insertExercise.run('only-pronation', 'antebrazo-pronacion', 4)
  insertExercise.run('only-pronation', 'muneca-desviaciones', 3)
  const insertSession = legacyDb.prepare('INSERT INTO session_records (id, patient_id, started_at, exercise_id) VALUES (?, ?, ?, ?)')
  insertSession.run('s1', 'p', '2026-12-01', 'antebrazo-supinacion')
  insertSession.run('s2', 'p', '2026-12-02', 'antebrazo-pronacion')
  insertSession.run('s3', 'p', '2026-12-03', 'muneca-flexoextension')
  legacyDb.close()

  const read = (db) => ({
    plans: db.prepare('SELECT plan_id, exercise_id, repetitions FROM plan_exercises ORDER BY plan_id, exercise_id').all(),
    sessions: db.prepare('SELECT id, exercise_id FROM session_records ORDER BY id').all(),
  })
  const expected = {
    plans: [
      { plan_id: 'both', exercise_id: 'antebrazo-pronosupinacion', repetitions: 8 },
      { plan_id: 'both', exercise_id: 'codo-flexoextension', repetitions: 6 },
      { plan_id: 'only-pronation', exercise_id: 'antebrazo-pronosupinacion', repetitions: 4 },
      { plan_id: 'only-pronation', exercise_id: 'muneca-desviaciones', repetitions: 3 },
    ],
    sessions: [
      { id: 's1', exercise_id: 'antebrazo-pronosupinacion' },
      { id: 's2', exercise_id: 'antebrazo-pronosupinacion' },
      { id: 's3', exercise_id: 'codo-flexoextension' },
    ],
  }
  try {
    let db = openDatabase(filename)
    assert.deepEqual(read(db), expected)
    db.close()
    // Abrir otra vez no cambia nada.
    db = openDatabase(filename)
    assert.deepEqual(read(db), expected)
    db.close()
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
