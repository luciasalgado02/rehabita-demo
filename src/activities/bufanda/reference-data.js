// Lecturas del video 07 (WhatsApp 2026-12-19 23.13.18, 8,99 s, ~30 fps, toma vertical). Se analizó
// en local con FFmpeg y no se subió nada; el archivo no forma parte del prototipo. Solo se miró la
// zona de la mano activa: no se procesaron los papeles del fondo. El recorte de referencia va de
// 6,50 a 8,10 s del original (1,60 s, quinta ida y vuelta). El MP4 recortado, el plan de prueba en
// JSON y las dos ilustraciones de estilo que nombra el prompt no vinieron con el pedido: el recorte
// se tomó del original y los datos del plan, del texto del prompt y del PDF.
// Las lecturas son estimaciones a ojo de cuánto del arco lleva recorrido la mano (0 = lado del
// pulgar del inicio, 1 = lado del meñique), en fotogramas a 15 fps recortados a la mano. La toma es
// oblicua y los pasos rápidos salen borrosos: no permite medir ángulos clínicos ni decidir el
// recorrido de un paciente. Sirven para dar forma a las curvas de la guía.
export const REFERENCE = {
  video: {
    duration: 8.99,
    fps: 30,
    cut: [6.5, 8.1],
    note: 'Cinco idas y vueltas completas y un último desplazamiento hacia el meñique que se corta antes del regreso y queda fuera del conteo. La otra mano sostiene el antebrazo justo antes de la muñeca. El audio no trae una consigna clara.',
    cycles: [
      { label: 'Vueltas 1 a 4', original: [0, 6.5], counted: true },
      { label: 'Quinta vuelta (recorte de referencia)', original: [6.5, 8.1], counted: true },
      { label: 'Última ida hacia el meñique, sin regreso', original: [8.1, 8.99], counted: false },
    ],
  },
  // Fotogramas de la ficha (PDF, página 2), en tiempos del original.
  pdfPoses: [
    { t: 6.6, label: 'Lado del pulgar' },
    { t: 6.93, label: 'Hacia el meñique' },
    { t: 7.17, label: 'Extremo cubital' },
    { t: 7.33, label: 'Pausa breve' },
    { t: 7.53, label: 'Hacia el pulgar' },
    { t: 7.93, label: 'Extremo radial' },
  ],
  // Avance del arco leído en el original: [segundo, avance 0..1].
  readings: [
    [6.5, 0], [6.6, 0], [6.667, 0.02], [6.733, 0.06], [6.8, 0.25], [6.867, 0.55], [6.933, 0.8],
    [7.0, 0.93], [7.067, 0.98], [7.133, 1], [7.2, 1], [7.267, 1], [7.333, 0.97], [7.4, 0.9],
    [7.467, 0.8], [7.533, 0.65], [7.6, 0.4], [7.667, 0.2], [7.733, 0.08], [7.8, 0.03], [7.867, 0],
    [8.1, 0],
  ],
  clips: {
    M: {
      // Ventanas en tiempo del recorte (original − 6,50 s), según la línea de tiempo de la ficha.
      window: [0, 1.6],
      originalWindow: [6.5, 8.1],
      out: [0.2, 0.6],
      hold: [0.6, 0.9],
      back: [0.9, 1.6],
      returnEnd: 1.3,
      // Curvas normalizadas (13 muestras de 0 a 1 de cada fase), sacadas de las lecturas.
      outCurve: [0, 0.022, 0.122, 0.221, 0.378, 0.535, 0.668, 0.801, 0.869, 0.937, 0.963, 0.989, 1],
      // El regreso incluye 0,3 s de estabilización: en el video la mano ya llega al lado del pulgar
      // cerca de los 0,45 s de 0,7 s (el regreso empieza un poco antes que en la ficha).
      backCurve: [0, 0.097, 0.237, 0.452, 0.666, 0.828, 0.925, 0.971, 1, 1, 1, 1, 1],
    },
  },
}
