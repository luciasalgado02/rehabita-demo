import { createPortal } from 'react-dom'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import {
  DATE_PICKER_WEEKDAYS,
  formatDateKey,
  getCalendarDays,
  getMonthStart,
  isDateBeforeMinimum,
  parseDateKey,
  toDateKey,
} from './datePickerUtils'
import './DatePicker.css'

function formatMonth(date) {
  return new Intl.DateTimeFormat('es-AR', {
    month: 'long',
    year: 'numeric',
  }).format(date)
}

function formatAccessibleDate(date) {
  return new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

export default function DatePicker({
  id,
  label,
  value,
  onChange,
  minDate,
  clearable = false,
  placeholder = 'dd/mm/aaaa',
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [visibleMonth, setVisibleMonth] = useState(() => getMonthStart(parseDateKey(value) || new Date()))
  const [position, setPosition] = useState(null)
  const [portalRoot, setPortalRoot] = useState(null)
  const triggerRef = useRef(null)
  const popoverRef = useRef(null)
  const selectedDate = useMemo(() => parseDateKey(value), [value])
  const selectedDateKey = selectedDate ? toDateKey(selectedDate) : ''
  const todayKey = toDateKey(new Date())
  const days = useMemo(() => getCalendarDays(visibleMonth), [visibleMonth])
  const minimumDate = parseDateKey(minDate)
  const minimumMonth = minimumDate ? getMonthStart(minimumDate) : null
  const canGoToPreviousMonth = !minimumMonth || visibleMonth.getTime() > minimumMonth.getTime()
  const formattedDate = formatDateKey(value)

  const openCalendar = () => {
    setPortalRoot(triggerRef.current?.closest('.workspace-shell') || document.body)
    setVisibleMonth(getMonthStart(selectedDate || new Date()))
    setPosition(null)
    setIsOpen(true)
  }

  const closeCalendar = (restoreFocus = false) => {
    setIsOpen(false)
    setPosition(null)
    setPortalRoot(null)
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true })
  }

  const selectDate = (date) => {
    if (isDateBeforeMinimum(date, minDate)) return
    onChange(toDateKey(date))
    closeCalendar(true)
  }

  const selectToday = () => {
    const today = new Date()
    if (isDateBeforeMinimum(today, minDate)) return
    onChange(toDateKey(today))
    closeCalendar(true)
  }

  const clearDate = () => {
    onChange('')
    closeCalendar(true)
  }

  useEffect(() => {
    if (!isOpen) return undefined

    const handlePointerDown = (event) => {
      const target = event.target
      if (target instanceof Node &&
        !triggerRef.current?.contains(target) &&
        !popoverRef.current?.contains(target)) {
        closeCalendar()
      }
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        closeCalendar(true)
      }
    }

    document.addEventListener('pointerdown', handlePointerDown, true)
    document.addEventListener('keydown', handleKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true)
      document.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    const popover = popoverRef.current
    const focusTarget = popover?.querySelector('.date-picker-day.is-selected:not(:disabled)') ||
      popover?.querySelector('.date-picker-day.is-today:not(:disabled)') ||
      popover?.querySelector('.date-picker-day:not(:disabled)')
    focusTarget?.focus({ preventScroll: true })
  }, [isOpen])

  useLayoutEffect(() => {
    if (!isOpen) return undefined

    const updatePosition = () => {
      const trigger = triggerRef.current
      const popover = popoverRef.current
      if (!trigger || !popover) return

      const triggerBounds = trigger.getBoundingClientRect()
      const popoverBounds = popover.getBoundingClientRect()
      const horizontalMargin = 12
      const gap = 8
      const maxLeft = Math.max(horizontalMargin, window.innerWidth - popoverBounds.width - horizontalMargin)
      const availableBelow = window.innerHeight - triggerBounds.bottom - horizontalMargin
      const availableAbove = triggerBounds.top - horizontalMargin
      const openAbove = popoverBounds.height > availableBelow && availableAbove > availableBelow
      let left = Math.min(Math.max(triggerBounds.left, horizontalMargin), maxLeft)
      let preferredTop = openAbove
        ? triggerBounds.top - popoverBounds.height - gap
        : triggerBounds.bottom + gap
      const dialog = trigger.closest('.agenda-dialog')
      if (dialog) {
        const dialogBounds = dialog.getBoundingClientRect()
        const availableRight = window.innerWidth - dialogBounds.right - horizontalMargin
        const availableLeft = dialogBounds.left - horizontalMargin
        if (availableRight >= popoverBounds.width + gap) {
          left = dialogBounds.right + gap
          preferredTop = triggerBounds.top
        } else if (availableLeft >= popoverBounds.width + gap) {
          left = dialogBounds.left - popoverBounds.width - gap
          preferredTop = triggerBounds.top
        }
      }
      const maxTop = Math.max(horizontalMargin, window.innerHeight - popoverBounds.height - horizontalMargin)
      const top = Math.min(Math.max(preferredTop, horizontalMargin), maxTop)
      setPosition((current) => current?.top === top && current?.left === left ? current : { top, left })
    }

    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [isOpen, visibleMonth])

  const changeMonth = (amount) => {
    setVisibleMonth((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1, 12))
  }

  return (
    <div className="date-picker">
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={`date-picker-trigger${formattedDate ? '' : ' is-empty'}`}
        aria-label={`${label}: ${formattedDate || 'sin fecha seleccionada'}. Abrir calendario.`}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={`${id}-calendar`}
        onClick={() => isOpen ? closeCalendar() : openCalendar()}
      >
        <span>{formattedDate || placeholder}</span>
        <CalendarDays aria-hidden="true" />
      </button>

      {isOpen && portalRoot && createPortal(
        <section
          ref={popoverRef}
          id={`${id}-calendar`}
          className="date-picker-popover"
          role="dialog"
          aria-label={`Elegir ${label.toLocaleLowerCase()}`}
          style={{
            top: position ? `${position.top}px` : '0px',
            left: position ? `${position.left}px` : '0px',
            visibility: position ? 'visible' : 'hidden',
          }}
        >
          <header className="date-picker-header">
            <button
              type="button"
              className="date-picker-month-button"
              aria-label="Mes anterior"
              disabled={!canGoToPreviousMonth}
              onClick={() => changeMonth(-1)}
            >
              <ChevronLeft aria-hidden="true" />
            </button>
            <h2 aria-live="polite">{formatMonth(visibleMonth)}</h2>
            <button
              type="button"
              className="date-picker-month-button"
              aria-label="Mes siguiente"
              onClick={() => changeMonth(1)}
            >
              <ChevronRight aria-hidden="true" />
            </button>
          </header>

          <div className="date-picker-weekdays" aria-hidden="true">
            {DATE_PICKER_WEEKDAYS.map(({ label: weekday }) => <span key={weekday}>{weekday}</span>)}
          </div>

          <div className="date-picker-days">
            {days.map((date) => {
              const dateValue = toDateKey(date)
              const isSelected = dateValue === selectedDateKey
              const isToday = dateValue === todayKey
              const isOutsideMonth = date.getMonth() !== visibleMonth.getMonth()
              const isDisabled = isDateBeforeMinimum(date, minDate)
              const className = [
                'date-picker-day',
                isSelected ? 'is-selected' : '',
                isToday ? 'is-today' : '',
                isOutsideMonth ? 'is-outside-month' : '',
              ].filter(Boolean).join(' ')
              return (
                <button
                  type="button"
                  key={dateValue}
                  className={className}
                  aria-label={formatAccessibleDate(date)}
                  aria-pressed={isSelected}
                  aria-current={isToday ? 'date' : undefined}
                  disabled={isDisabled}
                  onClick={() => selectDate(date)}
                >
                  {date.getDate()}
                </button>
              )
            })}
          </div>

          <footer className="date-picker-footer">
            {clearable && (
              <button type="button" onClick={clearDate}>Limpiar</button>
            )}
            <button
              type="button"
              className="date-picker-today"
              disabled={isDateBeforeMinimum(new Date(), minDate)}
              onClick={selectToday}
            >
              Hoy
            </button>
          </footer>
        </section>,
        portalRoot
      )}
    </div>
  )
}
