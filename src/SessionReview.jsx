import { useState } from 'react'
import { apiRequest } from './api'
import {
  MAX_REVIEW_NOTE_LENGTH,
  patientAnswerLabel,
  PENDING_REVIEW_LABEL,
  REVIEW_STATUSES,
  reviewStatusLabel,
} from '../shared/session-report'

// Lo que la terapeuta ve de una sesión, en tres partes separadas: lo que mostró la guía
// (arriba, en la lista de progreso), lo que respondió el paciente y su propia revisión.
// La revisión se agrega al historial y nunca modifica los datos originales.
export default function SessionReview({ patientId, session, onReviewSaved }) {
  const current = session.reviews[0] ?? null
  const maxRepetitions = session.configuredRepetitions * session.configuredSeries
  const [isEditing, setIsEditing] = useState(false)
  const [form, setForm] = useState({ status: '', repetitions: '', note: '' })
  const [error, setError] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  const patientText = session.patientAnswer
    ? `${patientAnswerLabel(session.patientAnswer)}${session.patientReportedRepetitions !== null && session.patientReportedRepetitions !== undefined ? `. Informa ${session.patientReportedRepetitions}.` : '.'}`
    : session.endedAt ? 'Sin respuesta.' : 'La sesión todavía no terminó.'

  const startEditing = () => {
    setForm({
      status: current?.status ?? '',
      repetitions: current?.repetitions?.toString() ?? '',
      note: '',
    })
    setError('')
    setIsEditing(true)
  }

  const submit = async (event) => {
    event.preventDefault()
    if (!form.status) {
      setError('Elegí una decisión.')
      return
    }
    setIsSaving(true)
    setError('')
    try {
      const { review } = await apiRequest(
        `/api/therapist/patients/${encodeURIComponent(patientId)}/exercise-sessions/${encodeURIComponent(session.id)}/reviews`,
        {
          method: 'POST',
          body: {
            status: form.status,
            ...(form.repetitions === '' ? {} : { repetitions: Number(form.repetitions) }),
            note: form.note,
          },
        }
      )
      onReviewSaved(session.id, review)
      setIsEditing(false)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="session-review">
      <span>Respuesta del paciente: {patientText}</span>
      <span className={current ? 'session-review-status is-reviewed' : 'session-review-status'}>
        Revisión profesional: {current ? reviewStatusLabel(current.status) : PENDING_REVIEW_LABEL}
        {current?.repetitions !== null && current?.repetitions !== undefined ? ` · ${current.repetitions} repeticiones` : ''}
        {current?.note ? ` · «${current.note}»` : ''}
      </span>
      {session.reviews.length > 1 && (
        <details className="session-review-history">
          <summary>Historial de revisiones ({session.reviews.length})</summary>
          <ul>
            {session.reviews.map((review) => (
              <li key={review.id}>
                {formatReviewDate(review.createdAt)}: {reviewStatusLabel(review.status)}
                {review.repetitions !== null ? ` · ${review.repetitions} repeticiones` : ''}
                {review.note ? ` · «${review.note}»` : ''}
              </li>
            ))}
          </ul>
        </details>
      )}
      {isEditing ? (
        <form className="session-review-form" onSubmit={submit}>
          <label>
            Decisión
            <select
              required
              value={form.status}
              onChange={(event) => setForm((value) => ({ ...value, status: event.target.value }))}
            >
              <option value="" disabled>Seleccioná una decisión</option>
              {REVIEW_STATUSES.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label>
            Repeticiones que considerás realizadas (opcional)
            <input
              type="number"
              min="0"
              max={maxRepetitions}
              step="1"
              value={form.repetitions}
              onChange={(event) => setForm((value) => ({ ...value, repetitions: event.target.value }))}
            />
          </label>
          <label>
            Observación (opcional)
            <textarea
              maxLength={MAX_REVIEW_NOTE_LENGTH}
              rows="2"
              value={form.note}
              onChange={(event) => setForm((value) => ({ ...value, note: event.target.value }))}
            />
          </label>
          {error && <p className="form-message error-message" role="alert">{error}</p>}
          <div className="session-review-actions">
            <button type="submit" className="primary-button" disabled={isSaving}>{isSaving ? 'Guardando…' : 'Guardar revisión'}</button>
            <button type="button" className="delete-cancel-button" onClick={() => setIsEditing(false)} disabled={isSaving}>Cancelar</button>
          </div>
        </form>
      ) : (
        <button type="button" className="text-action session-review-open" onClick={startEditing}>
          {current ? 'Cambiar la revisión' : 'Revisar la sesión'}
        </button>
      )}
    </div>
  )
}

function formatReviewDate(value) {
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(value))
}
