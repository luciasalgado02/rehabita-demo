ALTER TABLE plan_exercises
  ADD COLUMN IF NOT EXISTS cognitive_enabled INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cognitive_intensity TEXT,
  ADD COLUMN IF NOT EXISTS cognitive_categories TEXT;
