export const guestAllowedExerciseIds = Object.freeze([
  'hombro-elevacion-hacia-adelante',
  'codo-flexoextension',
  'antebrazo-pronosupinacion',
  'mano-puños'
])

export function canGuestAccessExercise(exerciseId, allowedExerciseIds = guestAllowedExerciseIds) {
  return typeof exerciseId === 'string' && allowedExerciseIds.includes(exerciseId)
}
