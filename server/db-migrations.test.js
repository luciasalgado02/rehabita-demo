import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import Database from 'better-sqlite3'
import { openDatabase } from './db.js'

test('adds a default plan version to an existing SQLite database without replacing plans', () => {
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
  `)
  legacyDb.prepare('INSERT INTO plans (id, patient_id, therapist_id) VALUES (?, ?, ?)').run(
    'legacy-plan', 'legacy-patient', 'legacy-therapist'
  )
  legacyDb.close()

  const db = openDatabase(filename)
  try {
    const plan = db.prepare('SELECT id, version_number FROM plans WHERE id = ?').get('legacy-plan')
    assert.deepEqual(plan, { id: 'legacy-plan', version_number: 1 })
  } finally {
    db.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
