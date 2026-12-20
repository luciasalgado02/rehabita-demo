-- Reordenamiento del catálogo de ejercicios:
--   · Flexoextensión pasa de Muñeca a Codo: muneca-flexoextension → codo-flexoextension.
--   · Supinación y Pronación se unen en Pronosupinación: antebrazo-supinacion y
--     antebrazo-pronacion → antebrazo-pronosupinacion.
-- Los planes (con su configuración) y el historial de sesiones pasan al id nuevo. Si un mismo
-- plan tenía Supinación y Pronación, queda la fila de Supinación con su configuración.
-- Es idempotente: volver a ejecutarla no cambia nada. Mismo criterio que server/db.js.

BEGIN;

UPDATE plan_exercises SET exercise_id = 'codo-flexoextension'
  WHERE exercise_id = 'muneca-flexoextension';
UPDATE session_records SET exercise_id = 'codo-flexoextension'
  WHERE exercise_id = 'muneca-flexoextension';

DELETE FROM plan_exercises
  WHERE exercise_id = 'antebrazo-pronacion'
    AND plan_id IN (SELECT plan_id FROM plan_exercises WHERE exercise_id = 'antebrazo-supinacion');
DELETE FROM plan_exercises
  WHERE exercise_id IN ('antebrazo-supinacion', 'antebrazo-pronacion')
    AND plan_id IN (SELECT plan_id FROM plan_exercises WHERE exercise_id = 'antebrazo-pronosupinacion');
UPDATE plan_exercises SET exercise_id = 'antebrazo-pronosupinacion'
  WHERE exercise_id IN ('antebrazo-supinacion', 'antebrazo-pronacion');
UPDATE session_records SET exercise_id = 'antebrazo-pronosupinacion'
  WHERE exercise_id IN ('antebrazo-supinacion', 'antebrazo-pronacion');

COMMIT;
