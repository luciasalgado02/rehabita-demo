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
const patientId = randomUUID()
const patientProfileId = randomUUID()
const therapistDni = '00123456'
const patientDni = '00765432'
const password = 'correct-horse-battery-staple'

before(async () => {
  const therapistHash = await hashPassword(password)
  const patientHash = await hashPassword(password)
  db.prepare('INSERT INTO users (id, dni, password_hash, role) VALUES (?, ?, ?, ?)').run(therapistId, therapistDni, therapistHash, 'therapist')
  db.prepare('INSERT INTO users (id, dni, password_hash, role) VALUES (?, ?, ?, ?)').run(patientId, patientDni, patientHash, 'patient')
  db.prepare('INSERT INTO patients (id, user_id, therapist_id, first_name, last_name) VALUES (?, ?, ?, ?, ?)').run(patientProfileId, patientId, therapistId, 'Ana', 'Paciente')
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  baseUrl = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  db.close()
})

function createClient(clientBaseUrl = baseUrl) {
  let cookie = ''
  return async (urlPath, { method = 'GET', body, csrfToken, origin } = {}) => {
    const headers = {}
    if (cookie) headers.Cookie = cookie
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (csrfToken) headers['X-CSRF-Token'] = csrfToken
    if (origin) headers.Origin = origin
    const response = await fetch(`${clientBaseUrl}${urlPath}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    const setCookie = response.headers.get('set-cookie')
    if (setCookie) cookie = setCookie.split(';')[0]
    return {
      status: response.status,
      body: response.status === 204 ? null : await response.json(),
    }
  }
}

function getArgentinaDateTime() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date())
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    time: `${values.hour}:${values.minute}`,
  }
}

function shiftArgentinaDateTime({ date, time }, offsetMinutes) {
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  const shifted = new Date(Date.UTC(year, month - 1, day, hour, minute + offsetMinutes))
  return {
    date: shifted.toISOString().slice(0, 10),
    time: shifted.toISOString().slice(11, 16),
  }
}

test('authenticates role-specific accounts and protects therapist and patient operations', async () => {
  const client = createClient()

  assert.equal((await client('/api/therapist/patients')).status, 401)
  const csrf = await client('/api/auth/csrf')
  assert.equal(csrf.status, 200)

  const missingCsrf = await client('/api/auth/login', {
    method: 'POST',
    body: { dni: patientDni, password, role: 'patient' },
  })
  assert.equal(missingCsrf.status, 403)

  const invalidCredentials = await client('/api/auth/login', {
    method: 'POST',
    csrfToken: csrf.body.csrfToken,
    body: { dni: therapistDni, password, role: 'patient' },
  })
  assert.equal(invalidCredentials.status, 401)
  assert.match(invalidCredentials.body.error, /No se pudo iniciar sesión/)

  const login = await client('/api/auth/login', {
    method: 'POST',
    csrfToken: csrf.body.csrfToken,
    body: { dni: patientDni, password, role: 'patient' },
  })
  assert.equal(login.status, 200)
  assert.equal(login.body.user.role, 'patient')
  assert.equal(login.body.user.displayName, 'Ana Paciente')
  assert.notEqual(db.prepare('SELECT password_hash FROM users WHERE id = ?').get(patientId).password_hash, password)
  assert.equal((await client('/api/therapist/patients')).status, 403)

  const ownProfile = await client('/api/patient/me')
  assert.equal(ownProfile.status, 200)
  assert.equal(ownProfile.body.patient.id, patientProfileId)

  const logout = await client('/api/auth/logout', { method: 'POST', csrfToken: login.body.csrfToken })
  assert.equal(logout.status, 204)
  assert.equal((await client('/api/patient/me')).status, 401)
})

test('therapist creates patients with 5-to-12-character passwords and duplicate DNI is rejected', async () => {
  const therapistClient = createClient()
  const csrf = await therapistClient('/api/auth/csrf')
  const login = await therapistClient('/api/auth/login', {
    method: 'POST',
    csrfToken: csrf.body.csrfToken,
    body: { dni: therapistDni, password, role: 'therapist' },
  })
  assert.equal(login.status, 200)
  assert.equal(login.body.user.role, 'therapist')

  const createPatientWithPassword = (dni, patientPassword) => therapistClient('/api/therapist/patients', {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: { firstName: 'Prueba', lastName: 'Contraseña', dni, password: patientPassword },
  })
  assert.equal((await createPatientWithPassword('00833333', 'Ab3!')).status, 400)
  assert.equal((await createPatientWithPassword('00844444', 'Abc123!@#$%XY')).status, 400)
  assert.equal((await createPatientWithPassword('00811111', 'Ab3!x')).status, 201)
  assert.equal((await createPatientWithPassword('00822222', 'Abc123!@#$%X')).status, 201)

  const created = await therapistClient('/api/therapist/patients', {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: {
      firstName: 'Eva',
      lastName: 'Nueva',
      dni: '00012345',
      password: 'Paciente5!',
      birthDate: '2000-01-01',
    },
  })
  assert.equal(created.status, 201)
  const linked = db.prepare(`
    SELECT users.role, patients.therapist_id, patients.user_id
    FROM patients JOIN users ON users.id = patients.user_id
    WHERE patients.id = ?
  `).get(created.body.patient.id)
  assert.equal(linked.role, 'patient')
  assert.equal(linked.therapist_id, therapistId)
  assert.equal(linked.user_id !== '', true)
  assert.equal(db.prepare('SELECT birth_date FROM patients WHERE id = ?').get(created.body.patient.id).birth_date, '2000-01-01')
  const createdPatientStatus = await therapistClient('/api/therapist/patients')
  assert.equal(createdPatientStatus.body.patients.find(({ id }) => id === created.body.patient.id).hasPlan, false)
  const patientDetails = await therapistClient(`/api/therapist/patients/${created.body.patient.id}`)
  assert.equal(patientDetails.status, 200)
  assert.equal(patientDetails.body.patient.birthDate, '2000-01-01')
  assert.equal(typeof patientDetails.body.patient.age, 'number')

  const noPlanHistory = await therapistClient(`/api/therapist/patients/${created.body.patient.id}/plans`)
  assert.equal(noPlanHistory.status, 200)
  assert.equal(noPlanHistory.body.currentVersion, null)
  assert.deepEqual(noPlanHistory.body.versions, [])
  const firstVersion = await therapistClient(`/api/therapist/patients/${created.body.patient.id}/plans`, {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: { baseVersion: null, exercises: [] },
  })
  assert.equal(firstVersion.status, 201)
  assert.equal(firstVersion.body.plan.version, 1)

  const emptyPlan = await therapistClient(`/api/therapist/patients/${created.body.patient.id}/exercises`, {
    method: 'PUT',
    csrfToken: login.body.csrfToken,
    body: { exerciseIds: [] },
  })
  assert.equal(emptyPlan.status, 200)
  assert.equal(
    (await therapistClient('/api/therapist/patients')).body.patients.find(({ id }) => id === created.body.patient.id).hasPlan,
    false
  )

  const exerciseIds = ['hombro-elevacion-hacia-adelante', 'mano-puños']
  const savedPlan = await therapistClient(`/api/therapist/patients/${patientProfileId}/exercises`, {
    method: 'PUT',
    csrfToken: login.body.csrfToken,
    body: { exerciseIds },
  })
  assert.equal(savedPlan.status, 200)
  assert.deepEqual(savedPlan.body.exerciseIds, exerciseIds)
  assert.equal(
    (await therapistClient('/api/therapist/patients')).body.patients.find(({ id }) => id === patientProfileId).hasPlan,
    true
  )
  const removedPlan = await therapistClient(`/api/therapist/patients/${patientProfileId}/exercises`, {
    method: 'PUT',
    csrfToken: login.body.csrfToken,
    body: { exerciseIds: [] },
  })
  assert.equal(removedPlan.status, 200)
  assert.equal(
    (await therapistClient('/api/therapist/patients')).body.patients.find(({ id }) => id === patientProfileId).hasPlan,
    false
  )
  const restoredPlan = await therapistClient(`/api/therapist/patients/${patientProfileId}/exercises`, {
    method: 'PUT',
    csrfToken: login.body.csrfToken,
    body: { exerciseIds },
  })
  assert.deepEqual(restoredPlan.body.exerciseIds, exerciseIds)
  assert.deepEqual(
    db.prepare(`
      SELECT plan_exercises.exercise_id AS id
      FROM plan_exercises JOIN plans ON plans.id = plan_exercises.plan_id
      WHERE plans.patient_id = ? AND plans.version_number = (
        SELECT MAX(version_number) FROM plans WHERE patient_id = ?
      )
      ORDER BY id
    `).all(patientProfileId, patientProfileId).map(({ id }) => id),
    [...exerciseIds].sort()
  )

  const invalidPlan = await therapistClient(`/api/therapist/patients/${patientProfileId}/exercises`, {
    method: 'PUT',
    csrfToken: login.body.csrfToken,
    body: { exerciseIds: ['not-a-real-exercise'] },
  })
  assert.equal(invalidPlan.status, 400)
  const reloadedPlan = await therapistClient(`/api/therapist/patients/${patientProfileId}/exercises`)
  assert.deepEqual(reloadedPlan.body.exerciseIds, [...exerciseIds].sort())
  const secondPatientPlan = await therapistClient(`/api/therapist/patients/${created.body.patient.id}/exercises`)
  assert.deepEqual(secondPatientPlan.body.exerciseIds, [])
  const savedSecondPatientPlan = await therapistClient(`/api/therapist/patients/${created.body.patient.id}/exercises`, {
    method: 'PUT',
    csrfToken: login.body.csrfToken,
    body: { exerciseIds: ['antebrazo-pronosupinacion'] },
  })
  assert.deepEqual(savedSecondPatientPlan.body.exerciseIds, ['antebrazo-pronosupinacion'])
  assert.deepEqual(
    (await therapistClient(`/api/therapist/patients/${patientProfileId}/exercises`)).body.configurations,
    []
  )
  const secondPatientExpandedPlan = await therapistClient(`/api/therapist/patients/${created.body.patient.id}/exercises`, {
    method: 'PUT',
    csrfToken: login.body.csrfToken,
    body: { exerciseIds: ['antebrazo-pronosupinacion', 'hombro-elevacion-hacia-adelante'] },
  })
  assert.deepEqual(secondPatientExpandedPlan.body.exerciseIds, ['antebrazo-pronosupinacion', 'hombro-elevacion-hacia-adelante'])
  // Disociación digital salió del catálogo: si una planificación guardada la tiene, no se muestra
  // (la fila queda en la base) y ya no se puede asignar.
  const latestSecondPlanId = db.prepare('SELECT id FROM plans WHERE patient_id = ? ORDER BY version_number DESC LIMIT 1').get(created.body.patient.id).id
  const planExerciseColumns = db.prepare('PRAGMA table_info(plan_exercises)').all().map(({ name }) => name).filter((name) => name !== 'id' && name !== 'exercise_id')
  db.prepare(`INSERT INTO plan_exercises (exercise_id, ${planExerciseColumns.join(', ')})
    SELECT 'mano-disociacion-digital', ${planExerciseColumns.join(', ')} FROM plan_exercises WHERE plan_id = ? LIMIT 1`).run(latestSecondPlanId)
  const planWithRemovedExercise = await therapistClient(`/api/therapist/patients/${created.body.patient.id}/exercises`)
  assert.deepEqual(planWithRemovedExercise.body.exerciseIds, ['antebrazo-pronosupinacion', 'hombro-elevacion-hacia-adelante'])
  assert.ok(planWithRemovedExercise.body.configurations.every(({ exerciseId }) => exerciseId !== 'mano-disociacion-digital'))
  assert.equal((await therapistClient(`/api/therapist/patients/${created.body.patient.id}/exercises`, {
    method: 'PUT',
    csrfToken: login.body.csrfToken,
    body: { exerciseIds: ['mano-disociacion-digital'] },
  })).status, 400)
  db.prepare("DELETE FROM plan_exercises WHERE exercise_id = 'mano-disociacion-digital'").run()
  let firstPatientConfiguration = {
    repetitions: 10,
    series: 2,
    speed: 'lenta',
    restSeconds: 30,
    intervalSeconds: 1.5,
    cognitiveStimulation: {
      enabled: true,
      questionCount: 4,
      questionSeconds: 45,
    },
  }
  const saveFirstPatientConfiguration = await therapistClient(
    `/api/therapist/patients/${patientProfileId}/exercises/hombro-elevacion-hacia-adelante/configuration`,
    {
      method: 'PUT',
      csrfToken: login.body.csrfToken,
      body: firstPatientConfiguration,
    }
  )
  assert.equal(saveFirstPatientConfiguration.status, 200)
  assert.deepEqual(saveFirstPatientConfiguration.body.configuration, {
    exerciseId: 'hombro-elevacion-hacia-adelante',
    ...firstPatientConfiguration,
  })
  firstPatientConfiguration = { ...firstPatientConfiguration, repetitions: 12, speed: 'rápida' }
  const updateFirstPatientConfiguration = await therapistClient(
    `/api/therapist/patients/${patientProfileId}/exercises/hombro-elevacion-hacia-adelante/configuration`,
    {
      method: 'PUT',
      csrfToken: login.body.csrfToken,
      body: firstPatientConfiguration,
    }
  )
  assert.deepEqual(updateFirstPatientConfiguration.body.configuration, {
    exerciseId: 'hombro-elevacion-hacia-adelante',
    ...firstPatientConfiguration,
  })
  const secondPatientConfiguration = {
    repetitions: 15,
    series: 3,
    speed: 'media',
    restSeconds: 45,
    intervalSeconds: 0,
    cognitiveStimulation: {
      enabled: false,
      questionCount: 2,
      questionSeconds: 30,
    },
  }
  const saveSecondPatientConfiguration = await therapistClient(
    `/api/therapist/patients/${created.body.patient.id}/exercises/hombro-elevacion-hacia-adelante/configuration`,
    {
      method: 'PUT',
      csrfToken: login.body.csrfToken,
      body: secondPatientConfiguration,
    }
  )
  assert.equal(saveSecondPatientConfiguration.status, 200)
  const invalidConfiguration = await therapistClient(
    `/api/therapist/patients/${patientProfileId}/exercises/hombro-elevacion-hacia-adelante/configuration`,
    {
      method: 'PUT',
      csrfToken: login.body.csrfToken,
      body: { ...firstPatientConfiguration, repetitions: 0 },
    }
  )
  assert.equal(invalidConfiguration.status, 400)
  const invalidCognitiveConfiguration = await therapistClient(
    `/api/therapist/patients/${patientProfileId}/exercises/hombro-elevacion-hacia-adelante/configuration`,
    {
      method: 'PUT',
      csrfToken: login.body.csrfToken,
      body: {
        ...firstPatientConfiguration,
        cognitiveStimulation: {
          ...firstPatientConfiguration.cognitiveStimulation,
          questionCount: 11,
        },
      },
    }
  )
  assert.equal(invalidCognitiveConfiguration.status, 400)
  for (const questionSeconds of [4, 121, 12.5, '30']) {
    const invalidSecondsConfiguration = await therapistClient(
      `/api/therapist/patients/${patientProfileId}/exercises/hombro-elevacion-hacia-adelante/configuration`,
      {
        method: 'PUT',
        csrfToken: login.body.csrfToken,
        body: { ...firstPatientConfiguration, cognitiveStimulation: { ...firstPatientConfiguration.cognitiveStimulation, questionSeconds } },
      }
    )
    assert.equal(invalidSecondsConfiguration.status, 400, `segundos ${questionSeconds}`)
  }
  // Sin segundos (cliente anterior) se guardan 30 s por pregunta.
  const withoutSeconds = await therapistClient(
    `/api/therapist/patients/${created.body.patient.id}/exercises/hombro-elevacion-hacia-adelante/configuration`,
    {
      method: 'PUT',
      csrfToken: login.body.csrfToken,
      body: { ...secondPatientConfiguration, cognitiveStimulation: { enabled: true, questionCount: 3 } },
    }
  )
  assert.equal(withoutSeconds.status, 200)
  const storedWithoutSeconds = (await therapistClient(`/api/therapist/patients/${created.body.patient.id}/exercises`)).body.configurations
    .find(({ exerciseId }) => exerciseId === 'hombro-elevacion-hacia-adelante')
  assert.deepEqual(storedWithoutSeconds.cognitiveStimulation, { enabled: true, questionCount: 3, questionSeconds: 30 })
  await therapistClient(
    `/api/therapist/patients/${created.body.patient.id}/exercises/hombro-elevacion-hacia-adelante/configuration`,
    { method: 'PUT', csrfToken: login.body.csrfToken, body: secondPatientConfiguration }
  )
  const unassignedConfiguration = await therapistClient(
    `/api/therapist/patients/${patientProfileId}/exercises/antebrazo-pronosupinacion/configuration`,
    {
      method: 'PUT',
      csrfToken: login.body.csrfToken,
      body: firstPatientConfiguration,
    }
  )
  assert.equal(unassignedConfiguration.status, 409)
  const firstPatientReloadedConfiguration = await therapistClient(`/api/therapist/patients/${patientProfileId}/exercises`)
  assert.deepEqual(firstPatientReloadedConfiguration.body.configurations, [{
    exerciseId: 'hombro-elevacion-hacia-adelante',
    ...firstPatientConfiguration,
  }])
  const secondPatientReloadedConfiguration = await therapistClient(`/api/therapist/patients/${created.body.patient.id}/exercises`)
  assert.deepEqual(secondPatientReloadedConfiguration.body.configurations, [{
    exerciseId: 'hombro-elevacion-hacia-adelante',
    ...secondPatientConfiguration,
  }])
  const retainedConfiguration = await therapistClient(`/api/therapist/patients/${patientProfileId}/exercises`, {
    method: 'PUT',
    csrfToken: login.body.csrfToken,
    body: { exerciseIds: ['hombro-elevacion-hacia-adelante'] },
  })
  assert.deepEqual(retainedConfiguration.body.exerciseIds, ['hombro-elevacion-hacia-adelante'])
  assert.deepEqual(
    (await therapistClient(`/api/therapist/patients/${patientProfileId}/exercises`)).body.configurations,
    [{ exerciseId: 'hombro-elevacion-hacia-adelante', ...firstPatientConfiguration }]
  )
  assert.deepEqual(
    (await therapistClient(`/api/therapist/patients/${patientProfileId}/exercises`)).body.exerciseIds,
    ['hombro-elevacion-hacia-adelante']
  )
  const patientRows = await therapistClient('/api/therapist/patients')
  assert.equal(patientRows.body.patients.find(({ id }) => id === patientProfileId).hasPlan, true)
  assert.equal(patientRows.body.patients.find(({ id }) => id === created.body.patient.id).hasPlan, true)

  const duplicate = await therapistClient('/api/therapist/patients', {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: {
      firstName: 'Otra',
      lastName: 'Persona',
      dni: patientDni,
      password: 'Paciente5!',
    },
  })
  assert.equal(duplicate.status, 409)

  const patientClient = createClient()
  const patientCsrf = await patientClient('/api/auth/csrf')
  const patientLogin = await patientClient('/api/auth/login', {
    method: 'POST',
    csrfToken: patientCsrf.body.csrfToken,
    body: { dni: patientDni, password, role: 'patient' },
  })
  const patientPlan = await patientClient('/api/patient/exercises')
  assert.equal(patientPlan.status, 200)
  assert.deepEqual(patientPlan.body.exerciseIds, ['hombro-elevacion-hacia-adelante'])
  const assignedExercise = await patientClient('/api/patient/exercises/hombro-elevacion-hacia-adelante')
  assert.equal(assignedExercise.status, 200)
  assert.deepEqual(assignedExercise.body.configuration, {
    exerciseId: 'hombro-elevacion-hacia-adelante',
    ...firstPatientConfiguration,
  })
  assert.deepEqual(patientPlan.body.configurations, [{
    exerciseId: 'hombro-elevacion-hacia-adelante',
    ...firstPatientConfiguration,
  }])
  const savedVersions = await therapistClient(`/api/therapist/patients/${patientProfileId}/plans`)
  assert.equal(savedVersions.status, 200)
  const previousPlan = savedVersions.body.versions[0]
  assert.equal(savedVersions.body.currentVersion, previousPlan.version)
  const nextPlanConfiguration = {
    repetitions: 8,
    series: 4,
    speed: 'media',
    restSeconds: 60,
    cognitiveStimulation: {
      enabled: true,
      questionCount: 5,
      questionSeconds: 20,
    },
  }
  const newPlan = await therapistClient(`/api/therapist/patients/${patientProfileId}/plans`, {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: {
      baseVersion: savedVersions.body.currentVersion,
      exercises: [
        { exerciseId: 'hombro-elevacion-hacia-adelante', configuration: nextPlanConfiguration },
        { exerciseId: 'antebrazo-pronosupinacion', configuration: secondPatientConfiguration },
      ],
    },
  })
  assert.equal(newPlan.status, 201)
  assert.equal(newPlan.body.plan.version, previousPlan.version + 1)
  assert.notEqual(newPlan.body.plan.id, previousPlan.id)
  const versionsAfterSave = await therapistClient(`/api/therapist/patients/${patientProfileId}/plans`)
  assert.equal(versionsAfterSave.body.versions.length, savedVersions.body.versions.length + 1)
  assert.deepEqual(versionsAfterSave.body.versions[1], previousPlan)
  assert.equal(versionsAfterSave.body.currentVersion, newPlan.body.plan.version)

  const stalePlan = await therapistClient(`/api/therapist/patients/${patientProfileId}/plans`, {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: { baseVersion: previousPlan.version, exercises: previousPlan.exercises },
  })
  assert.equal(stalePlan.status, 409)
  assert.equal((await therapistClient(`/api/therapist/patients/${randomUUID()}/plans`)).status, 404)

  const activePatientPlan = await patientClient('/api/patient/exercises')
  assert.deepEqual(activePatientPlan.body.exerciseIds, ['antebrazo-pronosupinacion', 'hombro-elevacion-hacia-adelante'])
  assert.deepEqual(activePatientPlan.body.configurations, [
    { exerciseId: 'antebrazo-pronosupinacion', ...secondPatientConfiguration },
    // Una configuración guardada sin intervalo (planes anteriores) se lee como 0 s.
    { exerciseId: 'hombro-elevacion-hacia-adelante', ...nextPlanConfiguration, intervalSeconds: 0 },
  ])
  const newPlanSession = await patientClient('/api/patient/exercise-sessions', {
    method: 'POST',
    csrfToken: patientLogin.body.csrfToken,
    body: { exerciseId: 'hombro-elevacion-hacia-adelante' },
  })
  assert.equal(newPlanSession.status, 201, JSON.stringify(newPlanSession.body))
  const sessionPlan = db.prepare('SELECT plan_id FROM session_records WHERE id = ?').get(newPlanSession.body.session.id)
  assert.equal(sessionPlan.plan_id, newPlan.body.plan.id)
  db.prepare('DELETE FROM session_records WHERE id = ?').run(newPlanSession.body.session.id)

  const unassignedExercise = await patientClient('/api/patient/exercises/antebrazo-pronosupinacion')
  assert.equal(unassignedExercise.status, 200)
  const deniedConfiguration = await patientClient(
    `/api/therapist/patients/${patientProfileId}/exercises/hombro-elevacion-hacia-adelante/configuration`,
    {
      method: 'PUT',
      csrfToken: patientLogin.body.csrfToken,
      body: secondPatientConfiguration,
    }
  )
  assert.equal(deniedConfiguration.status, 403)

  const deniedCreate = await patientClient('/api/therapist/patients', {
    method: 'POST',
    csrfToken: patientLogin.body.csrfToken,
    body: {
      firstName: 'Sin',
      lastName: 'Permiso',
      dni: '00999999',
      password: 'Paciente5!',
    },
  })
  assert.equal(deniedCreate.status, 403)

  const deniedDelete = await patientClient(`/api/therapist/patients/${created.body.patient.id}`, {
    method: 'DELETE',
    csrfToken: patientLogin.body.csrfToken,
  })
  assert.equal(deniedDelete.status, 403)

  const patientPlanId = db.prepare('SELECT id FROM plans WHERE patient_id = ?').get(created.body.patient.id).id
  const patientAccountId = db.prepare('SELECT user_id FROM patients WHERE id = ?')
    .get(created.body.patient.id).user_id
  const historySessionId = randomUUID()
  const patientAppointmentId = randomUUID()
  db.prepare('INSERT INTO session_records (id, patient_id, plan_id, started_at) VALUES (?, ?, ?, ?)').run(
    historySessionId,
    created.body.patient.id,
    patientPlanId,
    new Date().toISOString()
  )
  db.prepare(`
    INSERT INTO appointments
      (id, therapist_id, patient_id, appointment_date, start_time, end_time, color)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    patientAppointmentId,
    therapistId,
    created.body.patient.id,
    '2099-01-01',
    '09:00',
    '09:30',
    '#cdeee6'
  )

  assert.equal(
    (await therapistClient(`/api/therapist/patients/${created.body.patient.id}/exercises`)).body.configurations.length,
    1
  )
  const removeConfiguredExercise = await therapistClient(`/api/therapist/patients/${patientProfileId}/exercises`, {
    method: 'PUT',
    csrfToken: login.body.csrfToken,
    body: [],
  })
  assert.equal(removeConfiguredExercise.status, 400)
  const removeConfiguredPlan = await therapistClient(`/api/therapist/patients/${patientProfileId}/exercises`, {
    method: 'PUT',
    csrfToken: login.body.csrfToken,
    body: { exerciseIds: [] },
  })
  assert.equal(removeConfiguredPlan.status, 200)
  assert.deepEqual(
    (await therapistClient(`/api/therapist/patients/${patientProfileId}/exercises`)).body.configurations,
    []
  )

  const deletePatient = await therapistClient(`/api/therapist/patients/${patientProfileId}`, {
    method: 'DELETE',
    csrfToken: login.body.csrfToken,
  })
  assert.equal(deletePatient.status, 204)
  assert.equal(db.prepare('SELECT id FROM patients WHERE id = ?').get(patientProfileId), undefined)
  assert.equal(db.prepare('SELECT id FROM users WHERE id = ?').get(patientId), undefined)
  assert.equal(db.prepare('SELECT id FROM plans WHERE patient_id = ?').get(patientProfileId), undefined)
  assert.equal(
    db.prepare(`
      SELECT plan_exercises.exercise_id
      FROM plan_exercises JOIN plans ON plans.id = plan_exercises.plan_id
      WHERE plans.patient_id = ?
    `).get(patientProfileId),
    undefined
  )

  const deletePatientWithHistory = await therapistClient(`/api/therapist/patients/${created.body.patient.id}`, {
    method: 'DELETE',
    csrfToken: login.body.csrfToken,
  })
  assert.equal(deletePatientWithHistory.status, 204)
  assert.equal(db.prepare('SELECT id FROM users WHERE id = ?').get(patientAccountId), undefined)
  assert.equal(db.prepare('SELECT id FROM patients WHERE id = ?').get(created.body.patient.id), undefined)
  assert.equal(db.prepare('SELECT id FROM plans WHERE patient_id = ?').get(created.body.patient.id), undefined)
  assert.equal(db.prepare('SELECT id FROM session_records WHERE id = ?').get(historySessionId), undefined)
  assert.equal(db.prepare('SELECT id FROM appointments WHERE id = ?').get(patientAppointmentId), undefined)
  assert.equal(db.prepare('SELECT id FROM users WHERE id = ?').get(therapistId).id, therapistId)
})

