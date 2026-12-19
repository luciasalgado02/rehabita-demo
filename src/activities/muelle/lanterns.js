// Faroles del muelle: uno por vuelta asignada; con muchas vueltas, cada farol es un tramo
// (igual que en el prototipo). Lógica pura, sin Three.js.
export const MAX_INDIVIDUAL_LANTERNS = 16

export function lanternRangesFor(totalCycles) {
  const n = Math.min(totalCycles, MAX_INDIVIDUAL_LANTERNS)
  return Array.from({ length: n }, (_, j) => [Math.floor((j * totalCycles) / n), Math.floor(((j + 1) * totalCycles) / n)])
}

// Cuánto se encendió cada farol (0..1) con las vueltas terminadas.
export function lanternLevels(ranges, completed) {
  return ranges.map(([a, b]) => Math.min(Math.max(completed - a, 0), b - a) / (b - a))
}
