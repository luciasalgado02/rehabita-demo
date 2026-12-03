ALTER TABLE plans
  ADD COLUMN IF NOT EXISTS version_number INTEGER NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS plans_patient_version_idx
  ON plans(patient_id, version_number);
