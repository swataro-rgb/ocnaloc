import React, { useMemo, useState, useRef, useEffect, useCallback } from 'react'
import type { ScheduledActivity, Task } from '../../types'
import { dayColor, toDateStr, parseDate, addDays, WEEK_DAYS_SHORT } from '../../utils'
import './ProjectLegend.css'

const DEFAULT_H = 120
const MIN_H = 56
const MAX_H = 320

const DAY_W  = 28
const CELL_W = 26

interface Props {
  activities: ScheduledActivity[]
  tasks: Task[]
  selectedConsultant: string
  onGanttDayClick?: (date: Date) => void
}

interface TooltipState {
  ds: string
  x: number
  y: number
}

function buildDayRange(activities: ScheduledActivity[]): Date[] {
  if (activities.length === 0) return []
  const dates = activities.map(a => a.date).sort()
  const first = parseDate(dates[0])
  const last  = parseDate(dates[dates.length - 1])

  // Align start to Monday
  let start = addDays(first, -7)
  while (start.getDay() !== 1) start = addDays(start, -1)

  // Align end to Sunday
  let end = addDays(last, 14)
  while (end.getDay() !== 0) end = addDays(end, 1)

  const days: Date[] = []
  let d = new Date(start)
  while (d <= end) {
    days.push(new Date(d))
    d = addDays(d, 1)
  }
  return days
}

function computeTodayX(ganttDays: Date[]): number | null {
  if (ganttDays.length === 0) return null
  const todayStr = toDateStr(new Date())
  const idx = ganttDays.findIndex(d => toDateStr(d) === todayStr)
  return idx >= 0 ? idx * DAY_W + CELL_W / 2 : null
}

