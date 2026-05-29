import React, { useRef, useEffect, useCallback, useState } from 'react'
import { useDrop, useDrag, useDragLayer } from 'react-dnd'
import { getEmptyImage } from 'react-dnd-html5-backend'
import type { Task, ScheduledActivity, ViewMode } from '../../types'
import {
  addDays, startOfWeek, toDateStr, formatHour, formatDateBR, isSameDay,
  projectColor, dayColor, WEEK_DAYS_SHORT, MONTH_NAMES, MONTH_NAMES_SHORT,
  parseDate,
} from '../../utils'
import './WeeklyCalendar.css'

// Shared drag hover state — written by DayColumn.hover, read by CalDragLayer
let _dragHover: { date: Date | null; hour: number | null } = { date: null, hour: null }

const DEFAULT_HOUR_H = 60
const MIN_HOUR_H = 30
const MAX_HOUR_H = 120
const ZOOM_STEP = 15
const HOURS = Array.from({ length: 24 }, (_, i) => i)

interface Props {
  viewMode: ViewMode
  currentDate: Date
  onDateChange: (d: Date) => void
  onViewChange: (v: ViewMode) => void
  tasks: Task[]
  activities: ScheduledActivity[]
  onDropTask: (task: Task, date: Date, hour: number) => void
  onMoveActivity: (activity: ScheduledActivity, date: Date, hour: number) => void
  onDoubleClickActivity: (activity: ScheduledActivity) => void
  onShiftClickActivity: (activity: ScheduledActivity) => void
  onRemoveActivity: (activity: ScheduledActivity) => void
  onFreezeActivity?: (activity: ScheduledActivity) => void
  onFreezeDay?: (date: Date, frozen: boolean) => void
  selectedDays?: Set<string>
  onToggleDaySelection?: (date: Date) => void
  highlightedActivityId: number | null
  highlightedProject: { client: string; project: string } | null
}

export default function WeeklyCalendar({
  viewMode, currentDate, onDateChange, onViewChange,
  tasks, activities,
  onDropTask, onMoveActivity, onDoubleClickActivity, onShiftClickActivity,
  onRemoveActivity, onFreezeActivity, onFreezeDay,
  selectedDays, onToggleDaySelection,
  highlightedActivityId, highlightedProject,
}: Props) {
  const bodyRef = useRef<HTMLDivElement>(null)
  const [hourH, setHourH] = useState(DEFAULT_HOUR_H)

  useEffect(() => {
    if (bodyRef.current && (viewMode === 'day' || viewMode === 'week')) {
      bodyRef.current.scrollTop = 8 * hourH - 20
    }
  }, [viewMode, hourH])

  const taskMap = new Map(tasks.map(t => [t.id, t]))

  function navigate(delta: number) {
    const d = new Date(currentDate)
    if (viewMode === 'day')   d.setDate(d.getDate() + delta)
    if (viewMode === 'week')  d.setDate(d.getDate() + delta * 7)
    if (viewMode === 'month') d.setMonth(d.getMonth() + delta)
    if (viewMode === 'year')  d.setFullYear(d.getFullYear() + delta)
    onDateChange(d)
  }

  function goToday() { onDateChange(new Date()) }

  function periodLabel() {
    if (viewMode === 'day') {
      return currentDate.toLocaleDateString('pt-BR', { weekday:'long', day:'2-digit', month:'long', year:'numeric' })
    }
    if (viewMode === 'week') {
      const ws = startOfWeek(currentDate)
      const we = addDays(ws, 6)
      const opts: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short' }
      return `${ws.toLocaleDateString('pt-BR', opts)} – ${we.toLocaleDateString('pt-BR', { ...opts, year:'numeric' })}`
    }
    if (viewMode === 'month') {
      return `${MONTH_NAMES[currentDate.getMonth()]} ${currentDate.getFullYear()}`
    }
    return String(currentDate.getFullYear())
  }

  return (
    <div className="cal-wrap">
      <div className="cal-controls">
        <div className="cal-nav">
          <button className="cal-nav-btn" onClick={() => navigate(-1)}>‹</button>
          <span className="cal-period">{periodLabel()}</span>
          <button className="cal-nav-btn" onClick={() => navigate(1)}>›</button>
        </div>

        <button className="cal-today-btn" onClick={goToday}>Hoje</button>

        <div className="cal-view-btns">
          {(['day','week','month','year'] as ViewMode[]).map(v => (
            <button
              key={v}
              className={`cal-view-btn ${viewMode === v ? 'active' : ''}`}
              onClick={() => onViewChange(v)}
            >
              {{ day:'Dia', week:'Semana', month:'Mês', year:'Ano' }[v]}
            </button>
          ))}
        </div>

        {(viewMode === 'day' || viewMode === 'week') && (
          <div className="cal-zoom-btns">
            <button
              className="cal-zoom-btn"
              onClick={() => setHourH(h => Math.max(MIN_HOUR_H, h - ZOOM_STEP))}
              disabled={hourH <= MIN_HOUR_H}
              title="Diminuir zoom"
            >−</button>
            <span className="cal-zoom-label">{Math.round(hourH / DEFAULT_HOUR_H * 100)}%</span>
            <button
              className="cal-zoom-btn"
              onClick={() => setHourH(h => Math.min(MAX_HOUR_H, h + ZOOM_STEP))}
              disabled={hourH >= MAX_HOUR_H}
              title="Aumentar zoom"
            >+</button>
          </div>
        )}
      </div>

      {(viewMode === 'day' || viewMode === 'week') && (
        <HourlyView
          viewMode={viewMode}
          currentDate={currentDate}
          taskMap={taskMap}
          activities={activities}
          hourH={hourH}
          onDropTask={onDropTask}
          onMoveActivity={onMoveActivity}
          onDoubleClickActivity={onDoubleClickActivity}
          onShiftClickActivity={onShiftClickActivity}
          onRemoveActivity={onRemoveActivity}
          onFreezeActivity={onFreezeActivity}
          onFreezeDay={onFreezeDay}
          selectedDays={selectedDays}
          onToggleDaySelection={onToggleDaySelection}
          highlightedActivityId={highlightedActivityId}
          highlightedProject={highlightedProject}
          bodyRef={bodyRef}
        />
      )}
      {viewMode === 'month' && (
        <MonthView
          currentDate={currentDate}
          taskMap={taskMap}
          activities={activities}
          onDropTask={onDropTask}
          onDayClick={onDateChange}
          onViewChange={onViewChange}
        />
      )}
      {viewMode === 'year' && (
        <YearView
          currentDate={currentDate}
          activities={activities}
          onMonthClick={(d) => { onDateChange(d); onViewChange('month') }}
        />
      )}
    </div>
  )
}