test('therapists create, view, update, and delete appointments with past-time validation and overlapping slots', async () => {
  const therapistClient = createClient()
  const csrf = await therapistClient('/api/auth/csrf')
  const login = await therapistClient('/api/auth/login', {
    method: 'POST',
    csrfToken: csrf.body.csrfToken,
    body: { dni: therapistDni, password, role: 'therapist' },
  })
  assert.equal(login.status, 200)

  const patientPassword = 'Paciente6!'
  const patientCreated = await therapistClient('/api/therapist/patients', {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: {
      firstName: 'Ana',
      lastName: 'Agenda',
      dni: '00911111',
      password: patientPassword,
    },
  })
  assert.equal(patientCreated.status, 201)
  const appointmentPatientId = patientCreated.body.patient.id

  const now = getArgentinaDateTime()
  const tomorrow = shiftArgentinaDateTime({ ...now, time: '00:00' }, 1440)
  const dayAfterTomorrow = shiftArgentinaDateTime(tomorrow, 1440)
  const range = `/api/therapist/appointments?from=${tomorrow.date}&to=${dayAfterTomorrow.date}`
  assert.equal((await therapistClient('/api/therapist/appointments')).status, 400)
  assert.equal((await therapistClient('/api/therapist/appointments?from=2026-02-30&to=2026-03-01')).status, 400)
  assert.deepEqual((await therapistClient(range)).body.appointments, [])

  const baseAppointment = {
    patientId: appointmentPatientId,
    date: tomorrow.date,
    startTime: '10:00',
    endTime: '11:00',
    color: '#cdeee6',
    observations: 'Control de movilidad',
  }
  const invalidDate = await therapistClient('/api/therapist/appointments', {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: { ...baseAppointment, date: '2026-02-30' },
  })
  assert.equal(invalidDate.status, 400)

  const pastDate = await therapistClient('/api/therapist/appointments', {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: { ...baseAppointment, date: shiftArgentinaDateTime(now, -1440).date },
  })
  assert.equal(pastDate.status, 400)
  assert.match(pastDate.body.error, /fecha u horario que ya pasó/)

  const pastStartTime = now.time === '23:59' ? shiftArgentinaDateTime(now, -1).time : now.time
  const pastEndTime = pastStartTime === '23:59'
    ? '23:59'
    : shiftArgentinaDateTime({ date: now.date, time: pastStartTime }, 20).time
  const pastTime = await therapistClient('/api/therapist/appointments', {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: { ...baseAppointment, date: now.date, startTime: pastStartTime, endTime: pastEndTime },
  })
  assert.equal(pastTime.status, 400)

  const laterToday = shiftArgentinaDateTime(now, 10)
  const laterTodayEnd = shiftArgentinaDateTime(laterToday, 20)
  if (laterToday.date === now.date && laterTodayEnd.date === now.date) {
    const sameDayFuture = await therapistClient('/api/therapist/appointments', {
      method: 'POST',
      csrfToken: login.body.csrfToken,
      body: { ...baseAppointment, date: now.date, startTime: laterToday.time, endTime: laterTodayEnd.time },
    })
    assert.equal(sameDayFuture.status, 201)
  }

  const invalidDuration = await therapistClient('/api/therapist/appointments', {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: { ...baseAppointment, startTime: '11:00', endTime: '11:00' },
  })
  assert.equal(invalidDuration.status, 400)
  const reversedDuration = await therapistClient('/api/therapist/appointments', {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: { ...baseAppointment, startTime: '11:00', endTime: '10:59' },
  })
  assert.equal(reversedDuration.status, 400)

  const invalidColor = await therapistClient('/api/therapist/appointments', {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: { ...baseAppointment, color: 'url(javascript:alert(1))' },
  })
  assert.equal(invalidColor.status, 400)

  const unknownPatient = await therapistClient('/api/therapist/appointments', {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: { ...baseAppointment, patientId: randomUUID() },
  })
  assert.equal(unknownPatient.status, 404)

  const created = await therapistClient('/api/therapist/appointments', {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: baseAppointment,
  })
  assert.equal(created.status, 201)
  assert.equal(created.body.appointment.patientId, appointmentPatientId)
  assert.equal(created.body.appointment.patientFirstName, 'Ana')
  assert.equal(created.body.appointment.observations, 'Control de movilidad')

  const otherOwnerAppointmentId = randomUUID()
  const patientAccountId = db.prepare('SELECT user_id AS id FROM patients WHERE id = ?').get(appointmentPatientId).id
  db.prepare(`
    INSERT INTO appointments
      (id, therapist_id, patient_id, appointment_date, start_time, end_time, color)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(otherOwnerAppointmentId, patientAccountId, appointmentPatientId, tomorrow.date, '12:00', '12:30', '#dbeafe')
  const ownerScopedList = await therapistClient(`/api/therapist/appointments?from=${tomorrow.date}&to=${tomorrow.date}`)
  assert.deepEqual(ownerScopedList.body.appointments.map(({ id }) => id), [created.body.appointment.id])

  const foreignUpdate = await therapistClient(`/api/therapist/appointments/${otherOwnerAppointmentId}`, {
    method: 'PUT',
    csrfToken: login.body.csrfToken,
    body: baseAppointment,
  })
  assert.equal(foreignUpdate.status, 404)
  const foreignDelete = await therapistClient(`/api/therapist/appointments/${otherOwnerAppointmentId}`, {
    method: 'DELETE',
    csrfToken: login.body.csrfToken,
  })
  assert.equal(foreignDelete.status, 404)

  const overlapping = await therapistClient('/api/therapist/appointments', {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: { ...baseAppointment, startTime: '10:30', endTime: '11:30' },
  })
  assert.equal(overlapping.status, 201)

  const exactOverlap = await therapistClient('/api/therapist/appointments', {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: baseAppointment,
  })
  assert.equal(exactOverlap.status, 201)

  const secondPatient = await therapistClient('/api/therapist/patients', {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: {
      firstName: 'Eva',
      lastName: 'Agenda',
      dni: '00922222',
      password: patientPassword,
    },
  })
  assert.equal(secondPatient.status, 201)
  const differentPatientOverlap = await therapistClient('/api/therapist/appointments', {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: { ...baseAppointment, patientId: secondPatient.body.patient.id },
  })
  assert.equal(differentPatientOverlap.status, 201)

  const adjacent = await therapistClient('/api/therapist/appointments', {
    method: 'POST',
    csrfToken: login.body.csrfToken,
    body: { ...baseAppointment, startTime: '11:00', endTime: '11:30' },
  })
  assert.equal(adjacent.status, 201)

  const concurrentAppointments = await Promise.all(['Eva', 'Lucía'].map((observations) =>
    therapistClient('/api/therapist/appointments', {
      method: 'POST',
      csrfToken: login.body.csrfToken,
      body: { ...baseAppointment, date: dayAfterTomorrow.date, startTime: '09:00', endTime: '10:00', observations },
    })
  ))
  assert.deepEqual(concurrentAppointments.map(({ status }) => status), [201, 201])

  const overlappingUpdate = await therapistClient(`/api/therapist/appointments/${created.body.appointment.id}`, {
    method: 'PUT',
    csrfToken: login.body.csrfToken,
    body: { ...baseAppointment, startTime: '10:30', endTime: '11:15' },
  })
  assert.equal(overlappingUpdate.status, 200)

  const updatedDate = shiftArgentinaDateTime(dayAfterTomorrow, 1440)
  const updated = await therapistClient(`/api/therapist/appointments/${created.body.appointment.id}`, {
    method: 'PUT',
    csrfToken: login.body.csrfToken,
    body: { ...baseAppointment, date: updatedDate.date, startTime: '13:15', endTime: '14:00', color: '#eadcf8', observations: 'Nota actualizada' },
  })
  assert.equal(updated.status, 200)
  assert.equal(updated.body.appointment.date, updatedDate.date)
  assert.equal(updated.body.appointment.color, '#eadcf8')
  assert.equal(updated.body.appointment.observations, 'Nota actualizada')

  const reloaded = await therapistClient(`/api/therapist/appointments?from=${updatedDate.date}&to=${updatedDate.date}`)
  assert.equal(reloaded.body.appointments.length, 1)
  assert.equal(reloaded.body.appointments[0].id, created.body.appointment.id)

  assert.equal((await therapistClient('/api/auth/logout', {
    method: 'POST',
    csrfToken: login.body.csrfToken,
  })).status, 204)
  const returningTherapist = createClient()
  const returningCsrf = await returningTherapist('/api/auth/csrf')
  const returningLogin = await returningTherapist('/api/auth/login', {
    method: 'POST',
    csrfToken: returningCsrf.body.csrfToken,
    body: { dni: therapistDni, password, role: 'therapist' },
  })
  assert.equal(returningLogin.status, 200)
  const afterNewSession = await returningTherapist(`/api/therapist/appointments?from=${updatedDate.date}&to=${updatedDate.date}`)
  assert.equal(afterNewSession.body.appointments[0].id, created.body.appointment.id)
  assert.equal(afterNewSession.body.appointments[0].observations, 'Nota actualizada')

  const historicalAppointmentId = randomUUID()
  const yesterday = shiftArgentinaDateTime(now, -1440)
  db.prepare(`
    INSERT INTO appointments
      (id, therapist_id, patient_id, appointment_date, start_time, end_time, color, observations)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(historicalAppointmentId, therapistId, appointmentPatientId, yesterday.date, '10:00', '10:30', '#cdeee6', 'Nota original')
  const historicalUpdate = await returningTherapist(`/api/therapist/appointments/${historicalAppointmentId}`, {
    method: 'PUT',
    csrfToken: returningLogin.body.csrfToken,
    body: { ...baseAppointment, date: yesterday.date, startTime: '10:00', endTime: '10:30', observations: 'Nota actualizada' },
  })
  assert.equal(historicalUpdate.status, 200)
  assert.equal(historicalUpdate.body.appointment.observations, 'Nota actualizada')
  const historicalReschedule = await returningTherapist(`/api/therapist/appointments/${historicalAppointmentId}`, {
    method: 'PUT',
    csrfToken: returningLogin.body.csrfToken,
    body: { ...baseAppointment, date: yesterday.date, startTime: '10:30', endTime: '11:00' },
  })
  assert.equal(historicalReschedule.status, 400)

  const unknownAppointment = await returningTherapist(`/api/therapist/appointments/${randomUUID()}`, {
    method: 'DELETE',
    csrfToken: returningLogin.body.csrfToken,
  })
  assert.equal(unknownAppointment.status, 404)

  const deleted = await returningTherapist(`/api/therapist/appointments/${created.body.appointment.id}`, {
    method: 'DELETE',
    csrfToken: returningLogin.body.csrfToken,
  })
  assert.equal(deleted.status, 204)
  assert.equal((await returningTherapist(`/api/therapist/appointments?from=${updatedDate.date}&to=${updatedDate.date}`)).body.appointments.length, 0)

  const patientClient = createClient()
  const patientCsrf = await patientClient('/api/auth/csrf')
  const patientLogin = await patientClient('/api/auth/login', {
    method: 'POST',
    csrfToken: patientCsrf.body.csrfToken,
    body: { dni: '00911111', password: patientPassword, role: 'patient' },
  })
  assert.equal((await patientClient(range)).status, 403)
  assert.equal((await patientClient('/api/therapist/appointments', {
    method: 'POST',
    csrfToken: patientLogin.body.csrfToken,
    body: baseAppointment,
  })).status, 403)
})

test('patients can only see their nearest future appointment and it follows appointment changes', async () => {
  const therapistClient = createClient()
  const csrf = await therapistClient('/api/auth/csrf')
  const login = await therapistClient('/api/auth/login', {
    method: 'POST',
    csrfToken: csrf.body.csrfToken,
    body: { dni: therapistDni, password, role: 'therapist' },
  })
  assert.equal(login.status, 200)

  const createPatient = async (dni, firstName) => {
    const response = await therapistClient('/api/therapist/patients', {
      method: 'POST',
      csrfToken: login.body.csrfToken,
      body: { firstName, lastName: 'Próxima', dni, password: 'Paciente5!' },
    })
    assert.equal(response.status, 201)
    return response.body.patient
  }
  const patient = await createPatient('00111111', 'Primera')
  const otherPatient = await createPatient('00222222', 'Otra')

  const createAppointment = async (patientId, start, observations = '') => {
    const end = shiftArgentinaDateTime(start, 20)
    const response = await therapistClient('/api/therapist/appointments', {
      method: 'POST',
      csrfToken: login.body.csrfToken,
      body: {
        patientId,
        date: start.date,
        startTime: start.time,
        endTime: end.time,
        color: '#cdeee6',
        observations,
      },
    })
    assert.equal(response.status, 201)
    return response.body.appointment
  }

  const now = getArgentinaDateTime()
  const futureMorning = shiftArgentinaDateTime({ ...now, time: '00:00' }, 14 * 1440 + 9 * 60)
  const pastStart = shiftArgentinaDateTime(now, -60)
  const pastAppointmentId = randomUUID()
  db.prepare(`
    INSERT INTO appointments
      (id, therapist_id, patient_id, appointment_date, start_time, end_time, color, observations)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    pastAppointmentId, therapistId, patient.id, pastStart.date, pastStart.time,
    shiftArgentinaDateTime(pastStart, 20).time, '#cdeee6', 'Ya realizada'
  )
  const pastAppointment = { id: pastAppointmentId }
  const nearestAppointment = await createAppointment(patient.id, futureMorning, 'Nota de la próxima cita')
  const laterAppointment = await createAppointment(patient.id, shiftArgentinaDateTime(futureMorning, 60))
  const otherPatientAppointment = await createAppointment(otherPatient.id, shiftArgentinaDateTime(futureMorning, -30), 'Nota privada de otra paciente')

  const patientClient = createClient()
  const patientCsrf = await patientClient('/api/auth/csrf')
  const patientLogin = await patientClient('/api/auth/login', {
    method: 'POST',
    csrfToken: patientCsrf.body.csrfToken,
    body: { dni: '00111111', password: 'Paciente5!', role: 'patient' },
  })
  assert.equal(patientLogin.status, 200)
  assert.equal((await patientClient('/api/therapist/appointments?from=2026-11-01&to=2026-11-30')).status, 403)

  const initialUpcoming = await patientClient('/api/patient/appointments/upcoming')
  assert.equal(initialUpcoming.status, 200)
  assert.equal(initialUpcoming.body.appointment.id, nearestAppointment.id)
  assert.equal(initialUpcoming.body.appointment.observations, 'Nota de la próxima cita')
  assert.notEqual(initialUpcoming.body.appointment.id, pastAppointment.id)
  assert.notEqual(initialUpcoming.body.appointment.id, otherPatientAppointment.id)

  const otherPatientClient = createClient()
  const otherPatientCsrf = await otherPatientClient('/api/auth/csrf')
  const otherPatientLogin = await otherPatientClient('/api/auth/login', {
    method: 'POST',
    csrfToken: otherPatientCsrf.body.csrfToken,
    body: { dni: '00222222', password: 'Paciente5!', role: 'patient' },
  })
  assert.equal(otherPatientLogin.status, 200)
  const otherPatientUpcoming = await otherPatientClient('/api/patient/appointments/upcoming')
  assert.equal(otherPatientUpcoming.body.appointment.id, otherPatientAppointment.id)
  assert.equal(otherPatientUpcoming.body.appointment.observations, 'Nota privada de otra paciente')
  assert.notEqual(otherPatientUpcoming.body.appointment.observations, initialUpcoming.body.appointment.observations)

  const updatedNearestNote = await therapistClient(`/api/therapist/appointments/${nearestAppointment.id}`, {
    method: 'PUT',
    csrfToken: login.body.csrfToken,
    body: {
      patientId: patient.id,
      date: nearestAppointment.date,
      startTime: nearestAppointment.startTime,
      endTime: nearestAppointment.endTime,
      color: nearestAppointment.color,
      observations: 'Nota actualizada de la próxima cita',
    },
  })
  assert.equal(updatedNearestNote.status, 200)
  const afterNoteEdit = await patientClient('/api/patient/appointments/upcoming')
  assert.equal(afterNoteEdit.body.appointment.id, nearestAppointment.id)
  assert.equal(afterNoteEdit.body.appointment.observations, 'Nota actualizada de la próxima cita')

  const movedNearest = shiftArgentinaDateTime(futureMorning, 120)
  const updateNearest = await therapistClient(`/api/therapist/appointments/${nearestAppointment.id}`, {
    method: 'PUT',
    csrfToken: login.body.csrfToken,
    body: {
      patientId: patient.id,
      date: movedNearest.date,
      startTime: movedNearest.time,
      endTime: shiftArgentinaDateTime(movedNearest, 20).time,
      color: '#dbeafe',
      observations: 'Nota actualizada de la próxima cita',
    },
  })
  assert.equal(updateNearest.status, 200)
  const upcomingWithoutNote = await patientClient('/api/patient/appointments/upcoming')
  assert.equal(upcomingWithoutNote.body.appointment.id, laterAppointment.id)
  assert.equal(upcomingWithoutNote.body.appointment.observations, '')

  assert.equal((await therapistClient(`/api/therapist/appointments/${laterAppointment.id}`, {
    method: 'DELETE',
    csrfToken: login.body.csrfToken,
  })).status, 204)
  const afterDeletingLater = await patientClient('/api/patient/appointments/upcoming')
  assert.equal(afterDeletingLater.body.appointment.id, nearestAppointment.id)
  assert.equal(afterDeletingLater.body.appointment.observations, 'Nota actualizada de la próxima cita')

  assert.equal((await therapistClient(`/api/therapist/appointments/${nearestAppointment.id}`, {
    method: 'DELETE',
    csrfToken: login.body.csrfToken,
  })).status, 204)
  const noUpcoming = await patientClient('/api/patient/appointments/upcoming')
  assert.equal(noUpcoming.status, 200)
  assert.equal(noUpcoming.body.appointment, null)

  const otherPatientAfterRemoval = await otherPatientClient('/api/patient/appointments/upcoming')
  assert.equal(otherPatientAfterRemoval.body.appointment.id, otherPatientAppointment.id)
  assert.equal(otherPatientAfterRemoval.body.appointment.observations, 'Nota privada de otra paciente')
})

test('requires a strong production session secret and enforces a single therapist account', () => {
  assert.throws(() => createApiApp({ db, production: true }), /SESSION_SECRET/)
  assert.throws(
    () => db.prepare('INSERT INTO users (id, dni, password_hash, role) VALUES (?, ?, ?, ?)').run(randomUUID(), '00888888', 'test-hash', 'therapist'),
    /UNIQUE constraint failed/
  )
})

test('production sessions use secure cookie settings and reject cross-origin mutations', async () => {
  const previousTrustProxy = process.env.TRUST_PROXY
  process.env.TRUST_PROXY = '1'
  const productionApp = createApiApp({
    db,
    sessionSecret: 'production-test-session-secret-with-more-than-thirty-two-characters',
    production: true,
  })
  if (previousTrustProxy === undefined) delete process.env.TRUST_PROXY
  else process.env.TRUST_PROXY = previousTrustProxy
  const productionServer = createServer(productionApp)
  await new Promise((resolve) => productionServer.listen(0, '127.0.0.1', resolve))

  try {
    const origin = `https://127.0.0.1:${productionServer.address().port}`
    const requestUrl = origin.replace('https:', 'http:')
    const csrfResponse = await fetch(`${requestUrl}/api/auth/csrf`, {
      headers: { 'X-Forwarded-Proto': 'https' },
    })
    const cookie = csrfResponse.headers.get('set-cookie')
    const { csrfToken } = await csrfResponse.json()
    assert.match(cookie, /HttpOnly/i)
    assert.match(cookie, /Secure/i)
    assert.match(cookie, /SameSite=Lax/i)
    assert.match(csrfResponse.headers.get('content-security-policy'), /frame-ancestors 'none'/)

    const denied = await fetch(`${requestUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: cookie.split(';')[0],
        'X-CSRF-Token': csrfToken,
        Origin: 'https://attacker.example',
        'X-Forwarded-Proto': 'https',
      },
    })
    assert.equal(denied.status, 403)

    const allowed = await fetch(`${requestUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        Cookie: cookie.split(';')[0],
        'X-CSRF-Token': csrfToken,
        Origin: origin,
        'X-Forwarded-Proto': 'https',
      },
    })
    assert.equal(allowed.status, 204)
  } finally {
    await new Promise((resolve, reject) => productionServer.close((error) => error ? reject(error) : resolve()))
  }
})

