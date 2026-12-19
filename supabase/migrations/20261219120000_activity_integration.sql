-- Integración de las actividades 3D (valle, jardín y muelle). Solo agrega columnas y una tabla:
-- no modifica ni borra datos existentes.

-- Intervalo entre repeticiones (segundos reales). NULL equivale a 0.
ALTER TABLE plan_exercises
  ADD COLUMN IF NOT EXISTS interval_seconds REAL;

-- Respuesta opcional del paciente al terminar, separada de lo que mostró la guía.
ALTER TABLE session_records
  ADD COLUMN IF NOT EXISTS patient_answer TEXT,
  ADD COLUMN IF NOT EXISTS patient_reported_repetitions INTEGER,
  ADD COLUMN IF NOT EXISTS patient_answered_at TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'session_records_patient_answer_check'
      AND conrelid = 'session_records'::regclass
  ) THEN
    ALTER TABLE session_records
      ADD CONSTRAINT session_records_patient_answer_check CHECK (
        (patient_answer IS NULL OR patient_answer IN ('todo', 'parte', 'nada', 'omitido'))
        AND (patient_reported_repetitions IS NULL OR patient_reported_repetitions >= 0)
      );
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'plan_exercises_interval_seconds_check'
      AND conrelid = 'plan_exercises'::regclass
  ) THEN
    ALTER TABLE plan_exercises
      ADD CONSTRAINT plan_exercises_interval_seconds_check CHECK (
        interval_seconds IS NULL OR (interval_seconds >= 0 AND interval_seconds <= 60)
      );
  END IF;
END;
$$;

-- Revisión profesional: cada decisión es una fila nueva (historial). La última es la vigente;
-- sin filas, la sesión queda «Pendiente de revisión». Nunca modifica session_records.
CREATE TABLE IF NOT EXISTS session_reviews (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES session_records(id) ON DELETE CASCADE,
  therapist_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('realizado', 'parcial', 'no_realizado')),
  repetitions INTEGER CHECK (repetitions IS NULL OR repetitions >= 0),
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS session_reviews_session_idx
  ON session_reviews(session_id, created_at);

-- Igual que las demás tablas: solo la API (rol del servidor) accede; nada desde el navegador.
ALTER TABLE session_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE session_reviews FROM anon, authenticated;
