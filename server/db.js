import Database from 'better-sqlite3'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { renamedExerciseIds } from '../shared/exercises.js'

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// Ejercicios renombrados al reordenar el catálogo: los planes y el historial pasan al id nuevo.
// Mismo criterio que supabase/migrations/20261219200000_reorder_exercise_catalog.sql. Si un plan
// tiene Supinación y Pronación, queda Supinación (se migra primero) con su configuración.
export function migrateRenamedExercises(db) {
  db.transaction(() => {
    for (const [from, to] of Object.entries(renamedExerciseIds)) {
      db.prepare('DELETE FROM plan_exercises WHERE exercise_id = ? AND plan_id IN (SELECT plan_id FROM plan_exercises WHERE exercise_id = ?)').run(from, to)
      db.prepare('UPDATE plan_exercises SET exercise_id = ? WHERE exercise_id = ?').run(to, from)
      db.prepare('UPDATE session_records SET exercise_id = ? WHERE exercise_id = ?').run(to, from)
    }
  })()
}

export function openDatabase(filename = process.env.DATABASE_PATH || path.join(projectRoot, '.data', 'rehabita.sqlite')) {
  if (filename !== ':memory:') {
    mkdirSync(path.dirname(path.resolve(filename)), { recursive: true })
  }

  const db = new Database(filename)
  db.pragma('foreign_keys = ON')
  db.pragma('journal_mode = WAL')
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      dni TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('therapist', 'patient')),
      active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS patients (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      therapist_id TEXT NOT NULL REFERENCES users(id),
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      birth_date TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS plans (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      therapist_id TEXT NOT NULL REFERENCES users(id),
      title TEXT NOT NULL DEFAULT 'Planificación',
      version_number INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS plan_exercises (
      plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
      exercise_id TEXT NOT NULL,
      repetitions INTEGER,
      series INTEGER,
      speed TEXT,
      rest_seconds INTEGER,
      PRIMARY KEY (plan_id, exercise_id)
    );

    CREATE TABLE IF NOT EXISTS session_records (
      id TEXT PRIMARY KEY,
      patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      plan_id TEXT REFERENCES plans(id) ON DELETE SET NULL,
      started_at TEXT NOT NULL,
      ended_at TEXT,
      activity_date TEXT,
      exercise_id TEXT,
      configured_repetitions INTEGER,
      configured_series INTEGER,
      repetitions_completed INTEGER NOT NULL DEFAULT 0,
      series_completed INTEGER NOT NULL DEFAULT 0,
      activity_seconds INTEGER NOT NULL DEFAULT 0,
      completed INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1))
    );

    CREATE TABLE IF NOT EXISTS session_reviews (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL REFERENCES session_records(id) ON DELETE CASCADE,
      therapist_id TEXT NOT NULL REFERENCES users(id),
      status TEXT NOT NULL CHECK (status IN ('realizado', 'parcial', 'no_realizado')),
      repetitions INTEGER CHECK (repetitions IS NULL OR repetitions >= 0),
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id TEXT PRIMARY KEY,
      therapist_id TEXT NOT NULL REFERENCES users(id),
      patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
      appointment_date TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      color TEXT NOT NULL,
      observations TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      CHECK (start_time < end_time)
    );

    CREATE TABLE IF NOT EXISTS web_sessions (
      sid TEXT PRIMARY KEY,
      sess TEXT NOT NULL,
      expires INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_therapist_account_idx
      ON users(role) WHERE role = 'therapist';
    CREATE INDEX IF NOT EXISTS web_sessions_expires_idx ON web_sessions(expires);
    CREATE INDEX IF NOT EXISTS patients_therapist_idx ON patients(therapist_id);
    CREATE INDEX IF NOT EXISTS plans_patient_idx ON plans(patient_id);
    CREATE INDEX IF NOT EXISTS plan_exercises_id_idx ON plan_exercises(exercise_id);
    CREATE INDEX IF NOT EXISTS session_records_patient_idx ON session_records(patient_id);
    CREATE INDEX IF NOT EXISTS session_reviews_session_idx ON session_reviews(session_id, created_at);
    CREATE INDEX IF NOT EXISTS appointments_therapist_date_idx ON appointments(therapist_id, appointment_date, start_time);
    CREATE INDEX IF NOT EXISTS appointments_patient_idx ON appointments(patient_id);
  `)
  const planColumns = new Set(db.prepare('PRAGMA table_info(plans)').all().map(({ name }) => name))
  if (!planColumns.has('version_number')) {
    db.exec('ALTER TABLE plans ADD COLUMN version_number INTEGER NOT NULL DEFAULT 1')
  }
  db.exec('CREATE INDEX IF NOT EXISTS plans_patient_version_idx ON plans(patient_id, version_number)')
  const planExerciseColumns = new Set(db.prepare('PRAGMA table_info(plan_exercises)').all().map(({ name }) => name))
  for (const [name, type] of [
    ['repetitions', 'INTEGER'],
    ['series', 'INTEGER'],
    ['speed', 'TEXT'],
    ['rest_seconds', 'INTEGER'],
    ['cognitive_enabled', 'INTEGER NOT NULL DEFAULT 0'],
    ['cognitive_intensity', 'TEXT'],
    ['cognitive_categories', 'TEXT'],
    ['interval_seconds', 'REAL'],
  ]) {
    if (!planExerciseColumns.has(name)) {
      db.exec(`ALTER TABLE plan_exercises ADD COLUMN ${name} ${type}`)
    }
  }
  const sessionRecordColumns = new Set(db.prepare('PRAGMA table_info(session_records)').all().map(({ name }) => name))
  for (const [name, definition] of [
    ['activity_date', 'TEXT'],
    ['exercise_id', 'TEXT'],
    ['configured_repetitions', 'INTEGER'],
    ['configured_series', 'INTEGER'],
    ['repetitions_completed', 'INTEGER NOT NULL DEFAULT 0'],
    ['series_completed', 'INTEGER NOT NULL DEFAULT 0'],
    ['activity_seconds', 'INTEGER NOT NULL DEFAULT 0'],
    ['completed', 'INTEGER NOT NULL DEFAULT 0'],
    ['patient_answer', 'TEXT'],
    ['patient_reported_repetitions', 'INTEGER'],
    ['patient_answered_at', 'TEXT'],
  ]) {
    if (!sessionRecordColumns.has(name)) {
      db.exec(`ALTER TABLE session_records ADD COLUMN ${name} ${definition}`)
    }
  }
  db.exec('CREATE INDEX IF NOT EXISTS session_records_patient_exercise_date_idx ON session_records(patient_id, exercise_id, activity_date)')
  migrateRenamedExercises(db)
  db.prepare('DELETE FROM web_sessions WHERE expires <= ?').run(Date.now())
  let transactionTail = Promise.resolve()
  let transactionActive = false
  let transactionFinished = Promise.resolve()
  const outsideTransaction = async (operation) => {
    while (transactionActive) await transactionFinished
    return operation()
  }

  return {
    prepare: db.prepare.bind(db),
    close: db.close.bind(db),
    get: (sql, params = []) => outsideTransaction(() => db.prepare(sql).get(...params)),
    all: (sql, params = []) => outsideTransaction(() => db.prepare(sql).all(...params)),
    run: (sql, params = []) => outsideTransaction(() => db.prepare(sql).run(...params)),
    withTransaction: async (callback) => {
      const previousTransaction = transactionTail
      let releaseTransaction
      transactionTail = new Promise((resolve) => { releaseTransaction = resolve })
      await previousTransaction
      let finishTransaction
      let began = false
      try {
        db.exec('BEGIN IMMEDIATE')
        began = true
        transactionActive = true
        transactionFinished = new Promise((resolve) => { finishTransaction = resolve })
        const result = await callback({
          get: async (sql, params = []) => db.prepare(sql).get(...params),
          all: async (sql, params = []) => db.prepare(sql).all(...params),
          run: async (sql, params = []) => db.prepare(sql).run(...params),
          lockTherapist: async () => {},
        })
        db.exec('COMMIT')
        began = false
        return result
      } catch (error) {
        if (began) db.exec('ROLLBACK')
        throw error
      } finally {
        if (transactionActive) {
          transactionActive = false
          finishTransaction()
        }
        releaseTransaction()
      }
    },
  }
}