/* ── Hourly view (day / week) ────────────────────────────────── */
interface HourlyProps {
  viewMode: 'day' | 'week'
  currentDate: Date
  taskMap: Map<string, Task>
  activities: ScheduledActivity[]
  hourH: number
  onDropTask: (task: Task, date: Date, hour: number) => void
  onMoveActivity: (activity: ScheduledActivity, date: Date, hour: number) => void
  onDoubleClickActivity: (activity: ScheduledActivity) => void
  onShiftClickActivity: (activity: ScheduledActivity) => void
  onRemoveActivity: (activity: ScheduledActivity) => void
  onFreezeActivity?: (activity: ScheduledActivity) => void
  onFreezeDay?: (date: Date, frozen: boolean) => void
  selectedDays?: Set<string>
  onToggleDaySelection?: (date: Date) => void
  highlightedActivityId: number | null
  highlightedProject: { client: string; project: string } | null
  bodyRef: React.RefObject<HTMLDivElement>
}

function HourlyView({
  viewMode, currentDate, taskMap, activities, hourH,
  onDropTask, onMoveActivity, onDoubleClickActivity, onShiftClickActivity,
  onRemoveActivity, onFreezeActivity, onFreezeDay,
  selectedDays, onToggleDaySelection,
  highlightedActivityId, highlightedProject, bodyRef,
}: HourlyProps) {
  const days = viewMode === 'day'
    ? [new Date(currentDate)]
    : Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(currentDate), i))

  const today = new Date()
  const hasHighlight = highlightedActivityId !== null || highlightedProject !== null

  // A day is frozen when it has activities and all of them are frozen
  const actsByDate: Record<string, ScheduledActivity[]> = {}
  for (const a of activities) {
    actsByDate[a.date] = actsByDate[a.date] ?? []
    actsByDate[a.date].push(a)
  }
  const frozenDaySet = new Set<string>()
  for (const [d, acts] of Object.entries(actsByDate)) {
    if (acts.length > 0 && acts.every(a => Boolean(a.frozen))) frozenDaySet.add(d)
  }

  return (
    <div className="cal-hourly">
      <CalDragLayer taskMap={taskMap} hourH={hourH} />
      <div className="cal-hourly-header">
        <div className="cal-time-gutter" />
        {days.map((day, i) => {
          const isToday      = isSameDay(day, today)
          const isDayFrozen  = frozenDaySet.has(toDateStr(day))
          const isDaySelected = selectedDays?.has(toDateStr(day)) ?? false
          return (
            <div
              key={i}
              className={`cal-day-header ${isToday ? 'today' : ''} ${isDayFrozen ? 'frozen' : ''} ${isDaySelected ? 'selected' : ''}`}
              onClick={() => onToggleDaySelection?.(day)}
              title={isDaySelected ? 'Clique para desselecionar' : 'Clique para selecionar'}
              style={{ cursor: onToggleDaySelection ? 'pointer' : undefined }}
            >
              <span className="cal-day-dow">{WEEK_DAYS_SHORT[(day.getDay() + 6) % 7]}</span>
              <span className="cal-day-num">{day.getDate()}/{String(day.getMonth()+1).padStart(2,'0')}</span>
              {isDayFrozen && <span className="cal-day-lock-badge" title="Dia congelado">🔒</span>}
              {onFreezeDay && !isDayFrozen && (
                <button
                  className="cal-day-freeze-btn"
                  onClick={e => { e.stopPropagation(); onFreezeDay(day, true) }}
                  title="Congelar dia"
                >🔒</button>
              )}
              {onFreezeDay && isDayFrozen && (
                <button
                  className="cal-day-freeze-btn active"
                  onClick={e => { e.stopPropagation(); onFreezeDay(day, false) }}
                  title="Descongelar dia"
                >🔓</button>
              )}
            </div>
          )
        })}
      </div>

      <div className="cal-hourly-body" ref={bodyRef}>
        <div className="cal-time-col">
          {HOURS.map(h => {
            const isBusiness = h >= 8 && h < 18
            return (
              <div
                key={h}
                className={`cal-time-slot${h === 12 ? ' cal-time-slot--lunch' : ''}${isBusiness ? ' cal-time-slot--business' : ''}`}
                style={{ height: hourH }}
              >
                {formatHour(h)}
                {h === 12 && <span className="cal-lunch-tag">almoço</span>}
              </div>
            )
          })}
        </div>

        {days.map((day, di) => {
          const dayActivities  = activities.filter(a => a.date === toDateStr(day))
          const isDayFrozen    = frozenDaySet.has(toDateStr(day))
          const isDaySelected  = selectedDays?.has(toDateStr(day)) ?? false
          return (
            <DayColumn
              key={di}
              date={day}
              activities={dayActivities}
              taskMap={taskMap}
              hourH={hourH}
              onDropTask={onDropTask}
              onMoveActivity={onMoveActivity}
              onDoubleClickActivity={onDoubleClickActivity}
              onShiftClickActivity={onShiftClickActivity}
              onRemoveActivity={onRemoveActivity}
              onFreezeActivity={onFreezeActivity}
              dayIsFrozen={isDayFrozen}
              dayIsSelected={isDaySelected}
              highlightedActivityId={highlightedActivityId}
              highlightedProject={highlightedProject}
              hasHighlight={hasHighlight}
            />
          )
        })}
      </div>
    </div>
  )
}

