// Lecturas del video 06 (WhatsApp 2026-12-19 22.07.09, 6,30 s, 30 fps). Se analizó en local con
// FFmpeg y no se subió nada; el archivo no forma parte del prototipo. El recorte de referencia va
// de 2,90 a 5,40 s del original (2,50 s, segunda ida y vuelta, cámara ya cerca y estable).
// Las lecturas son estimaciones a ojo de cuánto del arco de la referencia lleva recorrido la mano
// (0 = palma hacia abajo del inicio, 1 = palma hacia arriba), en fotogramas a 15 fps recortados a
// la zona de la mano. La toma es oblicua, desde un costado: no permite medir ángulos clínicos ni
// decidir el recorrido de un paciente. Sirven para dar forma a las curvas de la guía.
export const REFERENCE = {
  video: {
    duration: 6.3,
    fps: 30,
    cut: [2.9, 5.4],
    note: 'Dos idas y vueltas completas (la primera termina cerca de 2,4 s) y una última subida hacia 5,7 s que queda sin regreso y fuera del conteo. El audio no trae una consigna clara.',
    cycles: [
      { label: 'Primera vuelta (la cámara se acerca)', original: [0.3, 2.4], counted: true },
      { label: 'Segunda vuelta (recorte de referencia)', original: [2.9, 5.4], counted: true },
      { label: 'Última ida sin regreso', original: [5.7, 6.3], counted: false },
    ],
  },
  // Fotogramas de la ficha (PDF, página 2), en tiempos del original.
  pdfPoses: [
    { t: 3.0, label: 'Palma hacia abajo' },
    { t: 3.4, label: 'Pulgar hacia arriba' },
    { t: 3.8, label: 'Palma hacia arriba' },
    { t: 4.37, label: 'Último instante de pausa' },
    { t: 4.63, label: 'Regreso de canto' },
    { t: 5.2, label: 'Palma hacia abajo (fin)' },
  ],
  // Avance del arco leído en el original: [segundo, avance 0..1].
  readings: [
    [2.9, 0], [3.033, 0], [3.1, 0.02], [3.167, 0.08], [3.233, 0.22], [3.3, 0.44], [3.367, 0.56],
    [3.433, 0.72], [3.5, 0.83], [3.567, 0.92], [3.633, 0.97], [3.7, 1], [4.3, 1], [4.367, 0.99],
    [4.433, 0.92], [4.5, 0.78], [4.567, 0.64], [4.633, 0.5], [4.7, 0.42], [4.767, 0.28], [4.833, 0.14],
    [4.9, 0.06], [4.967, 0.02], [5.033, 0], [5.4, 0],
  ],
  clips: {
    D: {
      // Ventanas en tiempo del recorte (original − 2,90 s), según la línea de tiempo de la ficha.
      window: [0, 2.5],
      originalWindow: [2.9, 5.4],
      out: [0.2, 0.8],
      hold: [0.8, 1.5],
      back: [1.5, 2.5],
      returnEnd: 2.1,
      // Pasos de canto observados en la lectura (recorte): un poco antes que en la ficha.
      cantoRead: [0.43, 1.73],
      // Curvas normalizadas (13 muestras de 0 a 1 de cada fase), sacadas de las lecturas.
      outCurve: [0, 0.065, 0.15, 0.275, 0.44, 0.53, 0.635, 0.75, 0.83, 0.9, 0.945, 0.98, 1],
      // El regreso incluye 0,4 s de estabilización: la palma llega abajo a los 0,6 s de 1,0 s.
      backCurve: [0, 0.185, 0.36, 0.52, 0.65, 0.825, 0.94, 0.985, 1, 1, 1, 1, 1],
    },
  },
}
