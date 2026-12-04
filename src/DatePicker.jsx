import { createPortal } from 'react-dom'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import {
  createMonthDate,
  DATE_PICKER_WEEKDAYS,
  formatDateKey,
  getCalendarDays,
  getMonthStart,
  isDateBeforeMinimum,
  parseDateKey,
  toDateKey,
} from './datePickerUtils'
import './DatePicker.css'

const MONTH_NAMES = Array.from({ length: 12 }, (_, monthIndex) =>
  new Intl.DateTimeFormat('es-AR', { month: 'long' }).format(new Date(2020, monthIndex, 1, 12))
)
const FIRST_AVAILABLE_YEAR = 1900
const YEARS_BEYOND_CURRENT = 100

function formatMonthAndYear(date) {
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
  showMonthYearSelectors = true,
  placeholder = 'dd/mm/aaaa',
}) {
  const [isOpen, setIsOpen] = useState(false)
  const [isYearListOpen, setIsYearListOpen] = useState(false)
  const [visibleMonth, setVisibleMonth] = useState(() => getMonthStart(parseDateKey(value) || new Date()))
  const [position, setPosition] = useState(null)
  const [portalRoot, setPortalRoot] = useState(null)
  const triggerRef = useRef(null)
  const popoverRef = useRef(null)
  const yearButtonRef = useRef(null)
  const yearListRef = useRef(null)
  const selectedDate = useMemo(() => parseDateKey(value), [value])
  const selectedDateKey = selectedDate ? toDateKey(selectedDate) : ''
  const todayKey = toDateKey(new Date())
  const days = useMemo(() => getCalendarDays(visibleMonth), [visibleMonth])
  const minimumDate = parseDateKey(minDate)
  const minimumMonth = minimumDate ? getMonthStart(minimumDate) : null
  const minimumYear = minimumDate?.getFullYear() ?? null
  const minimumMonthIndex = minimumDate?.getMonth() ?? null
  const visibleYear = visibleMonth.getFullYear()
  const isYearListVisible = showMonthYearSelectors && isYearListOpen
  const firstYear = Math.min(FIRST_AVAILABLE_YEAR, visibleYear)
  const lastYear = Math.max(
    new Date().getFullYear() + YEARS_BEYOND_CURRENT,
    visibleYear,
    minimumYear ?? visibleYear
  )
  const yearOptions = Array.from({ length: lastYear - firstYear + 1 }, (_, index) => firstYear + index)
  const focusYear = yearOptions.find((year) => year === visibleYear && (minimumYear === null || year >= minimumYear)) ??
    yearOptions.find((year) => minimumYear === null || year >= minimumYear)
  const canGoToPreviousMonth = !minimumMonth || visibleMonth.getTime() > minimumMonth.getTime()
  const formattedDate = formatDateKey(value)
  const isYearUnavailable = (year) => minimumYear !== null && year < minimumYear
  const isMonthUnavailable = (monthIndex) =>
    minimumYear !== null &&
    visibleYear === minimumYear &&
    monthIndex < minimumMonthIndex

  const openCalendar = () => {
    setPortalRoot(triggerRef.current?.closest('.workspace-shell') || document.body)
    setVisibleMonth(getMonthStart(selectedDate || new Date()))
    setIsYearListOpen(false)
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

  const selectYear = (year) => {
    if (isYearUnavailable(year)) return
    setVisibleMonth(createMonthDate(year, visibleMonth.getMonth()))
    setIsYearListOpen(false)
    yearButtonRef.current?.focus({ preventScroll: true })
  }

  const selectMonth = (event) => {
    const monthIndex = Number(event.target.value)
    if (isMonthUnavailable(monthIndex)) return
    setVisibleMonth(createMonthDate(visibleYear, monthIndex))
  }

  const handleYearOptionKeyDown = (event, year) => {
    const selectableYears = yearOptions.filter((optionYear) => !isYearUnavailable(optionYear))
    const currentIndex = selectableYears.indexOf(year)
    let nextIndex

    if (event.key === 'ArrowDown') nextIndex = Math.min(currentIndex + 1, selectableYears.length - 1)
    else if (event.key === 'ArrowUp') nextIndex = Math.max(currentIndex - 1, 0)
    else if (event.key === 'Home') nextIndex = 0
    else if (event.key === 'End') nextIndex = selectableYears.length - 1
    else return

    event.preventDefault()
    const nextYear = selectableYears[nextIndex]
    yearListRef.current?.querySelector(`[data-year="${nextYear}"]`)?.focus()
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
    if (!isYearListVisible) return
    const selectedOption = yearListRef.current?.querySelector('[aria-selected="true"]')
    selectedOption?.scrollIntoView({ block: 'center' })
    const focusTarget = selectedOption && !selectedOption.disabled
      ? selectedOption
      : yearListRef.current?.querySelector('button:not(:disabled)')
    focusTarget?.focus({ preventScroll: true })
  }, [isYearListVisible, minimumYear, visibleYear])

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
  }, [isOpen, isYearListVisible, visibleMonth])

  const changeMonth = (amount) => {
    setVisibleMonth((current) => createMonthDate(current.getFullYear(), current.getMonth() + amount))
    setIsYearListOpen(false)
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
            <h2
              className={`date-picker-heading${showMonthYearSelectors ? '' : ' is-static'}`}
              aria-live="polite"
            >
              {showMonthYearSelectors ? (
                <>
                  <span className="date-picker-month-select-wrap">
                    <select
                      className="date-picker-month-select"
                      aria-label="Seleccionar mes"
                      value={visibleMonth.getMonth()}
                      onChange={selectMonth}
                    >
                      {MONTH_NAMES.map((month, monthIndex) => (
                        <option key={month} value={monthIndex} disabled={isMonthUnavailable(monthIndex)}>
                          {month}
                        </option>
                      ))}
                    </select>
                    <ChevronDown aria-hidden="true" />
                  </span>
                  <button
                    ref={yearButtonRef}
                    type="button"
                    className={`date-picker-year-button${isYearListOpen ? ' is-active' : ''}`}
                    aria-label={`Elegir año ${visibleYear}`}
                    aria-haspopup="listbox"
                    aria-expanded={isYearListOpen}
                    aria-controls={isYearListOpen ? `${id}-years` : undefined}
                    onClick={() => setIsYearListOpen((open) => !open)}
                  >
                    {visibleYear}
                    <ChevronDown aria-hidden="true" />
                  </button>
                </>
              ) : (
                <span className="date-picker-static-title">{formatMonthAndYear(visibleMonth)}</span>
              )}
            </h2>
            <button
              type="button"
              className="date-picker-month-button"
              aria-label="Mes siguiente"
              onClick={() => changeMonth(1)}
            >
              <ChevronRight aria-hidden="true" />
            </button>
          </header>

          {isYearListVisible ? (
            <div
              ref={yearListRef}
              id={`${id}-years`}
              className="date-picker-year-options"
              role="listbox"
              aria-label="Años disponibles"
              onKeyDown={(event) => {
                const year = Number(event.target.dataset.year)
                if (Number.isInteger(year)) handleYearOptionKeyDown(event, year)
              }}
            >
              {yearOptions.map((year) => {
                const isSelected = year === visibleYear
                const isDisabled = isYearUnavailable(year)
                return (
                  <button
                    type="button"
                    role="option"
                    key={year}
                    data-year={year}
                    className={`date-picker-year-option${isSelected ? ' is-selected' : ''}`}
                    aria-selected={isSelected}
                    disabled={isDisabled}
                    tabIndex={year === focusYear ? 0 : -1}
                    onClick={() => selectYear(year)}
                  >
                    {year}
                  </button>
                )
              })}
            </div>
          ) : (
            <>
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
            </>
          )}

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