/* ── Day column with drop zone ───────────────────────────────── */
interface DayColProps {
  date: Date
  activities: ScheduledActivity[]
  taskMap: Map<string, Task>
  hourH: number
  onDropTask: (task: Task, date: Date, hour: number) => void
  onMoveActivity: (activity: ScheduledActivity, date: Date, hour: number) => void
  onDoubleClickActivity: (activity: ScheduledActivity) => void
  onShiftClickActivity: (activity: ScheduledActivity) => void
  onRemoveActivity: (activity: ScheduledActivity) => void
  onFreezeActivity?: (activity: ScheduledActivity) => void
  dayIsFrozen?: boolean
  dayIsSelected?: boolean
  highlightedActivityId: number | null
  highlightedProject: { client: string; project: string } | null
  hasHighlight: boolean
}

function DayColumn({
  date, activities, taskMap, hourH,
  onDropTask, onMoveActivity, onDoubleClickActivity, onShiftClickActivity,
  onRemoveActivity, onFreezeActivity, dayIsFrozen, dayIsSelected, highlightedActivityId, highlightedProject, hasHighlight,
}: DayColProps) {
  const colRef    = useRef<HTMLDivElement>(null)
  const [hoverHour, setHoverHour] = useState<number | null>(null)

  const resolveHour = useCallback((clientY: number) => {
    if (!colRef.current) return 0
    const rect  = colRef.current.getBoundingClientRect()
    const relY  = clientY - rect.top
    const snapped = Math.round((relY / hourH) * 2) / 2
    return Math.max(0, Math.min(23.5, snapped))
  }, [hourH])

  const [{ isOver, canDropHere }, drop] = useDrop<
    { type: string; task?: Task; activity?: ScheduledActivity },
    void,
    { isOver: boolean; canDropHere: boolean }
  >({
    accept: ['PENDING_TASK', 'SCHEDULED_ACTIVITY'],
    // Frozen days: block moving existing activities, but allow dropping new tasks
    canDrop: (item) => item.type !== 'SCHEDULED_ACTIVITY' || !dayIsFrozen,
    hover: (_item, monitor) => {
      if (!monitor.canDrop()) return
      const offset = monitor.getClientOffset()
      if (offset) {
        const h = resolveHour(offset.y)
        setHoverHour(h)
        _dragHover = { date, hour: h }
      }
    },
    drop: (item, monitor) => {
      if (!monitor.canDrop()) return
      const offset = monitor.getClientOffset()
      const hour = offset ? resolveHour(offset.y) : 0
      if (item.type === 'PENDING_TASK' && item.task) {
        onDropTask(item.task, date, hour)
      } else if (item.type === 'SCHEDULED_ACTIVITY' && item.activity) {
        onMoveActivity(item.activity, date, hour)
      }
    },
    collect: m => ({ isOver: m.isOver(), canDropHere: m.canDrop() }),
  })

  useEffect(() => {
    if (!isOver) {
      setHoverHour(null)
      _dragHover = { date: null, hour: null }
    }
  }, [isOver])

  const setRef = (el: HTMLDivElement | null) => {
    (colRef as React.MutableRefObject<HTMLDivElement | null>).current = el
    drop(el)
  }

  const today = new Date()
  const isToday = isSameDay(date, today)

  return (
    <div
      ref={setRef}
      className={`cal-day-col ${isToday ? 'today' : ''} ${isOver && canDropHere ? 'drop-over' : ''} ${dayIsFrozen ? 'frozen' : ''} ${dayIsSelected ? 'selected' : ''}`}
      style={{ minHeight: 24 * hourH }}
    >
      {/* Faixa horário comercial 8h–18h */}
      <div className="cal-business-block" style={{ top: 8 * hourH, height: 10 * hourH }} />

      {HOURS.map(h => (
        <div
          key={h}
          className={`cal-hour-line${h >= 8 && h <= 18 ? ' cal-hour-line--business' : ''}`}
          style={{ top: h * hourH }}
        />
      ))}

      {/* Lunch break 12:00–13:00 */}
      <div className="cal-lunch-block" style={{ top: 12 * hourH, height: hourH }} />

      {/* Indicador de data/hora durante drag */}
      {isOver && hoverHour !== null && (
        <div className="cal-drag-indicator" style={{ top: hoverHour * hourH }}>
          <span className="cal-drag-indicator-badge">
            {date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}
            {' · '}
            {formatHour(hoverHour)}
          </span>
        </div>
      )}

      {activities.map(a => {
        const task = taskMap.get(a.task_id)
        if (!task) return null
        const isHighlighted =
          (highlightedActivityId !== null && a.id === highlightedActivityId) ||
          (highlightedProject !== null &&
            task.client === highlightedProject.client &&
            task.project === highlightedProject.project)
        const isDimmed = hasHighlight && !isHighlighted
        return (
          <ActivityBlock
            key={a.id}
            activity={a}
            task={task}
            hourH={hourH}
            isHighlighted={isHighlighted}
            isDimmed={isDimmed}
            onMoveActivity={onMoveActivity}
            onDoubleClick={onDoubleClickActivity}
            onShiftClick={onShiftClickActivity}
            onRemove={onRemoveActivity}
            onFreeze={onFreezeActivity}
          />
        )
      })}
    </div>
  )
}

