// Integración de las actividades 3D: intervalo en el plan, respuesta opcional del paciente
// y revisión profesional. Base en memoria y datos ficticios.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { createApiApp } from './app.js'
import { openDatabase } from './db.js'
import { hashPassword } from './passwords.js'

const db = openDatabase(':memory:')
const app = createApiApp({ db, sessionSecret: 'test-session-secret-with-at-least-thirty-two-characters' })
const server = createServer(app)
let baseUrl

const therapistId = randomUUID()
const patientUserId = randomUUID()
const patientId = randomUUID()
const otherUserId = randomUUID()
const otherPatientId = randomUUID()
const password = 'correct-horse-battery-staple'
const exerciseId = 'hombro-elevacion-hacia-adelante'

before(async () => {
  const hash = await hashPassword(password)
  const insertUser = db.prepare('INSERT INTO users (id, dni, password_hash, role) VALUES (?, ?, ?, ?)')
  insertUser.run(therapistId, '00111111', hash, 'therapist')
  insertUser.run(patientUserId, '00222222', hash, 'patient')
  insertUser.run(otherUserId, '00333333', hash, 'patient')
  const insertPatient = db.prepare('INSERT INTO patients (id, user_id, therapist_id, first_name, last_name) VALUES (?, ?, ?, ?, ?)')
  insertPatient.run(patientId, patientUserId, therapistId, 'Paciente', 'Uno')
  insertPatient.run(otherPatientId, otherUserId, therapistId, 'Paciente', 'Dos')
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  db.close()
})

function createClient() {
  let cookie = ''
  let csrfToken = ''
  const call = async (urlPath, { method = 'GET', body } = {}) => {
    const headers = {}
    if (cookie) headers.Cookie = cookie
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (method !== 'GET') headers['X-CSRF-Token'] = csrfToken
    const response = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const setCookie = response.headers.get('set-cookie')
    if (setCookie) cookie = setCookie.split(';')[0]
    return { status: response.status, body: response.status === 204 ? null : await response.json() }
  }
  call.login = async (dni, role) => {
    csrfToken = (await call('/api/auth/csrf')).body.csrfToken
    const login = await call('/api/auth/login', { method: 'POST', body: { dni, password, role } })
    assert.equal(login.status, 200, JSON.stringify(login.body))
    csrfToken = login.body.csrfToken
  }
  return call
}

const therapist = createClient()
const patient = createClient()
const otherPatient = createClient()
const configuration = { repetitions: 3, series: 2, speed: 'lenta', restSeconds: 15, intervalSeconds: 2 }

async function finishedSession(client, completedRepetitions) {
  const created = await client('/api/patient/exercise-sessions', { method: 'POST', body: { exerciseId } })
  assert.equal(created.status, 201, JSON.stringify(created.body))
  const id = created.body.session.id
  const done = completedRepetitions === 6
  const saved = await client(`/api/patient/exercise-sessions/${id}`, {
    method: 'PATCH',
    body: {
      completedRepetitions,
      completedSeries: Math.floor(completedRepetitions / 3),
      activeSeconds: 30,
      completed: done,
      ended: true,
    },
  })
  assert.equal(saved.status, 200, JSON.stringify(saved.body))
  return id
}

test('the therapist assigns the interval and the patient receives it with the plan', async () => {
  await therapist.login('00111111', 'therapist')
  await patient.login('00222222', 'patient')
  await otherPatient.login('00333333', 'patient')

  for (const id of [patientId, otherPatientId]) {
    const plan = await therapist(`/api/therapist/patients/${id}/plans`, {
      method: 'POST',
      body: { baseVersion: null, exercises: [{ exerciseId, configuration }] },
    })
    assert.equal(plan.status, 201, JSON.stringify(plan.body))
    const saved = await therapist(`/api/therapist/patients/${id}/exercises/${exerciseId}/configuration`, {
      method: 'PUT',
      body: configuration,
    })
    assert.equal(saved.status, 200, JSON.stringify(saved.body))
    assert.equal(saved.body.configuration.intervalSeconds, 2)
  }

  const plan = await patient('/api/patient/exercises')
  assert.equal(plan.body.configurations.find((item) => item.exerciseId === exerciseId).intervalSeconds, 2)

  for (const intervalSeconds of [-1, 61, 0.3, '2']) {
    const rejected = await therapist(`/api/therapist/patients/${patientId}/exercises/${exerciseId}/configuration`, {
      method: 'PUT',
      body: { ...configuration, intervalSeconds },
    })
    assert.equal(rejected.status, 400, `intervalo ${intervalSeconds}`)
  }

  const denied = await patient(`/api/therapist/patients/${patientId}/exercises/${exerciseId}/configuration`, {
    method: 'PUT',
    body: { ...configuration, repetitions: 1 },
  })
  assert.equal(denied.status, 403)
})

