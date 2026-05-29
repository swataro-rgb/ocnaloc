import React, { useMemo } from 'react'
import type { ScheduledActivity } from '../../types'
import { toDateStr, MONTH_NAMES_SHORT, startOfWeek, addDays } from '../../utils'
import './MiniCalendar.css'

interface Props {
  viewDate: Date
  onMonthChange: (d: Date) => void
  scheduledActivities: ScheduledActivity[]
  selectedDate: Date
  onDayClick: (d: Date) => void
  consultants: string[]
  selectedConsultant: string
}

interface WeekInfo {
  weekNum: number
  monday: Date
  workingDaysInMonth: number
  scheduledHours: number
}

function getISOWeek(d: Date): number {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  date.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7))
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1))
  return Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7)
}

function barColor(pct: number): string {
  if (pct > 1.0)   return '#A855F7'   // purple – overtime >8h/day
  if (pct >= 1.0)  return '#22C55E'   // green  – exactly 8h/day
  if (pct > 0.625) return '#F97316'   // orange – >5h to <8h
  return '#EF4444'                    // red    – ≤5h
}

export default function MiniCalendar({
  viewDate, onMonthChange, scheduledActivities, selectedDate, onDayClick,
  consultants, selectedConsultant,
}: Props) {
  const year  = viewDate.getFullYear()
  const month = viewDate.getMonth()

  const numConsultants = selectedConsultant === 'todos' ? Math.max(1, consultants.length) : 1

  const hoursPerDay = useMemo(() => {
    const map: Record<string, number> = {}
    for (const a of scheduledActivities) {
      map[a.date] = (map[a.date] ?? 0) + a.hours_scheduled
    }
    return map
  }, [scheduledActivities])

  const weeks = useMemo((): WeekInfo[] => {
    const firstDay = new Date(year, month, 1)
    const lastDay  = new Date(year, month + 1, 0)
    let cursor = startOfWeek(firstDay)
    const result: WeekInfo[] = []

    while (cursor <= lastDay) {
      const mon = new Date(cursor)
      let workingDays = 0
      let scheduled   = 0

      for (let i = 0; i < 7; i++) {
        const d         = addDays(mon, i)
        const isInMonth = d.getMonth() === month && d.getFullYear() === year
        const dow       = d.getDay()
        const isWeekday = dow >= 1 && dow <= 5

        if (isInMonth && isWeekday) workingDays++
        if (isInMonth) scheduled += hoursPerDay[toDateStr(d)] ?? 0
      }

      result.push({ weekNum: getISOWeek(mon), monday: mon, workingDaysInMonth: workingDays, scheduledHours: scheduled })
      cursor = addDays(cursor, 7)
    }

    return result
  }, [year, month, hoursPerDay])

  const selectedStr = toDateStr(selectedDate)

  return (
    <div className="mini-cal">
      <div className="mini-cal-header">
        <button className="mini-cal-nav" onClick={() => onMonthChange(new Date(year, month - 1, 1))}>‹</button>
        <span className="mini-cal-title">{MONTH_NAMES_SHORT[month]} {year}</span>
        <button className="mini-cal-nav" onClick={() => onMonthChange(new Date(year, month + 1, 1))}>›</button>
      </div>

      <div className="mini-cal-col-header">
        <span className="mini-cal-col-sem">SEM</span>
        <span className="mini-cal-col-bar">CAPACIDADE / PROGRAMADO</span>
      </div>

      <div className="mini-cal-weeks">
        {weeks.map(({ weekNum, monday, workingDaysInMonth, scheduledHours }) => {
          const capacity = workingDaysInMonth * 8 * numConsultants
          const pct      = capacity > 0 ? scheduledHours / capacity : 0
          const color    = barColor(pct)
          const sunStr   = toDateStr(addDays(monday, 6))
          const monStr   = toDateStr(monday)
          const isSelected = selectedStr >= monStr && selectedStr <= sunStr

          return (
            <div
              key={weekNum}
              className={`mini-cal-week-row${isSelected ? ' selected' : ''}`}
              onClick={() => onDayClick(monday)}
              title={`Semana ${weekNum}: ${Math.round(scheduledHours)}h programadas / ${capacity}h capacidade`}
            >
              <span className="mini-cal-week-num">S{weekNum}</span>
              <div className="mini-cal-bar-wrap">
                <div
                  className="mini-cal-bar-fill"
                  style={{ width: `${Math.min(100, pct * 100).toFixed(1)}%`, background: color }}
                />
                <span className="mini-cal-bar-label">
                  {Math.round(scheduledHours)}h / {capacity}h
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
