import express from 'express'
import session from 'express-session'
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
import { PersistentSessionStore } from './session-store.js'
import { hashPassword, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, verifyPassword } from './passwords.js'
import { exercisesById } from '../shared/exercises.js'
import {
  COGNITIVE_CATEGORIES,
  encodeCognitiveStimulation,
  isValidCognitiveQuestionCount,
  isValidCognitiveQuestionSeconds,
  storedCognitiveStimulation,
} from '../shared/cognitive-stimulation.js'
import { isValidIntervalSeconds, isValidPatientReport, isValidSessionReview } from '../shared/session-report.js'
import {
  getArgentinaDateTime,
  isAppointmentStartInPast,
  pastAppointmentErrorMessage,
} from '../shared/appointment-time.js'

const DNI_PATTERN = /^\d{7,8}$/
const APPOINTMENT_COLORS = new Set(['#cdeee6', '#dbeafe', '#fce7c8', '#eadcf8', '#f8d7da'])
const EXERCISE_SPEEDS = new Set(['lenta', 'media', 'rápida'])
const SESSION_MAX_AGE = 8 * 60 * 60 * 1000
const COGNITIVE_CATEGORY_IDS = new Set(COGNITIVE_CATEGORIES.map(({ id }) => id))
const dummyHash = `scrypt$32768$8$1$${randomBytes(16).toString('hex')}$${scryptSync(randomBytes(32), 'rehabita-invalid-account-salt', 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }).toString('hex')}`

function safeDatabaseErrorMetadata(error, req) {
  const safeIdentifier = (value) => typeof value === 'string' &&
    /^[A-Za-z_][A-Za-z0-9_$]*$/.test(value) ? value : undefined
  const code = typeof error?.code === 'string' && /^[A-Z0-9_]{1,20}$/.test(error.code)
    ? error.code
    : undefined
  const errorCategories = {
    '23502': 'not_null_violation',
    '23503': 'foreign_key_violation',
    '23505': 'unique_violation',
    '42703': 'undefined_column',
    '42P01': 'undefined_table',
    '42501': 'insufficient_privilege',
    '40P01': 'deadlock_detected',
    '40001': 'serialization_failure',
  }
  return {
    method: req.method,
    path: '/api/therapist/patients',
    code,
    category: errorCategories[code] || 'database_or_application_error',
    schema: safeIdentifier(error?.schema),
    table: safeIdentifier(error?.table),
    column: safeIdentifier(error?.column),
    constraint: safeIdentifier(error?.constraint),
    hasMessage: Boolean(error?.message),
    hasDetail: Boolean(error?.detail),
    hasHint: Boolean(error?.hint),
  }
}

function isDni(value) {
  return typeof value === 'string' && DNI_PATTERN.test(value)
}

function isValidBirthDate(value) {
  if (value === undefined || value === null || value === '') return true
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value &&
    value <= new Date().toISOString().slice(0, 10)
}

function isCalendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function isValidAppointmentInput(body) {
  return body && typeof body.patientId === 'string' && body.patientId.length > 0 &&
    isCalendarDate(body.date) &&
    typeof body.startTime === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(body.startTime) &&
    typeof body.endTime === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(body.endTime) &&
    body.startTime < body.endTime &&
    typeof body.color === 'string' && APPOINTMENT_COLORS.has(body.color) &&
    (body.observations === undefined || body.observations === null ||
      typeof body.observations === 'string' && body.observations.length <= 2000)
}

function isValidExerciseConfiguration(body) {
  const cognitiveStimulation = body?.cognitiveStimulation
  // Estimulación cognitiva de este ejercicio: activada o no, cuántas preguntas (1 a 10) y cuántos
  // segundos queda cada una en pantalla (5 a 120; si no viene, 30). Que la
  // cantidad entre en las repeticiones lo controla el formulario de la terapeuta; acá no se rechaza,
  // para que una planificación anterior (con intensidad) se pueda volver a guardar.
  const validCognitiveStimulation = cognitiveStimulation === undefined ||
    cognitiveStimulation && typeof cognitiveStimulation.enabled === 'boolean' &&
    isValidCognitiveQuestionCount(cognitiveStimulation.questionCount) &&
    (cognitiveStimulation.questionSeconds === undefined || isValidCognitiveQuestionSeconds(cognitiveStimulation.questionSeconds))

  return validCognitiveStimulation &&
    body && Number.isInteger(body.repetitions) && body.repetitions >= 1 && body.repetitions <= 1000 &&
    Number.isInteger(body.series) && body.series >= 1 && body.series <= 100 &&
    typeof body.speed === 'string' && EXERCISE_SPEEDS.has(body.speed) &&
    Number.isInteger(body.restSeconds) && body.restSeconds >= 0 && body.restSeconds <= 3600 &&
    isValidIntervalSeconds(body.intervalSeconds)
}

function getExerciseConfiguration(row) {
  return {
    repetitions: row.repetitions,
    series: row.series,
    speed: row.speed,
    restSeconds: row.restSeconds,
    intervalSeconds: Number(row.intervalSeconds ?? 0),
    cognitiveStimulation: {
      enabled: row.cognitiveEnabled === true || row.cognitiveEnabled === 1,
      ...storedCognitiveStimulation(row.cognitiveIntensity),
    },
  }
}

function getCompletedSeries(repetitions, repetitionsPerSeries, totalSeries) {
  return Math.min(totalSeries, Math.floor(repetitions / repetitionsPerSeries))
}

function getAge(birthDate) {
  if (!birthDate) return null
  const [year, month, day] = birthDate.split('-').map(Number)
  const today = new Date()
  return today.getUTCFullYear() - year -
    (today.getUTCMonth() + 1 < month || (today.getUTCMonth() + 1 === month && today.getUTCDate() < day) ? 1 : 0)
}

function csrfMatches(expectedValue, suppliedValue) {
  if (typeof expectedValue !== 'string' || typeof suppliedValue !== 'string') return false
  const expected = Buffer.from(expectedValue)
  const supplied = Buffer.from(suppliedValue)
  return expected.length === supplied.length && timingSafeEqual(expected, supplied)
}

function clearSessionCookie(res, secure) {
  res.clearCookie('rehabita.sid', {
    httpOnly: true,
    sameSite: 'lax',
    secure,
    path: '/',
  })
}