test('the patient answers once, only after the session ended, and only for their own session', async () => {
  const created = await patient('/api/patient/exercise-sessions', { method: 'POST', body: { exerciseId } })
  const openId = created.body.session.id
  const early = await patient(`/api/patient/exercise-sessions/${openId}/report`, { method: 'PUT', body: { answer: 'todo' } })
  assert.equal(early.status, 409)
  await patient(`/api/patient/exercise-sessions/${openId}`, {
    method: 'PATCH',
    body: { completedRepetitions: 0, completedSeries: 0, activeSeconds: 0, completed: false, ended: true },
  })

  const id = await finishedSession(patient, 6)
  for (const body of [{ answer: 'quizas' }, { answer: 'todo', repetitions: 3 }, { answer: 'parte', repetitions: 7 }, { answer: 'parte', repetitions: -1 }]) {
    assert.equal((await patient(`/api/patient/exercise-sessions/${id}/report`, { method: 'PUT', body })).status, 400, JSON.stringify(body))
  }
  assert.equal((await otherPatient(`/api/patient/exercise-sessions/${id}/report`, { method: 'PUT', body: { answer: 'nada' } })).status, 404)
  assert.equal((await therapist(`/api/patient/exercise-sessions/${id}/report`, { method: 'PUT', body: { answer: 'nada' } })).status, 403)

  const answered = await patient(`/api/patient/exercise-sessions/${id}/report`, { method: 'PUT', body: { answer: 'parte', repetitions: 4 } })
  assert.equal(answered.status, 200, JSON.stringify(answered.body))
  const again = await patient(`/api/patient/exercise-sessions/${id}/report`, { method: 'PUT', body: { answer: 'todo' } })
  assert.equal(again.status, 409)

  // La guía mostró 6; el paciente informa 4: se guardan los dos, sin pisarse.
  const row = db.prepare('SELECT repetitions_completed, patient_answer, patient_reported_repetitions FROM session_records WHERE id = ?').get(id)
  assert.deepEqual({ ...row }, { repetitions_completed: 6, patient_answer: 'parte', patient_reported_repetitions: 4 })
})

test('only the therapist reviews; the review is pending until then and never changes the originals', async () => {
  const id = await finishedSession(patient, 6)
  await patient(`/api/patient/exercise-sessions/${id}/report`, { method: 'PUT', body: { answer: 'parte', repetitions: 4 } })
  const reviewUrl = `/api/therapist/patients/${patientId}/exercise-sessions/${id}/reviews`

  const before = await therapist(`/api/therapist/patients/${patientId}/progress`)
  const pending = before.body.sessions.find((session) => session.id === id)
  assert.deepEqual(pending.reviews, [])
  assert.equal(pending.completedRepetitions, 6)
  assert.equal(pending.patientAnswer, 'parte')
  assert.equal(pending.patientReportedRepetitions, 4)

  assert.equal((await patient(reviewUrl, { method: 'POST', body: { status: 'realizado' } })).status, 403)
  assert.equal((await therapist(reviewUrl, { method: 'POST', body: { status: 'otro' } })).status, 400)
  assert.equal((await therapist(reviewUrl, { method: 'POST', body: { status: 'parcial', repetitions: 7 } })).status, 400)
  assert.equal((await therapist(reviewUrl, { method: 'POST', body: { status: 'parcial', note: 'x'.repeat(501) } })).status, 400)
  assert.equal((await therapist(`/api/therapist/patients/${otherPatientId}/exercise-sessions/${id}/reviews`, { method: 'POST', body: { status: 'realizado' } })).status, 404)

  const first = await therapist(reviewUrl, { method: 'POST', body: { status: 'parcial', repetitions: 4, note: 'Revisión de prueba' } })
  assert.equal(first.status, 201, JSON.stringify(first.body))
  const second = await therapist(reviewUrl, { method: 'POST', body: { status: 'realizado' } })
  assert.equal(second.status, 201)

  const afterReview = await therapist(`/api/therapist/patients/${patientId}/progress`)
  const reviewed = afterReview.body.sessions.find((session) => session.id === id)
  assert.equal(reviewed.reviews.length, 2)
  assert.equal(reviewed.reviews[0].status, 'realizado')
  assert.equal(reviewed.reviews[1].status, 'parcial')
  assert.equal(reviewed.completedRepetitions, 6)
  assert.equal(reviewed.patientReportedRepetitions, 4)
})

test('a finished session keeps its count: later or repeated updates never lower or duplicate it', async () => {
  const created = await patient('/api/patient/exercise-sessions', { method: 'POST', body: { exerciseId } })
  const id = created.body.session.id
  const update = (completedRepetitions, ended = false) => patient(`/api/patient/exercise-sessions/${id}`, {
    method: 'PATCH',
    body: { completedRepetitions, completedSeries: Math.floor(completedRepetitions / 3), activeSeconds: 10, completed: false, ended },
  })
  await update(2)
  await update(2)
  await update(1)
  assert.equal(db.prepare('SELECT repetitions_completed FROM session_records WHERE id = ?').get(id).repetitions_completed, 2)
  await update(2, true)
  await update(5, false)
  assert.equal(db.prepare('SELECT repetitions_completed FROM session_records WHERE id = ?').get(id).repetitions_completed, 2)
})
