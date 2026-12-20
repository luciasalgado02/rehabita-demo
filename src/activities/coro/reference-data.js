// Lecturas del video 08 (WhatsApp 2026-12-20 00.58.48, 7,93 s, ~30 fps, sin audio). Se analizó en
// local con FFmpeg y no se subió nada; el archivo no forma parte del prototipo. Solo se miró la
// posición del antebrazo activo: no se procesaron el rostro ni el consultorio.
// La vuelta de referencia va de 3,00 a 6,20 s del original (3,20 s): la central, la única completa.
// El video empieza con una flexión ya iniciada y termina con otra subida sin regreso: esos dos
// tramos quedan fuera del bucle y del conteo.
// El MP4 recortado, las tres ilustraciones del avatar, el plan de prueba en JSON y la melodía WAV
// que nombra el prompt no vinieron con el pedido: el recorte se tomó del original, los tiempos y el
// plan de prueba, del texto del prompt y del PDF, y la melodía se compuso para el prototipo.
// Las lecturas son estimaciones a ojo, en los diez fotogramas de la ficha, de cuánto del arco lleva
// recorrido el antebrazo (0 = mano junto al muslo, 1 = mano cerca del hombro). La toma es oblicua y
// corta las piernas: no permite medir ángulos clínicos ni decidir el recorrido de un paciente.
// Sirven para dar forma a las curvas de la guía.
export const REFERENCE = {
  video: {
    duration: 7.93,
    fps: 30,
    cut: [3.0, 6.2],
    note: 'Una flexión ya iniciada al comienzo (con su descenso), la vuelta central completa y una última subida sin regreso. Persona de pie, cuerpo algo oblicuo, piernas cortadas.',
    cycles: [
      { label: 'Descenso de una flexión ya iniciada', original: [0, 3.0], counted: false },
      { label: 'Vuelta central (recorte de referencia)', original: [3.0, 6.2], counted: true },
      { label: 'Última subida, sin regreso', original: [6.2, 7.93], counted: false },
    ],
  },
  // Fotogramas de la ficha (PDF, página 2), en tiempos del original.
  pdfPoses: [
    { t: 3.07, label: 'Inicio' },
    { t: 3.4, label: 'Subida' },
    { t: 3.67, label: 'Paso intermedio' },
    { t: 3.9, label: 'Acercamiento' },
    { t: 4.23, label: 'Flexión' },
    { t: 5.0, label: 'Fin de la pausa' },
    { t: 5.37, label: 'Descenso' },
    { t: 5.53, label: 'Paso intermedio' },
    { t: 5.7, label: 'Hacia el muslo' },
    { t: 6.1, label: 'Regreso' },
  ],
  // Avance del arco leído en el original: [segundo, avance 0..1].
  readings: [
    [3.0, 0], [3.07, 0], [3.4, 0.21], [3.67, 0.6], [3.9, 0.85], [4.2, 1], [5.0, 1], [5.37, 0.75],
    [5.53, 0.59], [5.7, 0.23], [5.9, 0.03], [6.1, 0], [6.2, 0],
  ],
  clips: {
    C: {
      // Ventanas en tiempo del recorte (original − 3,00 s), según la línea de tiempo de la ficha.
      window: [0, 3.2],
      originalWindow: [3.0, 6.2],
      out: [0.2, 1.2],
      hold: [1.2, 2.0],
      back: [2.0, 3.2],
      returnEnd: 2.9,
      // Puntos [avance de la fase, avance del arco] leídos en los fotogramas de la ficha.
      outKeys: [[0, 0], [0.2, 0.21], [0.47, 0.6], [0.7, 0.85], [1, 1]],
      // El regreso incluye 0,3 s de estabilización (de 0,75 a 1 del regreso).
      backKeys: [[0, 0], [0.308, 0.25], [0.442, 0.41], [0.583, 0.77], [0.75, 0.97], [0.917, 1], [1, 1]],
    },
  },
}
