// Lecturas del video 05 (WhatsApp 2026-12-19 22.00.05, 6,68 s, 30 fps). Se analizó en local con
// FFmpeg y no se subió nada. El recorte de referencia va de 2,00 a 6,00 s del original.
// Las lecturas son estimaciones a ojo de la apertura de la mano (0 = puño, 1 = mano abierta) en los
// fotogramas a 30 fps: la toma es oblicua, se pierden puntas por el margen y no permite medir
// ángulos clínicos. Sirven para dar forma a las curvas de apertura y cierre.
export const REFERENCE = {
  video: {
    duration: 6.68,
    fps: 30,
    cut: [2.0, 6.0],
    note: 'Al inicio el puño ya está cerrado. Se escucha «cierro y abro».',
  },
  // Momentos del PDF (tiempos del original).
  pdfPoses: [
    { t: 2.4, label: 'Puño' },
    { t: 2.73, label: 'Se afloja' },
    { t: 2.83, label: 'Pulgar libre' },
    { t: 2.93, label: 'Extensión' },
    { t: 3.5, label: 'Mano abierta' },
    { t: 4.4, label: 'Fin de la pausa' },
    { t: 4.63, label: 'Primera curva' },
    { t: 4.93, label: 'Dedos flexionados' },
    { t: 5.23, label: 'Casi cerrada' },
    { t: 5.67, label: 'Puño final' },
  ],
  // Apertura de la mano leída en el original: [segundo, apertura 0..1].
  readings: [
    [2.4, 0], [2.7, 0], [2.77, 0.03], [2.8, 0.08], [2.83, 0.18], [2.87, 0.35], [2.9, 0.55],
    [2.93, 0.72], [2.97, 0.85], [3.0, 0.92], [3.03, 0.96], [3.07, 0.98], [3.1, 1], [3.5, 1],
    [4.4, 1], [4.5, 0.98], [4.57, 0.95], [4.6, 0.9], [4.63, 0.85], [4.67, 0.8], [4.7, 0.7],
    [4.73, 0.6], [4.77, 0.45], [4.8, 0.35], [4.83, 0.25], [4.87, 0.2], [4.9, 0.15], [5.0, 0.1],
    [5.17, 0.05], [5.35, 0.02], [5.5, 0], [6.0, 0],
  ],
  clips: {
    P: {
      // Ventanas en tiempo del recorte (original − 2,00 s).
      window: [0, 4],
      originalWindow: [2.0, 6.0],
      out: [0.7, 1.1],
      hold: [1.1, 2.4],
      back: [2.4, 4.0],
      closeEnd: 3.5,
      // Curvas normalizadas (13 muestras de 0 a 1 de cada fase), sacadas de las lecturas.
      outCurve: [0, 0.015, 0.03, 0.08, 0.18, 0.35, 0.55, 0.72, 0.85, 0.92, 0.96, 0.98, 1],
      // El regreso incluye 0,5 s de estabilización: el puño queda formado a los 1,1 s de los 1,6.
      backCurve: [0, 0.035, 0.2, 0.65, 0.87, 0.92, 0.955, 0.977, 0.995, 1, 1, 1, 1],
    },
  },
}
