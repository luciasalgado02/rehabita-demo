const argentinaDateTimeFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Buenos_Aires',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

export const pastAppointmentErrorMessage =
  'No podés programar una cita en una fecha u horario que ya pasó. Revisá la fecha y la hora seleccionadas.'

export function getArgentinaDateTime(date = new Date()) {
  const parts = argentinaDateTimeFormatter.formatToParts(date)
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    time: `${values.hour}:${values.minute}`,
  }
}

export function getNextArgentinaMinute(date = new Date()) {
  return getArgentinaDateTime(new Date(date.getTime() + 60_000))
}

export function isAppointmentStartInPast(date, time, now = getArgentinaDateTime()) {
  return date < now.date || (date === now.date && time <= now.time)
}
