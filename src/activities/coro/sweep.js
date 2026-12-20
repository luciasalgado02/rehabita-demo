// Barrido lineal del clip RecorridoCodo: flexión del codo de 5° a 145° en 2,80 s (50° por segundo).
// La web busca en este clip el instante de cualquier flexión θ del recorrido acordado. Sin Three.js.
export const SWEEP = { from: 5, to: 145, duration: 2.8 }

export function sweepTimeFor(theta) {
  const k = (theta - SWEEP.from) / (SWEEP.to - SWEEP.from)
  return Math.min(Math.max(k, 0), 1) * SWEEP.duration
}