export function createApiApp({ db, sessionSecret, production = false } = {}) {
  if (!db) throw new Error('A database connection is required.')
  if (production && (!sessionSecret || sessionSecret.length < 32)) {
    throw new Error('SESSION_SECRET must contain at least 32 characters in production.')
  }

  const app = express()
  const secureCookie = production
  const store = new PersistentSessionStore(db)
  const attempts = new Map()

  app.disable('x-powered-by')
  if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1)
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff')
    res.set('Referrer-Policy', 'strict-origin-when-cross-origin')
    res.set('X-Frame-Options', 'DENY')
    if (production) {
      res.set('Content-Security-Policy', "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'")
      if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
    }
    next()
  })
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  app.use(express.json({ limit: '10kb', strict: true }))
  app.use(session({
    name: 'rehabita.sid',
    secret: sessionSecret || randomBytes(48).toString('hex'),
    store,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      secure: secureCookie,
      sameSite: 'lax',
      maxAge: SESSION_MAX_AGE,
      path: '/',
    },
  }))

  function requireCsrf(req, res, next) {
    if (!csrfMatches(req.session?.csrfToken, req.get('x-csrf-token'))) {
      res.status(403).json({ error: 'La solicitud venció. Actualizá la página e intentá nuevamente.' })
      return
    }
    const origin = req.get('origin')
    if (production && origin) {
      try {
        const allowedOrigin = process.env.APP_ORIGIN || `${req.protocol}://${req.get('host')}`
        if (new URL(origin).origin !== allowedOrigin) {
          res.status(403).json({ error: 'La solicitud no está autorizada.' })
          return
        }
      } catch {
        res.status(403).json({ error: 'La solicitud no está autorizada.' })
        return
      }
    }
    next()
  }

  async function requireUser(req, res, next) {
    try {
      const userId = req.session?.userId
      if (!userId) {
        res.status(401).json({ error: 'La sesión venció. Iniciá sesión nuevamente.' })
        return
      }
      const user = await db.get('SELECT id, role, active FROM users WHERE id = ?', [userId])
      if (!user || !user.active) {
        req.session.destroy((error) => {
          if (error) return next(error)
          clearSessionCookie(res, secureCookie)
          res.status(401).json({ error: 'La sesión venció. Iniciá sesión nuevamente.' })
        })
        return
      }
      req.user = user
      next()
    } catch (error) {
      next(error)
    }
  }

  function requireRole(role) {
    return (req, res, next) => {
      requireUser(req, res, (error) => {
        if (error) return next(error)
        if (res.headersSent) return
        if (req.user?.role !== role) {
          res.status(403).json({ error: 'No tenés permiso para realizar esta acción.' })
          return
        }
        next()
      })
    }
  }

  function allowLoginAttempt(req, res, next) {
    const now = Date.now()
    const key = req.ip || req.socket.remoteAddress || 'unknown'
    const windowMs = 15 * 60 * 1000
    if (attempts.size > 5000) attempts.delete(attempts.keys().next().value)
    const record = attempts.get(key)
    if (!record || now - record.startedAt >= windowMs) {
      attempts.set(key, { startedAt: now, count: 1 })
      next()
      return
    }
    if (record.count >= 10) {
      res.status(429).json({ error: 'Demasiados intentos. Esperá unos minutos e intentá nuevamente.' })
      return
    }
    record.count += 1
    next()
  }

  async function getTherapistPatient(patientId, therapistId) {
    return db.get(`
      SELECT patients.id AS id, first_name AS firstName, last_name AS lastName,
        patients.birth_date AS birthDate, patients.created_at AS createdAt, users.dni AS dni
      FROM patients JOIN users ON users.id = patients.user_id
      WHERE patients.id = ? AND patients.therapist_id = ?
    `, [patientId, therapistId])
  }

  async function getCurrentPatientPlan(query, patientId, therapistId) {
    return query.get(`
      SELECT id, version_number AS version, created_at AS createdAt
      FROM plans
      WHERE patient_id = ? AND therapist_id = ?
      ORDER BY version_number DESC, created_at DESC, id DESC
      LIMIT 1
    `, [patientId, therapistId])
  }

  async function getPlanExerciseRows(query, planId) {
    return query.all(`
      SELECT exercise_id AS exerciseId, repetitions, series, speed,
        rest_seconds AS restSeconds, cognitive_enabled AS cognitiveEnabled,
        cognitive_intensity AS cognitiveIntensity, cognitive_categories AS cognitiveCategories,
        interval_seconds AS intervalSeconds
      FROM plan_exercises
      WHERE plan_id = ?
      ORDER BY exercise_id
    `, [planId])
  }

  async function createPlanVersion(tx, patientId, therapistId, exercises) {
    const currentPlan = await getCurrentPatientPlan(tx, patientId, therapistId)
    const version = (currentPlan?.version || 0) + 1
    const planId = randomUUID()
    await tx.run(
      'INSERT INTO plans (id, patient_id, therapist_id, version_number) VALUES (?, ?, ?, ?)',
      [planId, patientId, therapistId, version]
    )
    for (const exercise of exercises) {
      const configuration = exercise.configuration
      const cognitiveStimulation = configuration?.cognitiveStimulation
      await tx.run(`
        INSERT INTO plan_exercises
          (plan_id, exercise_id, repetitions, series, speed, rest_seconds,
            cognitive_enabled, cognitive_intensity, cognitive_categories, interval_seconds)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `, [
        planId,
        exercise.exerciseId,
        configuration?.repetitions ?? null,
        configuration?.series ?? null,
        configuration?.speed ?? null,
        configuration?.restSeconds ?? null,
        cognitiveStimulation?.enabled ? 1 : 0,
        // Cantidad y segundos por pregunta («3:45») en la columna que antes guardaba la intensidad.
        encodeCognitiveStimulation(cognitiveStimulation),
        JSON.stringify([...COGNITIVE_CATEGORY_IDS]),
        configuration ? configuration.intervalSeconds ?? 0 : null,
      ])
    }
    const plan = await tx.get(
      'SELECT id, version_number AS version, created_at AS createdAt FROM plans WHERE id = ?',
      [planId]
    )
    return { ...plan, exercises }
  }

  async function getPlanExerciseIds(patientId) {
    const rows = await db.all(`
      SELECT plan_exercises.exercise_id AS id
      FROM plan_exercises
      WHERE plan_exercises.plan_id = (
        SELECT id FROM plans WHERE patient_id = ?
        ORDER BY version_number DESC, created_at DESC, id DESC LIMIT 1
      )
      ORDER BY plan_exercises.exercise_id
    `, [patientId])
    // Un ejercicio que salió del catálogo (p. ej. Disociación digital) queda guardado en las
    // versiones anteriores, pero ya no se asigna ni se muestra.
    return rows.map(({ id }) => id).filter((id) => exercisesById.has(id))
  }

  async function getPlanExerciseConfigurations(patientId, therapistId) {
    const rows = await db.all(`
      SELECT plan_exercises.exercise_id AS exerciseId,
        plan_exercises.repetitions AS repetitions,
        plan_exercises.series AS series,
        plan_exercises.speed AS speed,
        plan_exercises.rest_seconds AS restSeconds,
        plan_exercises.cognitive_enabled AS cognitiveEnabled,
        plan_exercises.cognitive_intensity AS cognitiveIntensity,
        plan_exercises.cognitive_categories AS cognitiveCategories,
        plan_exercises.interval_seconds AS intervalSeconds
      FROM plan_exercises
      JOIN plans ON plans.id = plan_exercises.plan_id
      WHERE plans.id = (
          SELECT id FROM plans
          WHERE patient_id = ? AND therapist_id = COALESCE(?, therapist_id)
          ORDER BY version_number DESC, created_at DESC, id DESC
          LIMIT 1
        )
        AND plan_exercises.repetitions IS NOT NULL
      ORDER BY plan_exercises.exercise_id
    `, [patientId, therapistId ?? null])
    return rows
      .filter((row) => exercisesById.has(row.exerciseId))
      .map((row) => ({ exerciseId: row.exerciseId, ...getExerciseConfiguration(row) }))
  }

  app.get('/api/auth/csrf', (req, res, next) => {
    if (!req.session.csrfToken) req.session.csrfToken = randomBytes(32).toString('hex')
    req.session.save((error) => {
      if (error) return next(error)
      res.json({ csrfToken: req.session.csrfToken })
    })
  })

  app.get('/api/health', async (req, res) => {
    await db.get('SELECT 1')
    res.json({ status: 'ok' })
  })

  app.get('/api/auth/me', async (req, res, next) => {
    if (!req.session?.userId) {
      res.json({ user: null })
      return
    }
    const user = await db.get('SELECT id, role, active FROM users WHERE id = ?', [req.session.userId])
    if (!user || !user.active) {
      req.session.destroy((error) => {
        if (error) return next(error)
        clearSessionCookie(res, secureCookie)
        res.json({ user: null })
      })
      return
    }
    const profile = user.role === 'patient'
      ? await db.get('SELECT first_name, last_name FROM patients WHERE user_id = ?', [user.id])
      : null
    if (user.role === 'patient' && !profile) {
      res.status(500).json({ error: 'No se pudo cargar la cuenta. Contactá a tu terapeuta.' })
      return
    }
    res.json({
      user: {
        id: user.id,
        role: user.role,
        displayName: profile ? `${profile.first_name} ${profile.last_name}` : 'Terapeuta',
      },
    })
  })

  app.post('/api/auth/login', requireCsrf, allowLoginAttempt, async (req, res, next) => {
    const { dni, password, role } = req.body ?? {}
    if (!isDni(dni) || typeof password !== 'string' || password.length < 1 || password.length > 128 ||
      !['therapist', 'patient'].includes(role)) {
      res.status(400).json({ error: 'Revisá los datos ingresados e intentá nuevamente.' })
      return
    }

    try {
      const user = await db.get('SELECT id, password_hash, role, active FROM users WHERE dni = ? AND role = ?', [dni, role])
      const passwordValid = await verifyPassword(password, user?.password_hash || dummyHash)
      if (!user || !user.active || !passwordValid) {
        res.status(401).json({ error: 'No se pudo iniciar sesión. Revisá tus datos e intentá nuevamente.' })
        return
      }

      const patient = user.role === 'patient'
        ? await db.get('SELECT first_name, last_name FROM patients WHERE user_id = ?', [user.id])
        : null
      if (user.role === 'patient' && !patient) {
        res.status(500).json({ error: 'No se pudo completar el acceso. Contactá a tu terapeuta.' })
        return
      }

      await new Promise((resolve, reject) => {
        req.session.regenerate((error) => error ? reject(error) : resolve())
      })
      req.session.userId = user.id
      req.session.csrfToken = randomBytes(32).toString('hex')
      await new Promise((resolve, reject) => {
        req.session.save((error) => error ? reject(error) : resolve())
      })

      res.json({
        user: {
          id: user.id,
          role: user.role,
          displayName: patient ? `${patient.first_name} ${patient.last_name}` : 'Terapeuta',
        },
        csrfToken: req.session.csrfToken,
      })
    } catch (error) {
      next(error)
    }
  })

  app.post('/api/auth/logout', requireCsrf, (req, res, next) => {
    if (!req.session) {
      clearSessionCookie(res, secureCookie)
      res.status(204).end()
      return
    }
    req.session.destroy((error) => {
      if (error) return next(error)
      clearSessionCookie(res, secureCookie)
      res.status(204).end()
    })
  })

  app.get('/api/therapist/patients', requireRole('therapist'), async (req, res) => {
    const patients = await db.all(`
      SELECT patients.id, patients.first_name AS firstName, patients.last_name AS lastName,
        patients.birth_date AS birthDate, patients.created_at AS createdAt,
        EXISTS (
          SELECT 1 FROM plan_exercises
          WHERE plan_exercises.plan_id = (
            SELECT id FROM plans
            WHERE patient_id = patients.id AND therapist_id = patients.therapist_id
            ORDER BY version_number DESC, created_at DESC, id DESC
            LIMIT 1
          )
        ) AS hasPlan
      FROM patients
      WHERE patients.therapist_id = ?
      ORDER BY patients.last_name, patients.first_name
    `, [req.user.id])
    res.json({
      patients: patients.map((patient) => ({
        ...patient,
        age: getAge(patient.birthDate),
        hasPlan: Boolean(patient.hasPlan),
      })),
    })
  })

  app.get('/api/therapist/appointments', requireRole('therapist'), async (req, res) => {
    const { from, to } = req.query
    const spanDays = isCalendarDate(from) && isCalendarDate(to)
      ? (Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / 86_400_000
      : Number.NaN
    if (!Number.isInteger(spanDays) || spanDays < 0 || spanDays > 62) {
      res.status(400).json({ error: 'Seleccioná un período válido de hasta 63 días.' })
      return
    }

    const appointments = await db.all(`
      SELECT appointments.id, appointments.patient_id AS patientId,
        appointments.appointment_date AS date, appointments.start_time AS startTime,
        appointments.end_time AS endTime, appointments.color,
        appointments.observations, appointments.created_at AS createdAt,
        appointments.updated_at AS updatedAt,
        patients.first_name AS patientFirstName, patients.last_name AS patientLastName
      FROM appointments
      JOIN patients ON patients.id = appointments.patient_id
      WHERE appointments.therapist_id = ? AND appointments.appointment_date >= ? AND appointments.appointment_date <= ?
      ORDER BY appointments.appointment_date, appointments.start_time, appointments.id
    `, [req.user.id, from, to])
    res.json({ appointments })
  })

  app.post('/api/therapist/appointments', requireCsrf, requireRole('therapist'), async (req, res, next) => {
    if (!isValidAppointmentInput(req.body)) {
      res.status(400).json({ error: 'Revisá los datos de la cita, el horario, el color y las notas.' })
      return
    }

    try {
      const result = await db.withTransaction(async (tx) => {
        await tx.lockTherapist(req.user.id)
        if (isAppointmentStartInPast(req.body.date, req.body.startTime)) {
          return { error: 'past' }
        }
        const patient = await tx.get(
          'SELECT id FROM patients WHERE id = ? AND therapist_id = ?',
          [req.body.patientId, req.user.id]
        )
        if (!patient) return { error: 'patient-not-found' }

        const appointmentId = randomUUID()
        await tx.run(`
          INSERT INTO appointments
            (id, therapist_id, patient_id, appointment_date, start_time, end_time, color, observations)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `, [
          appointmentId, req.user.id, patient.id, req.body.date, req.body.startTime,
          req.body.endTime, req.body.color, (req.body.observations || '').trim(),
        ])
        return { appointment: await tx.get(`
          SELECT appointments.id, appointments.patient_id AS patientId,
            appointments.appointment_date AS date, appointments.start_time AS startTime,
            appointments.end_time AS endTime, appointments.color,
            appointments.observations, appointments.created_at AS createdAt,
            appointments.updated_at AS updatedAt,
            patients.first_name AS patientFirstName, patients.last_name AS patientLastName
          FROM appointments JOIN patients ON patients.id = appointments.patient_id
          WHERE appointments.id = ? AND appointments.therapist_id = ?
        `, [appointmentId, req.user.id]) }
      })
      if (result.error === 'patient-not-found') {
        res.status(404).json({ error: 'Seleccioná un paciente de tu lista.' })
        return
      }
      if (result.error === 'past') {
        res.status(400).json({ error: pastAppointmentErrorMessage })
        return
      }
      res.status(201).json({ appointment: result.appointment })
    } catch (error) {
      next(error)
    }
  })

  app.put('/api/therapist/appointments/:appointmentId', requireCsrf, requireRole('therapist'), async (req, res, next) => {
    if (!isValidAppointmentInput(req.body)) {
      res.status(400).json({ error: 'Revisá los datos de la cita, el horario, el color y las notas.' })
      return
    }

    try {
      const result = await db.withTransaction(async (tx) => {
        await tx.lockTherapist(req.user.id)
        const appointment = await tx.get(
          `SELECT id, appointment_date AS date, start_time AS startTime, end_time AS endTime
           FROM appointments WHERE id = ? AND therapist_id = ?`,
          [req.params.appointmentId, req.user.id]
        )
        if (!appointment) return { error: 'not-found' }
        const scheduleChanged = appointment.date !== req.body.date ||
          appointment.startTime !== req.body.startTime ||
          appointment.endTime !== req.body.endTime
        if (scheduleChanged && isAppointmentStartInPast(req.body.date, req.body.startTime)) {
          return { error: 'past' }
        }
        const patient = await tx.get(
          'SELECT id FROM patients WHERE id = ? AND therapist_id = ?',
          [req.body.patientId, req.user.id]
        )
        if (!patient) return { error: 'patient-not-found' }

        await tx.run(`
          UPDATE appointments
          SET patient_id = ?, appointment_date = ?, start_time = ?, end_time = ?,
            color = ?, observations = ?, updated_at = datetime('now')
          WHERE id = ? AND therapist_id = ?
        `, [
          patient.id, req.body.date, req.body.startTime, req.body.endTime,
          req.body.color, (req.body.observations || '').trim(), appointment.id, req.user.id,
        ])
        return { appointment: await tx.get(`
          SELECT appointments.id, appointments.patient_id AS patientId,
            appointments.appointment_date AS date, appointments.start_time AS startTime,
            appointments.end_time AS endTime, appointments.color,
            appointments.observations, appointments.created_at AS createdAt,
            appointments.updated_at AS updatedAt,
            patients.first_name AS patientFirstName, patients.last_name AS patientLastName
          FROM appointments JOIN patients ON patients.id = appointments.patient_id
          WHERE appointments.id = ? AND appointments.therapist_id = ?
        `, [appointment.id, req.user.id]) }
      })
      if (result.error === 'not-found') {
        res.status(404).json({ error: 'No se encontró la cita solicitada.' })
        return
      }
      if (result.error === 'patient-not-found') {
        res.status(404).json({ error: 'Seleccioná un paciente de tu lista.' })
        return
      }
      if (result.error === 'past') {
        res.status(400).json({ error: pastAppointmentErrorMessage })
        return
      }
      res.json({ appointment: result.appointment })
    } catch (error) {
      next(error)
    }
  })

  app.delete('/api/therapist/appointments/:appointmentId', requireCsrf, requireRole('therapist'), async (req, res, next) => {
    try {
      const deleted = await db.withTransaction(async (tx) => {
        await tx.lockTherapist(req.user.id)
        const result = await tx.run(
          'DELETE FROM appointments WHERE id = ? AND therapist_id = ?',
          [req.params.appointmentId, req.user.id]
        )
        return result.changes > 0
      })
      if (!deleted) {
        res.status(404).json({ error: 'No se encontró la cita solicitada.' })
        return
      }
      res.status(204).end()
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/therapist/patients/:patientId', requireRole('therapist'), async (req, res) => {
    const patient = await getTherapistPatient(req.params.patientId, req.user.id)
    if (!patient) {
      res.status(404).json({ error: 'No se encontró el paciente solicitado.' })
      return
    }
    res.json({ patient: { ...patient, age: getAge(patient.birthDate) } })
  })

  app.delete('/api/therapist/patients/:patientId', requireCsrf, requireRole('therapist'), async (req, res, next) => {
    try {
      const result = await db.withTransaction(async (tx) => {
        await tx.lockTherapist(req.user.id)
        const patient = await tx.get(`
          SELECT patients.id AS id
          FROM patients JOIN users ON users.id = patients.user_id
          WHERE patients.id = ? AND patients.therapist_id = ?
        `, [req.params.patientId, req.user.id])
        if (!patient) return 'not-found'

        const account = await tx.get(`
          SELECT users.id AS userId
          FROM patients JOIN users ON users.id = patients.user_id
          WHERE patients.id = ? AND patients.therapist_id = ? AND users.role = 'patient'
        `, [patient.id, req.user.id])
        if (!account) return 'not-found'

        await tx.run("DELETE FROM users WHERE id = ? AND role = 'patient'", [account.userId])
        return 'deleted'
      })
      if (result === 'not-found') {
        res.status(404).json({ error: 'No se encontró el paciente solicitado.' })
        return
      }
      res.status(204).end()
    } catch (error) {
      next(error)
    }
  })

  app.get('/api/therapist/patients/:patientId/exercises', requireRole('therapist'), async (req, res) => {
    const patient = await getTherapistPatient(req.params.patientId, req.user.id)
    if (!patient) {
      res.status(404).json({ error: 'No se encontró el paciente solicitado.' })
      return
    }
    res.json({
      exerciseIds: await getPlanExerciseIds(patient.id),
      configurations: await getPlanExerciseConfigurations(patient.id, req.user.id),
    })
  })

  app.get('/api/therapist/patients/:patientId/plans', requireRole('therapist'), async (req, res) => {
    const patient = await getTherapistPatient(req.params.patientId, req.user.id)
    if (!patient) {
      res.status(404).json({ error: 'No se encontró el paciente solicitado.' })
      return
    }

    const rows = await db.all(`
      SELECT plans.id, plans.version_number AS version, plans.created_at AS createdAt,
        plan_exercises.exercise_id AS exerciseId,
        plan_exercises.repetitions, plan_exercises.series, plan_exercises.speed,
        plan_exercises.rest_seconds AS restSeconds,
        plan_exercises.cognitive_enabled AS cognitiveEnabled,
        plan_exercises.cognitive_intensity AS cognitiveIntensity,
        plan_exercises.cognitive_categories AS cognitiveCategories,
        plan_exercises.interval_seconds AS intervalSeconds
      FROM plans
      LEFT JOIN plan_exercises ON plan_exercises.plan_id = plans.id
      WHERE plans.patient_id = ? AND plans.therapist_id = ?
      ORDER BY plans.version_number DESC, plans.created_at DESC, plans.id DESC,
        plan_exercises.exercise_id
    `, [patient.id, req.user.id])
    const versions = new Map()
    for (const row of rows) {
      if (!versions.has(row.id)) {
        versions.set(row.id, {
          id: row.id,
          version: row.version,
          createdAt: row.createdAt,
          exercises: [],
        })
      }
      if (row.exerciseId) {
        versions.get(row.id).exercises.push({
          exerciseId: row.exerciseId,
          configuration: row.repetitions === null ? null : {
            ...getExerciseConfiguration(row),
          },
        })
      }
    }
    const result = [...versions.values()]
    res.json({
      currentVersion: result[0]?.version ?? null,
      versions: result,
    })
  })

  app.post('/api/therapist/patients/:patientId/plans', requireCsrf, requireRole('therapist'), async (req, res) => {
    const { baseVersion, exercises } = req.body ?? {}
    if ((baseVersion !== null && (!Number.isInteger(baseVersion) || baseVersion < 1)) ||
      !Array.isArray(exercises) ||
      exercises.some((exercise) =>
        !exercise || typeof exercise.exerciseId !== 'string' || !exercisesById.has(exercise.exerciseId) ||
        exercise.configuration !== null && exercise.configuration !== undefined &&
          !isValidExerciseConfiguration(exercise.configuration)
      ) ||
      new Set(exercises.map(({ exerciseId }) => exerciseId)).size !== exercises.length) {
      res.status(400).json({ error: 'Revisá los ejercicios y sus configuraciones.' })
      return
    }

    const result = await db.withTransaction(async (tx) => {
      await tx.lockTherapist(req.user.id)
      const patient = await tx.get(
        'SELECT id FROM patients WHERE id = ? AND therapist_id = ?',
        [req.params.patientId, req.user.id]
      )
      if (!patient) return { error: 'patient-not-found' }
      const currentPlan = await getCurrentPatientPlan(tx, patient.id, req.user.id)
      if ((currentPlan?.version ?? null) !== baseVersion) return { error: 'stale-version' }
      const plan = await createPlanVersion(tx, patient.id, req.user.id, exercises)
      return { plan }
    })

    if (result.error === 'patient-not-found') {
      res.status(404).json({ error: 'No se encontró el paciente solicitado.' })
      return
    }
    if (result.error === 'stale-version') {
      res.status(409).json({ error: 'La planificación vigente cambió. Recargá el paciente antes de guardar.' })
      return
    }
    res.status(201).json({ plan: result.plan })
  })

  app.put('/api/therapist/patients/:patientId/exercises', requireCsrf, requireRole('therapist'), async (req, res) => {
    const { exerciseIds } = req.body ?? {}
    if (!Array.isArray(exerciseIds) || exerciseIds.some((id) => typeof id !== 'string' || !exercisesById.has(id)) ||
      new Set(exerciseIds).size !== exerciseIds.length) {
      res.status(400).json({ error: 'La selección contiene ejercicios no válidos.' })
      return
    }

    const result = await db.withTransaction(async (tx) => {
      await tx.lockTherapist(req.user.id)
      const patient = await tx.get(
        'SELECT id FROM patients WHERE id = ? AND therapist_id = ?',
        [req.params.patientId, req.user.id]
      )
      if (!patient) return null
      const currentPlan = await getCurrentPatientPlan(tx, patient.id, req.user.id)
      const currentExercises = currentPlan ? await getPlanExerciseRows(tx, currentPlan.id) : []
      const currentConfigurations = new Map(currentExercises.map((row) => [
        row.exerciseId,
        row.repetitions === null ? null : getExerciseConfiguration(row),
      ]))
      await createPlanVersion(tx, patient.id, req.user.id, exerciseIds.map((exerciseId) => ({
        exerciseId,
        configuration: currentConfigurations.get(exerciseId) ?? null,
      })))
      return true
    })
    if (!result) {
      res.status(404).json({ error: 'No se encontró el paciente solicitado.' })
      return
    }
    res.json({ exerciseIds })
  })

  app.put('/api/therapist/patients/:patientId/exercises/:exerciseId/configuration', requireCsrf, requireRole('therapist'), async (req, res) => {
    if (!exercisesById.has(req.params.exerciseId) || !isValidExerciseConfiguration(req.body)) {
      res.status(400).json({ error: 'Revisá los parámetros del ejercicio.' })
      return
    }

    const result = await db.withTransaction(async (tx) => {
      await tx.lockTherapist(req.user.id)
      const patient = await tx.get(
        'SELECT id FROM patients WHERE id = ? AND therapist_id = ?',
        [req.params.patientId, req.user.id]
      )
      if (!patient) return { error: 'patient-not-found' }
      const currentPlan = await getCurrentPatientPlan(tx, patient.id, req.user.id)
      if (!currentPlan) return { error: 'not-assigned' }
      const currentExercises = await getPlanExerciseRows(tx, currentPlan.id)
      if (!currentExercises.some(({ exerciseId }) => exerciseId === req.params.exerciseId)) {
        return { error: 'not-assigned' }
      }
      const exercises = currentExercises.map((row) => ({
        exerciseId: row.exerciseId,
        configuration: row.exerciseId === req.params.exerciseId
          ? req.body
          : row.repetitions === null ? null : getExerciseConfiguration(row),
      }))
      await createPlanVersion(tx, patient.id, req.user.id, exercises)
      return { configuration: { exerciseId: req.params.exerciseId, ...req.body, intervalSeconds: req.body.intervalSeconds ?? 0 } }
    })
    if (result.error === 'patient-not-found') {
      res.status(404).json({ error: 'No se encontró el paciente solicitado.' })
      return
    }
    if (result.error === 'not-assigned') {
      res.status(409).json({ error: 'Primero asigná este ejercicio al paciente.' })
      return
    }
    res.json({ configuration: result.configuration })
  })

  app.get('/api/therapist/patients/:patientId/progress', requireRole('therapist'), async (req, res) => {
    const patient = await getTherapistPatient(req.params.patientId, req.user.id)
    if (!patient) {
      res.status(404).json({ error: 'No se encontró el paciente solicitado.' })
      return
    }

    const exerciseIds = await getPlanExerciseIds(patient.id)
    const sessions = await db.all(`
      SELECT id, exercise_id AS exerciseId, activity_date AS activityDate,
        started_at AS startedAt, repetitions_completed AS completedRepetitions,
        configured_repetitions AS configuredRepetitions,
        series_completed AS completedSeries, configured_series AS configuredSeries,
        activity_seconds AS activeSeconds, completed, ended_at AS endedAt,
        patient_answer AS patientAnswer, patient_reported_repetitions AS patientReportedRepetitions
      FROM session_records
      WHERE patient_id = ? AND exercise_id IS NOT NULL
      ORDER BY started_at DESC, id DESC
    `, [patient.id])
    const reviews = await db.all(`
      SELECT session_reviews.id, session_reviews.session_id AS sessionId, session_reviews.status,
        session_reviews.repetitions, session_reviews.note, session_reviews.created_at AS createdAt
      FROM session_reviews
      JOIN session_records ON session_records.id = session_reviews.session_id
      WHERE session_records.patient_id = ?
      ORDER BY session_reviews.created_at DESC, session_reviews.id DESC
    `, [patient.id])
    const reviewsBySession = new Map()
    for (const review of reviews) {
      if (!reviewsBySession.has(review.sessionId)) reviewsBySession.set(review.sessionId, [])
      reviewsBySession.get(review.sessionId).push({
        id: review.id, status: review.status, repetitions: review.repetitions, note: review.note, createdAt: review.createdAt,
      })
    }
    res.json({
      patient: { id: patient.id, firstName: patient.firstName, lastName: patient.lastName },
      exerciseIds,
      sessions: sessions.map((session) => ({
        ...session,
        completed: Boolean(session.completed),
        reviews: reviewsBySession.get(session.id) ?? [],
      })),
    })
  })

  // Revisión profesional de una sesión. Cada decisión se agrega al historial; los datos de la
  // guía y la respuesta del paciente no se modifican.
  app.post('/api/therapist/patients/:patientId/exercise-sessions/:sessionId/reviews', requireCsrf, requireRole('therapist'), async (req, res) => {
    const patient = await getTherapistPatient(req.params.patientId, req.user.id)
    if (!patient) {
      res.status(404).json({ error: 'No se encontró el paciente solicitado.' })
      return
    }
    const sessionRecord = await db.get(`
      SELECT id, configured_repetitions AS configuredRepetitions, configured_series AS configuredSeries
      FROM session_records
      WHERE id = ? AND patient_id = ? AND exercise_id IS NOT NULL
    `, [req.params.sessionId, patient.id])
    if (!sessionRecord) {
      res.status(404).json({ error: 'No se encontró la sesión de ejercicio.' })
      return
    }
    const maxRepetitions = sessionRecord.configuredRepetitions * sessionRecord.configuredSeries
    if (!isValidSessionReview(req.body, maxRepetitions)) {
      res.status(400).json({ error: 'Revisá la decisión, la cantidad y la observación.' })
      return
    }
    const review = {
      id: randomUUID(),
      status: req.body.status,
      repetitions: req.body.repetitions ?? null,
      note: (req.body.note ?? '').trim(),
      createdAt: new Date().toISOString(),
    }
    await db.run(`
      INSERT INTO session_reviews (id, session_id, therapist_id, status, repetitions, note, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `, [review.id, sessionRecord.id, req.user.id, review.status, review.repetitions, review.note, review.createdAt])
    res.status(201).json({ review })
  })

  app.post('/api/therapist/patients', requireCsrf, requireRole('therapist'), async (req, res, next) => {
    const { firstName, lastName, dni, password, birthDate } = req.body ?? {}
    if (
      typeof firstName !== 'string' || firstName.trim().length < 1 || firstName.trim().length > 100 ||
      typeof lastName !== 'string' || lastName.trim().length < 1 || lastName.trim().length > 100 ||
      !isDni(dni) || typeof password !== 'string' ||
      password.length < MIN_PASSWORD_LENGTH || password.length > MAX_PASSWORD_LENGTH ||
      !isValidBirthDate(birthDate)
    ) {
      res.status(400).json({
        error: `Completá nombre, apellido y DNI válido, y revisá la fecha de nacimiento. La contraseña inicial debe tener entre ${MIN_PASSWORD_LENGTH} y ${MAX_PASSWORD_LENGTH} caracteres.`,
      })
      return
    }

    try {
      const userId = randomUUID()
      const patientId = randomUUID()
      const passwordHash = await hashPassword(password)
      await db.withTransaction(async (tx) => {
        await tx.run(`
          INSERT INTO users (id, dni, password_hash, role) VALUES (?, ?, ?, 'patient')
        `, [userId, dni, passwordHash])
        await tx.run(`
          INSERT INTO patients (id, user_id, therapist_id, first_name, last_name)
          VALUES (?, ?, ?, ?, ?)
        `, [patientId, userId, req.user.id, firstName.trim(), lastName.trim()])
        if (birthDate) {
          await tx.run('UPDATE patients SET birth_date = ? WHERE id = ?', [birthDate, patientId])
        }
      })
      res.status(201).json({
        patient: {
          id: patientId,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          birthDate: birthDate || null,
          age: getAge(birthDate || null),
        },
      })
    } catch (error) {
      if (error.code === 'SQLITE_CONSTRAINT_UNIQUE' || error.code === '23505') {
        res.status(409).json({ error: 'No se pudo crear el paciente. Verificá que los datos sean únicos.' })
        return
      }
      next(error)
    }
  })

  app.get('/api/patient/me', requireRole('patient'), async (req, res) => {
    const patient = await db.get(`
      SELECT id, first_name AS firstName, last_name AS lastName, created_at AS createdAt
      FROM patients WHERE user_id = ?
    `, [req.user.id])
    if (!patient) {
      res.status(404).json({ error: 'No se encontró la ficha asociada a esta cuenta.' })
      return
    }
    res.json({ patient })
  })

  app.get('/api/patient/appointments/upcoming', requireRole('patient'), async (req, res) => {
    const patient = await db.get('SELECT id, therapist_id AS therapistId FROM patients WHERE user_id = ?', [req.user.id])
    if (!patient) {
      res.status(404).json({ error: 'No se encontró la ficha asociada a esta cuenta.' })
      return
    }

    const now = getArgentinaDateTime()
    const appointment = await db.get(`
      SELECT id, appointment_date AS date, start_time AS startTime, end_time AS endTime,
        observations
      FROM appointments
      WHERE patient_id = ? AND therapist_id = ?
        AND (appointment_date > ? OR (appointment_date = ? AND start_time > ?))
      ORDER BY appointment_date, start_time, id
      LIMIT 1
    `, [patient.id, patient.therapistId, now.date, now.date, now.time])
    res.json({ appointment: appointment || null })
  })

  app.get('/api/patient/exercises', requireRole('patient'), async (req, res) => {
    const patient = await db.get('SELECT id FROM patients WHERE user_id = ?', [req.user.id])
    if (!patient) {
      res.status(404).json({ error: 'No se encontró la ficha asociada a esta cuenta.' })
      return
    }
    const exerciseIds = await getPlanExerciseIds(patient.id)
    res.json({
      exerciseIds,
      configurations: await getPlanExerciseConfigurations(patient.id),
    })
  })

  app.get('/api/patient/exercises/:exerciseId', requireRole('patient'), async (req, res) => {
    const exercise = exercisesById.get(req.params.exerciseId)
    if (!exercise) {
      res.status(404).json({ error: 'No se encontró el ejercicio solicitado.' })
      return
    }
    const patient = await db.get('SELECT id FROM patients WHERE user_id = ?', [req.user.id])
    if (!patient) {
      res.status(404).json({ error: 'No se encontró la ficha asociada a esta cuenta.' })
      return
    }
    if (!(await getPlanExerciseIds(patient.id)).includes(exercise.id)) {
      res.status(403).json({ error: 'Este ejercicio no está incluido en tu planificación.' })
      return
    }
    const configuration = (await getPlanExerciseConfigurations(patient.id))
      .find((item) => item.exerciseId === exercise.id) || null
    res.json({ exercise, configuration })
  })

  app.get('/api/patient/exercise-progress/today', requireRole('patient'), async (req, res) => {
    const patient = await db.get('SELECT id FROM patients WHERE user_id = ?', [req.user.id])
    if (!patient) {
      res.status(404).json({ error: 'No se encontró la ficha asociada a esta cuenta.' })
      return
    }

    const { date } = getArgentinaDateTime()
    const rows = await db.all(`
      SELECT DISTINCT session_records.exercise_id AS exerciseId
      FROM session_records
      WHERE session_records.patient_id = ?
        AND session_records.activity_date = ?
        AND session_records.completed = 1
        AND EXISTS (
          SELECT 1 FROM plan_exercises
          JOIN plans ON plans.id = plan_exercises.plan_id
          WHERE plans.patient_id = session_records.patient_id
            AND plans.id = (
              SELECT id FROM plans
              WHERE patient_id = session_records.patient_id
              ORDER BY version_number DESC, created_at DESC, id DESC
              LIMIT 1
            )
            AND plan_exercises.exercise_id = session_records.exercise_id
        )
      ORDER BY session_records.exercise_id
    `, [patient.id, date])
    res.json({ completedExerciseIds: rows.map(({ exerciseId }) => exerciseId) })
  })

  app.post('/api/patient/exercise-sessions', requireCsrf, requireRole('patient'), async (req, res) => {
    const { exerciseId } = req.body ?? {}
    if (typeof exerciseId !== 'string' || !exercisesById.has(exerciseId)) {
      res.status(400).json({ error: 'Seleccioná un ejercicio válido.' })
      return
    }

    const patient = await db.get('SELECT id FROM patients WHERE user_id = ?', [req.user.id])
    if (!patient) {
      res.status(404).json({ error: 'No se encontró la ficha asociada a esta cuenta.' })
      return
    }
    const assignment = await db.get(`
      SELECT plans.id AS planId, plan_exercises.repetitions AS repetitions,
        plan_exercises.series AS series
      FROM plan_exercises
      JOIN plans ON plans.id = plan_exercises.plan_id
      WHERE plans.patient_id = ? AND plan_exercises.exercise_id = ?
        AND plan_exercises.repetitions IS NOT NULL
        AND plans.id = (
          SELECT id FROM plans
          WHERE patient_id = ?
          ORDER BY version_number DESC, created_at DESC, id DESC
          LIMIT 1
        )
    `, [patient.id, exerciseId, patient.id])
    if (!assignment) {
      res.status(409).json({ error: 'Este ejercicio no tiene una configuración guardada para tu plan.' })
      return
    }

    const id = randomUUID()
    const { date } = getArgentinaDateTime()
    const startedAt = new Date().toISOString()
    await db.run(`
      INSERT INTO session_records (
        id, patient_id, plan_id, started_at, activity_date, exercise_id,
        configured_repetitions, configured_series
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, [id, patient.id, assignment.planId, startedAt, date, exerciseId, assignment.repetitions, assignment.series])
    res.status(201).json({
      session: {
        id,
        exerciseId,
        activityDate: date,
        configuredRepetitions: assignment.repetitions,
        configuredSeries: assignment.series,
      },
    })
  })

  app.patch('/api/patient/exercise-sessions/:sessionId', requireCsrf, requireRole('patient'), async (req, res) => {
    const body = req.body ?? {}
    if (!Number.isInteger(body.completedRepetitions) || body.completedRepetitions < 0 ||
      !Number.isInteger(body.completedSeries) || body.completedSeries < 0 ||
      !Number.isInteger(body.activeSeconds) || body.activeSeconds < 0 || body.activeSeconds > 86_400 ||
      typeof body.completed !== 'boolean' || typeof body.ended !== 'boolean') {
      res.status(400).json({ error: 'Los datos de progreso no son válidos.' })
      return
    }

    const patient = await db.get('SELECT id FROM patients WHERE user_id = ?', [req.user.id])
    if (!patient) {
      res.status(404).json({ error: 'No se encontró la ficha asociada a esta cuenta.' })
      return
    }
    const result = await db.withTransaction(async (tx) => {
      const sessionRecord = await tx.get(`
        SELECT id, ended_at AS endedAt, repetitions_completed AS completedRepetitions,
          series_completed AS completedSeries, activity_seconds AS activeSeconds,
          configured_repetitions AS configuredRepetitions,
          configured_series AS configuredSeries, activity_date AS activityDate, completed
        FROM session_records
        WHERE id = ? AND patient_id = ? AND exercise_id IS NOT NULL
      `, [req.params.sessionId, patient.id])
      if (!sessionRecord) return { error: 'not-found' }

      const maxRepetitions = sessionRecord.configuredRepetitions * sessionRecord.configuredSeries
      const expectedSeries = getCompletedSeries(
        body.completedRepetitions,
        sessionRecord.configuredRepetitions,
        sessionRecord.configuredSeries
      )
      if (body.completedRepetitions > maxRepetitions || body.completedSeries !== expectedSeries ||
        body.completed && (body.completedRepetitions !== maxRepetitions ||
          body.completedSeries !== sessionRecord.configuredSeries || !body.ended)) {
        return { error: 'invalid-progress' }
      }

      const alreadyEnded = Boolean(sessionRecord.endedAt)
      const hasChanges = body.completedRepetitions > sessionRecord.completedRepetitions ||
        body.completedSeries > sessionRecord.completedSeries ||
        body.activeSeconds > sessionRecord.activeSeconds ||
        body.completed && !sessionRecord.completed
      if (alreadyEnded && hasChanges) return { error: 'already-ended' }

      const completedRepetitions = Math.max(sessionRecord.completedRepetitions, body.completedRepetitions)
      const completedSeries = getCompletedSeries(
        completedRepetitions,
        sessionRecord.configuredRepetitions,
        sessionRecord.configuredSeries
      )
      const activeSeconds = Math.max(sessionRecord.activeSeconds, body.activeSeconds)
      const newlyCompleted = sessionRecord.completed === 0 && body.completed
      const completed = sessionRecord.completed === 1 || newlyCompleted
      const ended = alreadyEnded || body.ended || completed
      const { date: completedDate } = getArgentinaDateTime()
      const endedAt = new Date().toISOString()

      await tx.run(`
        UPDATE session_records
        SET repetitions_completed = ?, series_completed = ?, activity_seconds = ?,
          completed = ?, activity_date = ?, ended_at = CASE WHEN ? = 1 THEN COALESCE(ended_at, ?) ELSE ended_at END
        WHERE id = ? AND patient_id = ?
      `, [
        completedRepetitions, completedSeries, activeSeconds, completed ? 1 : 0,
        newlyCompleted ? completedDate : sessionRecord.activityDate,
        ended ? 1 : 0, endedAt, sessionRecord.id, patient.id,
      ])
      return { completedRepetitions, completedSeries, activeSeconds, completed, ended }
    })
    if (result.error === 'not-found') {
      res.status(404).json({ error: 'No se encontró la sesión de ejercicio.' })
      return
    }
    if (result.error === 'invalid-progress') {
      res.status(400).json({ error: 'Las repeticiones y series registradas no coinciden con la configuración.' })
      return
    }
    if (result.error === 'already-ended') {
      res.status(409).json({ error: 'Esta sesión de ejercicio ya fue finalizada.' })
      return
    }
    res.json({ session: result })
  })

  app.put('/api/patient/exercise-sessions/:sessionId/report', requireCsrf, requireRole('patient'), async (req, res) => {
    const patient = await db.get('SELECT id FROM patients WHERE user_id = ?', [req.user.id])
    if (!patient) {
      res.status(404).json({ error: 'No se encontró la ficha asociada a esta cuenta.' })
      return
    }
    const sessionRecord = await db.get(`
      SELECT id, ended_at AS endedAt, patient_answer AS patientAnswer,
        configured_repetitions AS configuredRepetitions, configured_series AS configuredSeries
      FROM session_records
      WHERE id = ? AND patient_id = ? AND exercise_id IS NOT NULL
    `, [req.params.sessionId, patient.id])
    if (!sessionRecord) {
      res.status(404).json({ error: 'No se encontró la sesión de ejercicio.' })
      return
    }
    if (!isValidPatientReport(req.body, sessionRecord.configuredRepetitions * sessionRecord.configuredSeries)) {
      res.status(400).json({ error: 'Revisá tu respuesta.' })
      return
    }
    if (!sessionRecord.endedAt) {
      res.status(409).json({ error: 'Podés responder cuando termine la sesión.' })
      return
    }
    const answeredAt = new Date().toISOString()
    const result = await db.run(`
      UPDATE session_records
      SET patient_answer = ?, patient_reported_repetitions = ?, patient_answered_at = ?
      WHERE id = ? AND patient_id = ? AND patient_answer IS NULL
    `, [req.body.answer, req.body.repetitions ?? null, answeredAt, sessionRecord.id, patient.id])
    if (!result.changes) {
      res.status(409).json({ error: 'Esta sesión ya tiene una respuesta guardada.' })
      return
    }
    res.json({ report: { answer: req.body.answer, repetitions: req.body.repetitions ?? null, answeredAt } })
  })

  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'La operación solicitada no está disponible.' })
  })

  app.use((error, req, res, next) => {
    if (res.headersSent) {
      next(error)
      return
    }
    if (error?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'La solicitud no tiene un formato válido.' })
      return
    }
    const patientEndpointFailure = req.path === '/api/therapist/patients' &&
      ['GET', 'POST'].includes(req.method)
    if (patientEndpointFailure) {
      console.error('Patient API request failed:', JSON.stringify(safeDatabaseErrorMetadata(error, req)))
    }
    const activityMigrationMissing =
      ['42703', '42P01'].includes(error?.code) && /interval_seconds|patient_answer|patient_reported_repetitions|session_reviews/i.test(error.message || '') ||
      error?.code === 'SQLITE_ERROR' && /interval_seconds|patient_answer|session_reviews/i.test(error.message || '')
    if (activityMigrationMissing) {
      console.error('Activity integration database migration is missing: 20261219120000_activity_integration.sql')
      res.status(503).json({
        error: 'Esta función todavía no está habilitada en la base de datos. Aplicá la migración 20261219120000_activity_integration.sql en Supabase e intentá nuevamente.',
      })
      return
    }
    const appointmentsTableMissing =
      (error?.code === '42P01' && /appointments/i.test(error.message || '')) ||
      (error?.code === 'SQLITE_ERROR' && /no such table:\s*appointments/i.test(error.message || ''))
    if (appointmentsTableMissing) {
      console.error('Agenda database migration is missing: 20261104000000_agenda.sql')
      res.status(503).json({
        error: 'La agenda todavía no está habilitada en la base de datos. Aplicá la migración 20261104000000_agenda.sql en Supabase e intentá nuevamente.',
      })
      return
    }
    const planVersionsMigrationMissing =
      req.method === 'GET' && req.path === '/api/therapist/patients' &&
      ((error?.code === '42703' &&
        (error.column === 'version_number' || /\bplans\.version_number\b|\bversion_number\b/i.test(error.message || ''))) ||
        (error?.code === 'SQLITE_ERROR' && /no such column:\s*(?:plans\.)?version_number/i.test(error.message || '')))
    if (planVersionsMigrationMissing) {
      res.status(503).json({
        error: 'No se pudo cargar la lista de pacientes. La base de datos necesita una actualización; contactá al administrador.',
      })
      return
    }
    const progressMigrationMissing =
      ((error?.code === '42703' || error?.code === '42P01') && /session_records/i.test(error.message || '')) ||
      (error?.code === 'SQLITE_ERROR' && /no such table:\s*session_records/i.test(error.message || '')) ||
      (error?.code === 'SQLITE_ERROR' && /no such column:.*(activity_date|exercise_id|configured_repetitions|configured_series|repetitions_completed|series_completed|activity_seconds|completed)/i.test(error.message || ''))
    if (progressMigrationMissing) {
      console.error('Exercise progress database migration is missing: 20261104220000_exercise_progress.sql')
      res.status(503).json({
        error: 'El seguimiento todavía no está habilitado en la base de datos. Aplicá la migración 20261104220000_exercise_progress.sql en Supabase e intentá nuevamente.',
      })
      return
    }
    if (!patientEndpointFailure) {
      console.error('API request failed:', error?.name || 'Unknown error')
    }
    res.status(500).json({ error: 'Ocurrió un error. Intentá nuevamente.' })
  })

  return app
}
