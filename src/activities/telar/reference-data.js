// Referencias de la actividad 09 (ficha «El telar del sol», PDF de 5 páginas, y el video original de
// 10,60 s). Solo tiempos para comparar en el panel de la terapista: no se deducen fuerza, ángulos,
// velocidad recomendada ni cantidad de ejercicios a partir de estas imágenes, y nada de esto entra en
// una prescripción. El video no forma parte del prototipo: se elige desde la computadora y se ve solo
// en el navegador.
export const REFERENCE = {
  video: { file: 'video original (464 × 832, 30 cuadros por segundo)', duration: 10.6, fps: 30 },
  // Momento de contacto de cada pareja según la ficha (desde cuándo se ve el acercamiento). En el video
  // no hay una apertura final después del meñique.
  contacts: {
    indice: { from: 4.1, contact: 5.5, frame: 165 },
    medio: { from: 6.8, contact: 7.77, frame: 233 },
    anular: { from: 7.97, contact: 8.8, frame: 264 },
    menique: { from: 9.03, contact: 9.97, frame: 299 },
  },
}