/* ── Activity block (draggable) ──────────────────────────────── */
interface BlockProps {
  activity: ScheduledActivity
  task: Task
  hourH: number
  isHighlighted: boolean
  isDimmed: boolean
  onMoveActivity: (activity: ScheduledActivity, date: Date, hour: number) => void
  onDoubleClick: (activity: ScheduledActivity) => void
  onShiftClick: (activity: ScheduledActivity) => void
  onRemove: (activity: ScheduledActivity) => void
  onFreeze?: (activity: ScheduledActivity) => void
}

function ActivityBlock({
  activity, task, hourH, isHighlighted, isDimmed,
  onDoubleClick, onShiftClick, onRemove, onFreeze,
}: BlockProps) {
  const baseColor    = projectColor(task.client, task.project)
  const isCompleted  = Boolean(activity.completed)
  const color        = isCompleted ? '#6B7280' : baseColor
  const containerTop = activity.start_hour * hourH
  // Container spans clock range (end_hour - start_hour), not hours_scheduled,
  // so lunch-crossing activities visually reach their correct end position.
  const containerH   = Math.max(hourH * 0.5, (activity.end_hour - activity.start_hour) * hourH) - 2
  const hasRemaining = task.hours_remaining > 0
  const isComplete   = task.hours_remaining <= 0
  const isFrozen     = Boolean(activity.frozen)

  // Split visual segments when activity crosses the 12:00–13:00 lunch break
  const crossesLunch = activity.start_hour < 12 && activity.end_hour > 12
  const preLunchH    = crossesLunch ? Math.max(8, (12 - activity.start_hour) * hourH - 2) : containerH
  const seg2RelTop   = crossesLunch ? (13 - activity.start_hour) * hourH : 0
  const seg2H        = crossesLunch && activity.end_hour > 13 ? Math.max(8, (activity.end_hour - 13) * hourH - 2) : 0

  const divRef = useRef<HTMLDivElement>(null)

  const [{ isDragging }, drag, preview] = useDrag({
    type: 'SCHEDULED_ACTIVITY',
    item: () => ({
      type: 'SCHEDULED_ACTIVITY',
      activity,
      task,
      width: divRef.current?.offsetWidth ?? 120,
    }),
    canDrag: () => !isFrozen && !isCompleted,
    collect: m => ({ isDragging: m.isDragging() }),
  })

  useEffect(() => {
    preview(getEmptyImage(), { captureDraggingState: true })
  }, [preview])

  const setBlockRef = useCallback((el: HTMLDivElement | null) => {
    ;(divRef as React.MutableRefObject<HTMLDivElement | null>).current = el
    drag(el)
  }, [drag])

  const tooltip = [
    task.client,
    task.project,
    task.task_name,
    ...(task.start_date ? [`Início plan.: ${formatDateBR(parseDate(task.start_date))}`] : []),
    ...(task.end_date   ? [`Fim plan.: ${formatDateBR(parseDate(task.end_date))}`]       : []),
    `Programado: ${formatHour(activity.start_hour)} – ${formatHour(activity.end_hour)} (${activity.hours_scheduled}h)`,
    hasRemaining ? `⚠ ${task.hours_remaining}h pendentes` : '✓ Totalmente programada',
  ].join('\n')

  const dayOffset = task.start_date
    ? Math.round((parseDate(activity.date).getTime() - parseDate(task.start_date).getTime()) / 86400000)
    : null

  const shadow = isHighlighted
    ? `0 0 0 3px ${color}, 0 4px 16px rgba(0,0,0,.3)`
    : isFrozen
    ? `inset 0 0 0 2px rgba(255,255,255,.4), 0 2px 6px rgba(0,0,0,.18)`
    : '0 2px 6px rgba(0,0,0,.18)'

  const innerContent = (
    <>
      {isFrozen && <span className="cal-act-frozen-badge" title="Congelada">🔒</span>}
      {isCompleted && <span className="cal-act-completed-badge" title="Etapa concluída">🏁</span>}
      <span className="cal-act-line">{task.client}</span>
      <span className="cal-act-line">{task.project}</span>
      <span className="cal-act-line cal-act-line--etapa">{task.task_name}</span>
      <span className="cal-act-line cal-act-line--hours">
        {activity.hours_scheduled % 1 === 0
          ? `${activity.hours_scheduled.toFixed(0)}h`
          : `${activity.hours_scheduled.toFixed(1)}h`}
        {dayOffset !== null && dayOffset !== 0 && (
          <span className="cal-act-offset">
            {` (${dayOffset > 0 ? '+' : ''}${dayOffset} dia${Math.abs(dayOffset) !== 1 ? 's' : ''})`}
          </span>
        )}
      </span>
      <div
        className={`cal-activity-status-bar ${isComplete ? 'complete' : 'pending'}`}
        title={isComplete ? 'Totalmente programada ✓' : `${task.hours_remaining}h pendentes de programar`}
      />
      {!isCompleted && onFreeze && (
        <button
          className={`cal-activity-freeze ${isFrozen ? 'active' : ''}`}
          onClick={e => { e.stopPropagation(); onFreeze!(activity) }}
          title={isFrozen ? 'Descongelar' : 'Congelar (proteger contra Desprogramar Tudo)'}
        >
          {isFrozen ? '🔒' : '🔓'}
        </button>
      )}
      {!isFrozen && !isCompleted && (
        <button
          className="cal-activity-del"
          onClick={e => { e.stopPropagation(); onRemove(activity) }}
          title="Remover"
        >×</button>
      )}
    </>
  )

  return (
    <div
      ref={setBlockRef}
      className={`cal-activity ${isHighlighted ? 'highlighted' : ''} ${isFrozen ? 'frozen' : ''} ${isCompleted ? 'completed' : ''}`}
      style={{
        top:        containerTop,
        height:     containerH,
        background: crossesLunch ? 'transparent' : color,
        boxShadow:  crossesLunch ? 'none'        : shadow,
        outline:    crossesLunch ? 'none' : isHighlighted ? '2px solid white' : undefined,
        opacity:    isDragging ? 0.3 : isDimmed ? 0.25 : 1,
        cursor:     isFrozen || isCompleted ? 'default' : 'grab',
        padding:    crossesLunch ? 0 : undefined,
        overflow:   crossesLunch ? 'visible' : 'hidden',
      }}
      title={tooltip}
      onDoubleClick={e => { if (!isFrozen) { e.stopPropagation(); onDoubleClick(activity) } }}
      onClick={e => { if (e.shiftKey) { e.stopPropagation(); onShiftClick(activity) } }}
    >
      {crossesLunch ? (
        <>
          {/* Pre-lunch segment — contains all content and action buttons */}
          <div style={{
            position: 'absolute', top: 0, left: 0, right: 0,
            height: preLunchH, background: color,
            borderRadius: '6px 6px 0 0', boxShadow: shadow,
            overflow: 'hidden', padding: '4px 44px 6px 6px',
            display: 'flex', flexDirection: 'column', gap: 0,
            outline: isHighlighted ? '2px solid white' : undefined,
          }}>
            {innerContent}
          </div>

          {/* Post-lunch segment — visual continuation */}
          {seg2H > 0 && (
            <div style={{
              position: 'absolute', top: seg2RelTop, left: 0, right: 0,
              height: seg2H, background: color,
              borderRadius: '0 0 6px 6px', boxShadow: '0 2px 6px rgba(0,0,0,.18)',
              overflow: 'hidden', opacity: 0.85,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              {seg2H > 14 && (
                <span style={{ fontSize: 9, fontWeight: 700, color: 'rgba(255,255,255,.8)' }}>
                  +{activity.end_hour - 13}h
                </span>
              )}
            </div>
          )}
        </>
      ) : (
        innerContent
      )}
    </div>
  )
}

/* ── Custom drag layer ───────────────────────────────────────── */
function CalDragLayer({ taskMap, hourH }: { taskMap: Map<string, Task>; hourH: number }) {
  const { isDragging, item, clientOffset, initialClientOffset, initialSourceClientOffset } = useDragLayer(m => ({
    isDragging: m.isDragging(),
    item: m.getItem() as { type: string; activity?: ScheduledActivity; task?: Task; width?: number } | null,
    clientOffset: m.getClientOffset(),
    initialClientOffset: m.getInitialClientOffset(),
    initialSourceClientOffset: m.getInitialSourceClientOffset(),
  }))

  if (!isDragging || !item || item.type !== 'SCHEDULED_ACTIVITY') return null
  if (!clientOffset || !initialClientOffset || !initialSourceClientOffset) return null

  const activity = item.activity
  const task = item.task ?? (activity ? taskMap.get(activity.task_id) : undefined)
  if (!activity || !task) return null

  const color = projectColor(task.client, task.project)
  const { date, hour } = _dragHover
  const dateLabel = date
    ? date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
    : '--/--'
  const hourLabel = hour !== null ? formatHour(hour) : '--:--'

  const dx = clientOffset.x - initialClientOffset.x
  const dy = clientOffset.y - initialClientOffset.y
  const left = initialSourceClientOffset.x + dx
  const top  = initialSourceClientOffset.y + dy
  const width = item.width ?? 120
  const blockH = Math.max(hourH * 0.5, activity.hours_scheduled * hourH) - 2

  return (
    <div style={{ position: 'fixed', top: 0, left: 0, zIndex: 9999, pointerEvents: 'none' }}>
      {/* Floating tooltip display above the ghost */}
      <div style={{
        position: 'absolute',
        transform: `translate(calc(${left + width / 2}px - 50%), ${top - 38}px)`,
        background: 'white',
        border: '1px solid #E5E7EB',
        borderRadius: 8,
        padding: '5px 14px',
        boxShadow: '0 4px 16px rgba(0,0,0,.18)',
        fontSize: 12,
        fontWeight: 700,
        color: '#111827',
        whiteSpace: 'nowrap',
        display: 'flex',
        alignItems: 'center',
        gap: 6,
      }}>
        <span style={{ color: '#4F7FFF', fontSize: 13 }}>◷</span>
        <span>{dateLabel}</span>
        <span style={{ color: '#9CA3AF', fontWeight: 400 }}>·</span>
        <span style={{ color: '#4F7FFF' }}>{hourLabel}</span>
        {/* Small downward arrow */}
        <span style={{
          position: 'absolute',
          bottom: -6,
          left: '50%',
          transform: 'translateX(-50%)',
          width: 0,
          height: 0,
          borderLeft: '5px solid transparent',
          borderRight: '5px solid transparent',
          borderTop: '6px solid white',
          filter: 'drop-shadow(0 1px 1px rgba(0,0,0,.08))',
        }} />
      </div>

      {/* Task ghost — mirrors the real activity block */}
      <div style={{
        position: 'absolute',
        transform: `translate(${left}px, ${top}px)`,
        width,
        height: blockH,
        background: color,
        borderRadius: 6,
        padding: '4px 6px',
        color: 'white',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        gap: 0,
        boxShadow: '0 4px 16px rgba(0,0,0,.28)',
        opacity: 0.92,
      }}>
        <span style={{ fontSize: 12, fontWeight: 500, opacity: 0.92, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{task.client}</span>
        <span style={{ fontSize: 12, fontWeight: 500, opacity: 0.92, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{task.project}</span>
        <span style={{ fontSize: 12, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{task.task_name}</span>
        <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.75, whiteSpace: 'nowrap' }}>
          {activity.hours_scheduled % 1 === 0
            ? `${activity.hours_scheduled.toFixed(0)}h`
            : `${activity.hours_scheduled.toFixed(1)}h`}
        </span>
      </div>
    </div>
  )
}

/* ── Month view ──────────────────────────────────────────────── */
interface MonthViewProps {
  currentDate: Date
  taskMap: Map<string, Task>
  activities: ScheduledActivity[]
  onDropTask: (task: Task, date: Date, hour: number) => void
  onDayClick: (d: Date) => void
  onViewChange: (v: ViewMode) => void
}

function MonthView({ currentDate, taskMap, activities, onDropTask, onDayClick, onViewChange }: MonthViewProps) {
  const year  = currentDate.getFullYear()
  const month = currentDate.getMonth()
  const first = new Date(year, month, 1)
  const last  = new Date(year, month + 1, 0)
  const startOffset = (first.getDay() + 6) % 7
  const total = Math.ceil((startOffset + last.getDate()) / 7) * 7

  const cells: (Date | null)[] = []
  for (let i = 0; i < total; i++) {
    const n = i - startOffset + 1
    cells.push(n >= 1 && n <= last.getDate() ? new Date(year, month, n) : null)
  }

  const actByDay: Record<string, ScheduledActivity[]> = {}
  for (const a of activities) {
    actByDay[a.date] = actByDay[a.date] ?? []
    actByDay[a.date].push(a)
  }

  const today = new Date()

  return (
    <div className="cal-month">
      <div className="cal-month-grid">
        {WEEK_DAYS_SHORT.map(d => (
          <div key={d} className="cal-month-dow">{d}</div>
        ))}
        {cells.map((day, i) => {
          if (!day) return <div key={`e${i}`} className="cal-month-cell cal-month-cell--empty" />
          const ds   = toDateStr(day)
          const acts = actByDay[ds] ?? []
          return (
            <MonthCell
              key={ds}
              date={day}
              activities={acts}
              taskMap={taskMap}
              isToday={isSameDay(day, today)}
              onClick={() => { onDayClick(day); onViewChange('day') }}
              onDropTask={onDropTask}
            />
          )
        })}
      </div>
    </div>
  )
}

interface MonthCellProps {
  date: Date
  activities: ScheduledActivity[]
  taskMap: Map<string, Task>
  isToday: boolean
  onClick: () => void
  onDropTask: (task: Task, date: Date, hour: number) => void
}

function MonthCell({ date, activities, taskMap, isToday, onClick, onDropTask }: MonthCellProps) {
  const [{ isOver }, drop] = useDrop<{ type: string; task?: Task }, void, { isOver: boolean }>({
    accept: 'PENDING_TASK',
    drop: item => { if (item.task) onDropTask(item.task, date, 9) },
    collect: m => ({ isOver: m.isOver() }),
  })

  const totalHours = activities.reduce((s, a) => s + a.hours_scheduled, 0)
  const hrsColor   = totalHours > 0 ? dayColor(totalHours) : undefined

  return (
    <div
      ref={drop}
      className={`cal-month-cell ${isToday ? 'today' : ''} ${isOver ? 'drop-over' : ''}`}
      style={hrsColor && !isToday ? { background: hrsColor + '22' } : undefined}
      onClick={onClick}
    >
      <div className="cal-month-cell-top">
        <span className={`cal-month-daynum ${isToday ? 'today' : ''}`}>{date.getDate()}</span>
        {totalHours > 0 && (
          <span className="cal-month-hrs" style={{ color: hrsColor }}>{totalHours.toFixed(0)}h</span>
        )}
      </div>
      <div className="cal-month-chips">
        {activities.slice(0, 3).map(a => {
          const task = taskMap.get(a.task_id)
          if (!task) return null
          return (
            <div
              key={a.id}
              className="cal-month-chip"
              style={{ background: projectColor(task.client, task.project) }}
            >
              {task.task_name}
            </div>
          )
        })}
        {activities.length > 3 && (
          <div className="cal-month-chip cal-month-chip--more">+{activities.length - 3}</div>
        )}
      </div>
    </div>
  )
}

/* ── Year view ───────────────────────────────────────────────── */
interface YearViewProps {
  currentDate: Date
  activities: ScheduledActivity[]
  onMonthClick: (d: Date) => void
}

// ── Cálculo de feriados brasileiros ──────────────────────────────
// Páscoa (Anonymous Gregorian algorithm) — base para feriados móveis
function easterDate(year: number): Date {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const L = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * L) / 451)
  const month = Math.floor((h + L - 7 * m + 114) / 31)  // 3 = março, 4 = abril
  const day   = ((h + L - 7 * m + 114) % 31) + 1
  return new Date(year, month - 1, day)
}

function shiftDays(d: Date, n: number): Date {
  const nd = new Date(d)
  nd.setDate(nd.getDate() + n)
  return nd
}

// Retorna Set de strings "MM-DD" dos feriados nacionais brasileiros no ano
function brazilianHolidays(year: number): Set<string> {
  const fmt = (d: Date) =>
    `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

  const easter = easterDate(year)
  const carnival = shiftDays(easter, -47)   // Terça-feira de Carnaval
  const carnivalMonday = shiftDays(easter, -48)
  const goodFriday = shiftDays(easter, -2)
  const corpusChristi = shiftDays(easter, 60)

  return new Set([
    '01-01',                          // Confraternização Universal
    fmt(carnivalMonday),              // Segunda de Carnaval
    fmt(carnival),                    // Terça de Carnaval
    fmt(goodFriday),                  // Sexta-feira Santa
    '04-21',                          // Tiradentes
    '05-01',                          // Dia do Trabalho
    fmt(corpusChristi),               // Corpus Christi
    '09-07',                          // Independência
    '10-12',                          // Nossa Senhora Aparecida
    '11-02',                          // Finados
    '11-15',                          // Proclamação da República
    '11-20',                          // Consciência Negra (nacional desde 2024)
    '12-25',                          // Natal
  ])
}

function countWorkingDays(year: number, month: number): number {
  const last = new Date(year, month + 1, 0).getDate()
  const holidays = brazilianHolidays(year)
  let count = 0
  for (let d = 1; d <= last; d++) {
    const day = new Date(year, month, d).getDay()
    if (day === 0 || day === 6) continue   // domingo/sábado
    const key = `${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    if (holidays.has(key)) continue
    count++
  }
  return count
}

function YearView({ currentDate, activities, onMonthClick }: YearViewProps) {
  const year = currentDate.getFullYear()

  const hoursPerMonth: number[] = Array(12).fill(0)
  for (const a of activities) {
    const d = parseDate(a.date)
    if (d.getFullYear() === year) {
      hoursPerMonth[d.getMonth()] += a.hours_scheduled
    }
  }

  return (
    <div className="cal-year">
      {Array.from({ length: 12 }, (_, m) => {
        const avail   = countWorkingDays(year, m) * 8
        const sched   = hoursPerMonth[m]
        const pct     = avail > 0 ? Math.min(100, (sched / avail) * 100) : 0
        return (
          <div
            key={m}
            className="cal-year-month"
            onClick={() => onMonthClick(new Date(year, m, 1))}
          >
            <span className="cal-year-month-name">{MONTH_NAMES_SHORT[m]}</span>
            <div className="cal-year-bar-bg">
              <div className="cal-year-bar-fill" style={{ width: `${pct}%` }} />
            </div>
            <div className="cal-year-stats">
              <span className="cal-year-sched">{sched.toFixed(0)}h</span>
              <span className="cal-year-avail">/ {avail}h</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}