test('patient list reports missing plan-version migration without logging database details', async () => {
  const failure = Object.assign(new Error('column plans.version_number does not exist'), {
    code: '42703',
    schema: 'public',
    table: 'plans',
    column: 'version_number',
    detail: 'duplicate DNI 12345678',
    hint: 'sensitive hint',
    constraint: 'users_dni_key',
  })
  const errorDatabase = {
    ...db,
    all: async (sql, params = []) => {
      if (sql.includes('FROM patients')) throw failure
      return db.all(sql, params)
    },
  }
  const errorServer = createServer(createApiApp({
    db: errorDatabase,
    sessionSecret: 'test-session-secret-with-at-least-thirty-two-characters',
  }))
  await new Promise((resolve) => errorServer.listen(0, '127.0.0.1', resolve))
  const therapistClient = createClient(`http://127.0.0.1:${errorServer.address().port}`)
  const csrf = await therapistClient('/api/auth/csrf')
  const login = await therapistClient('/api/auth/login', {
    method: 'POST',
    csrfToken: csrf.body.csrfToken,
    body: { dni: therapistDni, password, role: 'therapist' },
  })
  assert.equal(login.status, 200)

  const originalConsoleError = console.error
  const logs = []
  console.error = (...args) => logs.push(args.join(' '))

  try {
    const response = await therapistClient('/api/therapist/patients')
    assert.equal(response.status, 503)
    assert.match(response.body.error, /base de datos necesita una actualización/i)
    assert.doesNotMatch(JSON.stringify(response.body), /version_number|12345678|sensitive hint|users_dni_key/)
    assert.equal(logs.length, 1)
    assert.match(logs[0], /"method":"GET"/)
    assert.match(logs[0], /"code":"42703"/)
    assert.match(logs[0], /"column":"version_number"/)
    assert.match(logs[0], /"category":"undefined_column"/)
    assert.match(logs[0], /"hasMessage":true/)
    assert.match(logs[0], /"hasDetail":true/)
    assert.match(logs[0], /"hasHint":true/)
    assert.match(logs[0], /"constraint":"users_dni_key"/)
    assert.doesNotMatch(logs[0], /12345678|sensitive hint|column plans\.version_number does not exist/)
  } finally {
    console.error = originalConsoleError
    await new Promise((resolve, reject) => errorServer.close((error) => error ? reject(error) : resolve()))
  }
})
