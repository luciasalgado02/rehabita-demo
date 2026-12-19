// Curva suave de 0 a 1 con velocidad y aceleración nulas en los extremos.
// La comparten el movimiento secundario y los clips de las actividades.
export function smootherstep(x) {
  const t = Math.min(Math.max(x, 0), 1)
  return t * t * t * (t * (t * 6 - 15) + 10)
}
