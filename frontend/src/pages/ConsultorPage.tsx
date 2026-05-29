import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import { api } from '../api'
import type { Task, ScheduledActivity } from '../types'
import { projectColor, dayColor, MONTH_NAMES_SHORT, toDateStr, addDays } from '../utils'
import './ConsultorPage.css'

const ROW_H     = 60
const DAY_W     = 36
const DAYS_BACK = 45
const DAYS_FWD  = 150

type DaySeg = { client: string; project: string; color: string; hours: number }

type TooltipState = {
  x: number; y: number
  name: string; date: string; total: number; segs: DaySeg[]
}

function projectCode(p: string) {
  const i = p.indexOf(' - ')
  return i > 0 ? p.slice(0, i).trim() : p
}

// ── Multi-select with search + checkboxes ─────────────────
// selected === null  → no filter (all pass through)
// selected === Set   → show only items in the set (empty = none)
function MultiSelect({
  label,
  options,
  selected,
  onChange,
}: {
  label: string
  options: string[]
  selected: Set<string> | null
  onChange: (next: Set<string> | null) => void
}) {
  const [open, setOpen]     = useState(false)
  const [search, setSearch] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const ref      = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
        setSearch('')
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  useEffect(() => {
    if (open) setTimeout(() => inputRef.current?.focus(), 0)
  }, [open])

  const filtered = useMemo(
    () => options.filter(o => o.toLowerCase().includes(search.toLowerCase())),
    [options, search],
  )

  const isChecked = (o: string) => selected === null || selected.has(o)
  const hasFilter = selected !== null && selected.size < options.length

  const toggle = (o: string) => {
    if (selected === null) {
      const next = new Set(options)
      next.delete(o)
      onChange(next)
    } else {
      const next = new Set(selected)
      if (next.has(o)) next.delete(o)
      else             next.add(o)
      onChange(next.size === options.length ? null : next)
    }
  }

  return (
    <div className="cg-ms-wrap" ref={ref}>
      {/* Trigger row */}
      <div className="cg-ms-trigger-row">
        <button
          className={`cg-ms-trigger${open ? ' open' : ''}`}
          onClick={() => setOpen(v => !v)}
        >
          <span className="cg-ms-label">{label}</span>
          <svg
            className={`cg-ms-chevron${open ? ' up' : ''}`}
            width="10" height="10" viewBox="0 0 10 10" fill="none"
          >
            <path d="M2 3.5l3 3 3-3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
        </button>
        {hasFilter && (
          <button
            className="cg-ms-clear-btn"
            onClick={() => onChange(null)}
            title="Limpar filtro"
          >×</button>
        )}
      </div>

      {/* Dropdown panel */}
      {open && (
        <div className="cg-ms-dropdown">
          {/* Search input */}
          <div className="cg-ms-search-row">
            <svg className="cg-ms-search-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
            </svg>
            <input
              ref={inputRef}
              className="cg-ms-search"
              placeholder="Buscar…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
            {search && (
              <button className="cg-ms-search-clear" onClick={() => setSearch('')}>×</button>
            )}
          </div>

          {/* Select All / Deselect All — act only on visible (filtered) items */}
          <div className="cg-ms-actions">
            <button
              className="cg-ms-action"
              onClick={() => {
                if (filtered.length === options.length) {
                  onChange(null)
                } else {
                  // Only select items currently visible in the search
                  const next = new Set(filtered)
                  onChange(next.size === options.length ? null : next)
                }
              }}
            >
              Select All
            </button>
            <button className="cg-ms-action" onClick={() => onChange(new Set())}>Deselect All</button>
          </div>

          {/* Options list */}
          <div className="cg-ms-list">
            {filtered.length === 0 ? (
              <div className="cg-ms-empty">Nenhum resultado</div>
            ) : (
              filtered.map(o => (
                <label key={o} className="cg-ms-item">
                  <input
                    type="checkbox"
                    className="cg-ms-cb"
                    checked={isChecked(o)}
                    onChange={() => toggle(o)}
                  />
                  <span className="cg-ms-item-label">{o}</span>
                </label>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}

// ── Main page ─────────────────────────────────────────────
export default function ConsultorPage() {
  const [tasks,         setTasks]         = useState<Task[]>([])
  const [activities,    setActivities]    = useState<ScheduledActivity[]>([])
  const [loading,       setLoading]       = useState(true)
  const [consultantSel, setConsultantSel] = useState<Set<string> | null>(null)
  const [specialtySel,  setSpecialtySel]  = useState<Set<string> | null>(null)
  const [tooltip,       setTooltip]       = useState<TooltipState | null>(null)
  const [hoverLineX,    setHoverLineX]    = useState<number | null>(null)

  const headerRef = useRef<HTMLDivElement>(null)
  const leftRef   = useRef<HTMLDivElement>(null)
  const bodyRef   = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setLoading(true)
    Promise.all([api.getTasks(), api.getScheduled()])
      .then(([t, a]) => { setTasks(t); setActivities(a); setLoading(false) })
      .catch(() => setLoading(false))
  }, [])

  useEffect(() => {
    const body = bodyRef.current
    if (!body) return
    const sync = () => {
      if (headerRef.current) headerRef.current.scrollLeft = body.scrollLeft
      if (leftRef.current)   leftRef.current.scrollTop   = body.scrollTop
    }
    body.addEventListener('scroll', sync, { passive: true })
    return () => body.removeEventListener('scroll', sync)
  }, [])

  useEffect(() => {
    if (!loading && bodyRef.current)
      bodyRef.current.scrollLeft = (DAYS_BACK - 3) * DAY_W
  }, [loading])

  const taskMap = useMemo(() => new Map(tasks.map(t => [t.id, t])), [tasks])

  const consultantNames = useMemo(() => {
    const names = new Set(tasks.map(t => t.consultant).filter(Boolean))
    return Array.from(names).sort()
  }, [tasks])

  const specialties = useMemo(() => {
    const set = new Set<string>()
    for (const t of tasks) if (t.module) set.add(t.module)
    return Array.from(set).sort()
  }, [tasks])

  const consultorDayData = useMemo(() => {
    const outer = new Map<string, Map<string, DaySeg[]>>()
    for (const name of consultantNames) {
      const cIds  = new Set(tasks.filter(t => t.consultant === name).map(t => t.id))
      const cActs = activities.filter(a => cIds.has(a.task_id))
      const inner = new Map<string, DaySeg[]>()
      for (const act of cActs) {
        const task = taskMap.get(act.task_id)
        if (!task) continue
        const color = projectColor(task.client, task.project)
        const segs  = inner.get(act.date) ?? []
        const idx   = segs.findIndex(s => s.client === task.client && s.project === task.project)
        if (idx >= 0) segs[idx].hours += act.hours_scheduled
        else segs.push({ client: task.client, project: task.project, color, hours: act.hours_scheduled })
        inner.set(act.date, segs)
      }
      for (const segs of inner.values())
        segs.sort((a, b) => `${a.client}${a.project}`.localeCompare(`${b.client}${b.project}`))
      outer.set(name, inner)
    }
    return outer
  }, [consultantNames, tasks, activities, taskMap])

  const consultorTotalH = useMemo(() => {
    const map = new Map<string, number>()
    for (const [name, inner] of consultorDayData) {
      let sum = 0
      for (const segs of inner.values()) sum += segs.reduce((s, seg) => s + seg.hours, 0)
      map.set(name, sum)
    }
    return map
  }, [consultorDayData])

  const visible = useMemo(() =>
    consultantNames.filter(name => {
      if (consultantSel !== null && !consultantSel.has(name)) return false
      if (specialtySel !== null) {
        if (specialtySel.size === 0) return false
        const cTasks = tasks.filter(t => t.consultant === name)
        if (!cTasks.some(t => t.module && specialtySel.has(t.module))) return false
      }
      return true
    }),
    [consultantNames, consultantSel, specialtySel, tasks],
  )

  const today     = useMemo(() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d }, [])
  const todayStr  = useMemo(() => toDateStr(today), [today])
  const startDate = useMemo(() => addDays(today, -DAYS_BACK), [today])
  const totalDays = DAYS_BACK + DAYS_FWD + 1
  const days      = useMemo(
    () => Array.from({ length: totalDays }, (_, i) => addDays(startDate, i)),
    [startDate, totalDays],
  )

  // X position of today line (works on weekends: places line after last day before today)
  const todayLineX = useMemo((): number | null => {
    const idx = days.findIndex(d => toDateStr(d) === todayStr)
    if (idx >= 0) return idx * DAY_W + DAY_W / 2
    let lastBefore = -1
    for (let i = 0; i < days.length; i++) {
      if (days[i].getTime() <= today.getTime()) lastBefore = i
      else break
    }
    return lastBefore >= 0 ? (lastBefore + 1) * DAY_W : null
  }, [days, todayStr, today])

  const monthGroups = useMemo(() => {
    const gs: { label: string; count: number }[] = []
    let cur = '', cnt = 0
    for (const d of days) {
      const key = `${MONTH_NAMES_SHORT[d.getMonth()]} ${d.getFullYear()}`
      if (key !== cur) { if (cur) gs.push({ label: cur, count: cnt }); cur = key; cnt = 1 }
      else cnt++
    }
    if (cur) gs.push({ label: cur, count: cnt })
    return gs
  }, [days])

  const scrollToToday = useCallback(() => {
    if (bodyRef.current) bodyRef.current.scrollLeft = (DAYS_BACK - 3) * DAY_W
  }, [])

  const hasFilter = consultantSel !== null || specialtySel !== null

  return (
    <div className="consultor-page">

      {/* ── Filter bar ── */}
      <div className="cg-filter-bar">
        <MultiSelect
          label="Consultor"
          options={consultantNames}
          selected={consultantSel}
          onChange={setConsultantSel}
        />

        <MultiSelect
          label="Especialidade"
          options={specialties}
          selected={specialtySel}
          onChange={setSpecialtySel}
        />

        {hasFilter && (
          <button
            className="cg-filter-clear"
            onClick={() => { setConsultantSel(null); setSpecialtySel(null) }}
          >
            ✕ Limpar
          </button>
        )}

        <div style={{ flex: 1 }} />
        <button className="cg-today-btn" onClick={scrollToToday}>Hoje</button>
      </div>

      {/* ── Gantt card ── */}
      <div className="cg-gantt-card">

        <div className="cg-top-row">
          <div className="cg-corner">
            <span className="cg-corner-label">Consultor</span>
          </div>
          <div className="cg-header-scroll" ref={headerRef}>
            <div style={{ width: totalDays * DAY_W }}>
              <div className="cg-month-row">
                {monthGroups.map((g, i) => (
                  <div key={i} className="cg-month-cell" style={{ width: g.count * DAY_W }}>{g.label}</div>
                ))}
              </div>
              <div className="cg-day-row">
                {days.map((d, i) => {
                  const we = d.getDay() === 0 || d.getDay() === 6
                  const td = toDateStr(d) === todayStr
                  return (
                    <div key={i} className={`cg-day-cell${we ? ' we' : ''}${td ? ' today' : ''}`} style={{ width: DAY_W }}>
                      {d.getDate()}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="cg-bottom-row">

          <div className="cg-left-panel" ref={leftRef}>
            {loading ? (
              <div className="cg-status">Carregando…</div>
            ) : visible.length === 0 ? (
              <div className="cg-status">Nenhum consultor encontrado.</div>
            ) : (
              visible.map((name, ri) => {
                const total    = consultorTotalH.get(name) ?? 0
                const initials = name.split(' ').slice(0, 2).map(w => w[0] ?? '').join('').toUpperCase()
                return (
                  <div key={name} className={`cg-left-row${ri % 2 ? ' alt' : ''}`} style={{ height: ROW_H }}>
                    <div className="cg-avatar">{initials}</div>
                    <div className="cg-left-info">
                      <span className="cg-left-name">{name}</span>
                      <span className="cg-left-hours">{total.toFixed(0)}h</span>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          <div
            className="cg-body"
            ref={bodyRef}
            onMouseLeave={() => { setTooltip(null); setHoverLineX(null) }}
            onMouseMove={(e) => {
              const rect = bodyRef.current?.getBoundingClientRect()
              if (!rect) return
              const sl = bodyRef.current?.scrollLeft ?? 0
              setHoverLineX(e.clientX - rect.left + sl)
            }}
          >
            {!loading && visible.length > 0 && (
              <div style={{ width: totalDays * DAY_W, position: 'relative' }}>
                {/* Today vertical line */}
                {todayLineX !== null && (
                  <div className="cg-vline cg-vline-today" style={{ left: todayLineX }} />
                )}
                {/* Hover guide line */}
                {hoverLineX !== null && (
                  <div className="cg-vline cg-vline-hover" style={{ left: hoverLineX }} />
                )}
                {visible.map((name, ri) => {
                  const inner = consultorDayData.get(name) ?? new Map<string, DaySeg[]>()
                  return (
                    <div key={name} className={`cg-body-row${ri % 2 ? ' alt' : ''}`} style={{ height: ROW_H }}>
                      {days.map((d, i) => {
                        const ds    = toDateStr(d)
                        const segs  = inner.get(ds) ?? []
                        const tot   = segs.reduce((s, seg) => s + seg.hours, 0)
                        const we    = d.getDay() === 0 || d.getDay() === 6
                        const td    = ds === todayStr
                        const color = dayColor(tot)
                        return (
                          <div
                            key={i}
                            className={`cg-bar-col${we ? ' we' : ''}${td ? ' today' : ''}`}
                            style={{ width: DAY_W, height: ROW_H }}
                            onMouseEnter={tot > 0 ? (e) => setTooltip({ x: e.clientX, y: e.clientY, name, date: ds, total: tot, segs }) : undefined}
                            onMouseMove={tot > 0 ? (e) => setTooltip(t => t ? { ...t, x: e.clientX, y: e.clientY } : t) : undefined}
                            onMouseLeave={() => setTooltip(null)}
                          >
                            {tot > 0 && (
                              <div className="cg-bar" style={{ background: color }}>
                                <span className="cg-bar-hours">
                                  {Number.isInteger(tot) ? tot : tot.toFixed(1)}
                                </span>
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

        </div>
      </div>

      {/* ── Footer legend ── */}
      <div className="cg-footer">
        <span className="cg-footer-label">Legenda</span>
        <div className="cg-legend">
          <div className="cg-legend-item">
            <div className="cg-legend-dot" style={{ background: '#A855F7' }} />
            <span className="cg-legend-name">&gt;8h</span>
          </div>
          <div className="cg-legend-item">
            <div className="cg-legend-dot" style={{ background: '#22C55E' }} />
            <span className="cg-legend-name">8h</span>
          </div>
          <div className="cg-legend-item">
            <div className="cg-legend-dot" style={{ background: '#F97316' }} />
            <span className="cg-legend-name">5–8h</span>
          </div>
          <div className="cg-legend-item">
            <div className="cg-legend-dot" style={{ background: '#EF4444' }} />
            <span className="cg-legend-name">&le;5h</span>
          </div>
        </div>
      </div>

      {/* ── Hover tooltip ── */}
      {tooltip && (
        <div
          className="cg-tooltip"
          style={{
            position: 'fixed',
            left: tooltip.x + 16,
            top:  tooltip.y - 12,
            zIndex: 9999,
            pointerEvents: 'none',
            transform: tooltip.x > window.innerWidth * 0.65
              ? 'translateX(calc(-100% - 32px))'
              : undefined,
          }}
        >
          <div className="cg-tt-header">
            <span className="cg-tt-name">{tooltip.name}</span>
            <span className="cg-tt-date">{tooltip.date}</span>
            <span className="cg-tt-total">{tooltip.total.toFixed(1)}h</span>
          </div>
          <div className="cg-tt-segs">
            {tooltip.segs.map((seg, i) => (
              <div key={i} className="cg-tt-seg">
                <div className="cg-tt-dot" style={{ background: seg.color }} />
                <span className="cg-tt-client">{seg.client}</span>
                <span className="cg-tt-proj">{projectCode(seg.project)}</span>
                <span className="cg-tt-h">{seg.hours.toFixed(1)}h</span>
              </div>
            ))}
          </div>
        </div>
      )}

    </div>
  )
}
