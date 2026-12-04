export const DATE_PICKER_WEEKDAYS = [
  { label: 'Lu', full: 'Lunes' },
  { label: 'Ma', full: 'Martes' },
  { label: 'Mi', full: 'Miércoles' },
  { label: 'Ju', full: 'Jueves' },
  { label: 'Vi', full: 'Viernes' },
  { label: 'Sá', full: 'Sábado' },
  { label: 'Do', full: 'Domingo' },
]

export function parseDateKey(value) {
  if (typeof value !== 'string') return null
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const [, yearValue, monthValue, dayValue] = match
  const year = Number(yearValue)
  const month = Number(monthValue)
  const day = Number(dayValue)
  const date = new Date(year, month - 1, day, 12)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null
  return date
}

export function toDateKey(date) {
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function createMonthDate(year, monthIndex) {
  return new Date(year, monthIndex, 1, 12)
}

export function getMonthStart(date) {
  return createMonthDate(date.getFullYear(), date.getMonth())
}

export function getCalendarDays(month) {
  const firstDay = getMonthStart(month)
  const mondayOffset = (firstDay.getDay() + 6) % 7
  const gridStart = new Date(firstDay.getFullYear(), firstDay.getMonth(), 1 - mondayOffset, 12)
  return Array.from({ length: 42 }, (_, index) =>
    new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + index, 12)
  )
}

export function isDateBeforeMinimum(date, minimumDate) {
  return Boolean(minimumDate && toDateKey(date) < minimumDate)
}

export function formatDateKey(value) {
  const date = parseDateKey(value)
  if (!date) return ''
  return new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date)
}