export default function ProjectLegend({ activities, tasks, selectedConsultant, onGanttDayClick }: Props) {
  const [height,  setHeight]  = useState(DEFAULT_H)
  const [hoverX,  setHoverX]  = useState<number | null>(null)
  const [tooltip, setTooltip] = useState<TooltipState | null>(null)
  const isDragging = useRef(false)
  const startY     = useRef(0)
  const startH     = useRef(DEFAULT_H)
  const scrollRef  = useRef<HTMLDivElement>(null)

  const showGantt = selectedConsultant !== 'todos'

  const hoursPerDay = useMemo(() => {
    const map: Record<string, number> = {}
    for (const a of activities) {
      map[a.date] = (map[a.date] ?? 0) + a.hours_scheduled
    }
    return map
  }, [activities])

  const dayProjects = useMemo(() => {
    const taskMap = new Map(tasks.map(t => [t.id, t]))
    const map: Record<string, Array<{ client: string; project: string; hours: number }>> = {}
    for (const a of activities) {
      const task = taskMap.get(a.task_id)
      if (!task) continue
      if (!map[a.date]) map[a.date] = []
      const existing = map[a.date].find(x => x.client === task.client && x.project === task.project)
      if (existing) existing.hours += a.hours_scheduled
      else map[a.date].push({ client: task.client, project: task.project, hours: a.hours_scheduled })
    }
    return map
  }, [activities, tasks])

  const ganttDays = useMemo(() => showGantt ? buildDayRange(activities) : [], [activities, showGantt])
  const todayX    = useMemo(() => computeTodayX(ganttDays), [ganttDays])
  const todayStr  = toDateStr(new Date())

  // Group all days (Mon–Sun) by week
  const ganttWeeks = useMemo(() => {
    const weeks: { days: Date[] }[] = []
    let cur: Date[] = []
    for (const d of ganttDays) {
      if (d.getDay() === 1 && cur.length > 0) {
        weeks.push({ days: cur })
        cur = []
      }
      cur.push(d)
    }
    if (cur.length > 0) weeks.push({ days: cur })
    return weeks
  }, [ganttDays])

  // Scroll to today on mount
  useEffect(() => {
    if (!showGantt || !scrollRef.current || todayX === null) return
    scrollRef.current.scrollLeft = Math.max(0, todayX - 140)
  }, [showGantt, todayX])

  // Resize
  function onHandleMouseDown(e: React.MouseEvent) {
    e.preventDefault()
    isDragging.current = true
    startY.current = e.clientY
    startH.current = height
  }
  useEffect(() => {
    function onMove(e: MouseEvent) {
      if (!isDragging.current) return
      const delta = startY.current - e.clientY
      setHeight(Math.max(MIN_H, Math.min(MAX_H, startH.current + delta)))
    }
    function onUp() { isDragging.current = false }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp) }
  }, [])

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const rect = scrollRef.current?.getBoundingClientRect()
    if (!rect) return
    setHoverX(e.clientX - rect.left + (scrollRef.current?.scrollLeft ?? 0))
  }, [])

  if (!showGantt || ganttDays.length === 0) return null

  const tooltipProjects = tooltip ? (dayProjects[tooltip.ds] ?? []) : []
  const tooltipHrs      = tooltip ? (hoursPerDay[tooltip.ds] ?? 0) : 0

  return (
    <div className="project-legend" style={{ height }}>
      <div className="project-legend-handle" onMouseDown={onHandleMouseDown} title="Arraste para redimensionar">
        <span className="project-legend-handle-grip" />
      </div>

      <div className="project-legend-inner">
        <div className="gantt-capacity">
          <div className="gantt-cap-header">
            <span className="gantt-capacity-label">Ocupação Diária — {selectedConsultant}</span>
            <div className="gantt-legend-row">
              <span className="gantt-legend-item"><span className="gantt-legend-swatch" style={{ background: '#A855F7' }} />&gt;8h</span>
              <span className="gantt-legend-item"><span className="gantt-legend-swatch" style={{ background: '#22C55E' }} />8h</span>
              <span className="gantt-legend-item"><span className="gantt-legend-swatch" style={{ background: '#F97316' }} />5–8h</span>
              <span className="gantt-legend-item"><span className="gantt-legend-swatch" style={{ background: '#EF4444' }} />&le;5h</span>
            </div>
          </div>

          <div
            className="gantt-scroll"
            ref={scrollRef}
            onMouseMove={handleMouseMove}
            onMouseLeave={() => { setHoverX(null); setTooltip(null) }}
          >
            <div className="gantt-content" style={{ width: ganttDays.length * DAY_W }}>

              {todayX !== null && (
                <div className="gantt-line gantt-line-today" style={{ left: todayX }} />
              )}
              {hoverX !== null && (
                <div className="gantt-line gantt-line-hover" style={{ left: hoverX }} />
              )}

              <div className="gantt-weeks">
                {ganttWeeks.map((week, wi) => (
                  <div key={wi} className="gantt-week">
                    <div className="gantt-week-days">
                      {week.days.map(day => {
                        const ds         = toDateStr(day)
                        const hrs        = hoursPerDay[ds] ?? 0
                        const isWeekend  = day.getDay() === 0 || day.getDay() === 6
                        const col        = hrs > 0
                          ? dayColor(hrs)
                          : isWeekend
                          ? 'rgba(255,255,255,.02)'
                          : 'rgba(255,255,255,.06)'
                        const isToday    = ds === todayStr

                        return (
                          <div key={ds} className="gantt-day-col">
                            <span className={`gantt-day-date${isWeekend ? ' weekend' : ''}`}>
                              {day.getDate()}/{day.getMonth() + 1}
                            </span>
                            <div
                              className={`gantt-day${isToday ? ' gantt-day-today' : ''}${isWeekend ? ' gantt-day-weekend' : ''}`}
                              style={{ background: col }}
                              onClick={() => !isWeekend && onGanttDayClick?.(day)}
                              onMouseEnter={e => {
                                if (hrs > 0) {
                                  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
                                  setTooltip({ ds, x: r.left + r.width / 2, y: r.top - 6 })
                                }
                              }}
                              onMouseLeave={() => setTooltip(null)}
                            >
                              {hrs > 0 && (
                                <span className="gantt-day-hours">{Math.round(hrs)}h</span>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>

            </div>
          </div>
        </div>
      </div>

      {/* Custom tooltip — fixed position, not clipped by scroll */}
      {tooltip && tooltipHrs > 0 && (
        <div
          className="gantt-day-tooltip"
          style={{ left: tooltip.x, top: tooltip.y }}
        >
          <div className="gantt-tooltip-total">{Math.round(tooltipHrs)}h total</div>
          {tooltipProjects.map(p => (
            <div key={p.client + p.project} className="gantt-tooltip-row">
              <span className="gantt-tooltip-name">{p.client} / {p.project}</span>
              <span className="gantt-tooltip-hrs">{Math.round(p.hours)}h</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
