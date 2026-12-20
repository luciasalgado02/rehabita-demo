export const exerciseCategories = [
  {
    id: 'hombro',
    title: 'Hombro',
    items: [
      { id: 'hombro-elevacion-hacia-adelante', name: 'Elevación hacia adelante' },
      { id: 'hombro-elevacion-laterales', name: 'Elevación hacia los laterales' },
      { id: 'hombro-rotacion-interna', name: 'Rotación interna' },
      { id: 'hombro-rotacion-externa', name: 'Rotación externa' },
      { id: 'hombro-extension', name: 'Extensión' }
    ]
  },
  {
    id: 'codo',
    title: 'Codo',
    items: [
      { id: 'codo-flexoextension', name: 'Flexoextensión' }
    ]
  },
  {
    id: 'antebrazo',
    title: 'Antebrazo',
    items: [
      { id: 'antebrazo-pronosupinacion', name: 'Pronosupinación' }
    ]
  },
  {
    id: 'muneca',
    title: 'Muñeca',
    items: [
      { id: 'muneca-desviaciones', name: 'Desviaciones' }
    ]
  },
  {
    id: 'mano',
    title: 'Mano',
    items: [
      { id: 'mano-puños', name: 'Puños' },
      { id: 'mano-disociacion-digital', name: 'Disociación digital' },
      { id: 'mano-prensiones', name: 'Prensiones' }
    ]
  },
  { id: 'ejercicios-globales', title: 'Ejercicios globales', items: [] }
]

export const exercisesById = new Map(
  exerciseCategories.flatMap((category) => category.items.map((exercise) => [exercise.id, exercise]))
)

// Ids que se renombraron al reordenar el catálogo (19/12/2026). La migración de la base los
// pasa a los nuevos; si un plan tiene Supinación y Pronación, queda la configuración de Supinación.
export const renamedExerciseIds = Object.freeze({
  'muneca-flexoextension': 'codo-flexoextension',
  'antebrazo-supinacion': 'antebrazo-pronosupinacion',
  'antebrazo-pronacion': 'antebrazo-pronosupinacion'
})
