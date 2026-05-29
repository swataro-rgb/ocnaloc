import React, { useState, useEffect, useMemo, useCallback } from 'react'
import { api } from '../api'
import { useAuth } from '../contexts/AuthContext'
import type { Task, ScheduledActivity, Apontamento, ApontamentoCreate } from '../types'
import './ApontamentoPage.css'

// ── helpers ────────────────────────────────────────────────────────────────

const MONTHS_PT = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro']
const MONTHS_SHORT = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez']
const DAY_ABBRS = ['Seg','Ter','Qua','Qui','Sex']

function todayStr() { return new Date().toISOString().split('T')[0] }

function addDays(d: string, n: number): string {
  const dt = new Date(d + 'T12:00:00')
  dt.setDate(dt.getDate() + n)
  return dt.toISOString().split('T')[0]
}

function getWeekStart(dateStr: string): string {
  const d = new Date(dateStr + 'T12:00:00')
  const day = d.getDay()
  const diff = day === 0 ? -6 : 1 - day
  d.setDate(d.getDate() + diff)
  return d.toISOString().split('T')[0]
}

function getWeekDays(ws: string): string[] {
  return Array.from({ length: 5 }, (_, i) => addDays(ws, i))
}

function formatWeekRange(ws: string): string {
  const we = addDays(ws, 4)
  const [sy, sm, sd] = ws.split('-').map(Number)
  const [ey, em, ed] = we.split('-').map(Number)
  if (sm === em && sy === ey) return `${sd} – ${ed} de ${MONTHS_PT[em-1]} de ${ey}`
  if (sy === ey) return `${sd} de ${MONTHS_SHORT[sm-1]} – ${ed} de ${MONTHS_SHORT[em-1]} de ${ey}`
  return `${sd}/${MONTHS_SHORT[sm-1]}/${sy} – ${ed}/${MONTHS_SHORT[em-1]}/${ey}`
}

function formatDayHeader(dateStr: string): { abbr: string; num: number; monthShort: string } {
  const [, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(dateStr + 'T12:00:00')
  const dayIdx = dt.getDay()
  const abbrIdx = dayIdx === 0 ? 6 : dayIdx - 1
  return { abbr: DAY_ABBRS[abbrIdx] ?? '?', num: d, monthShort: MONTHS_SHORT[m-1] }
}

function parseHour(s: string): number {
  if (!s) return 0
  const [h, m] = s.split(':').map(Number)
  return h + (m || 0) / 60
}

function formatHour(h: number): string {
  const hh = Math.floor(h), mm = Math.round((h - hh) * 60)
  return `${String(hh).padStart(2,'0')}:${String(mm).padStart(2,'0')}`
}

function formatDuration(h: number): string {
  if (h <= 0) return '00:00'
  const hh = Math.floor(h), mm = Math.round((h - hh) * 60)
  return `${String(hh).padStart(2,'0')}:${String(mm).padStart(2,'0')}`
}

function formatModalDateLabel(dateStr: string): string {
  const [, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(dateStr + 'T12:00:00')
  const dayIdx = dt.getDay()
  const abbrIdx = dayIdx === 0 ? 6 : dayIdx - 1
  return `${DAY_ABBRS[abbrIdx]}, ${d} de ${MONTHS_SHORT[m-1]}`
}

// ── constants ──────────────────────────────────────────────────────────────

const TIMELINE_START = 8
const TIMELINE_END   = 19
const HOUR_HEIGHT    = 64

const TYPE_LABELS: Record<string, string> = { projeto:'Projeto', melhoria:'Melhoria', chamado:'Chamado' }

// ── icons ──────────────────────────────────────────────────────────────────

function IconProjeto() {
  return <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>
}
function IconMelhoria() {
  return <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>
}
function IconChamado() {
  return <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3z"/><path d="M3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg>
}
function TypeIcon({ type }: { type: string }) {
  if (type === 'projeto')  return <IconProjeto />
  if (type === 'melhoria') return <IconMelhoria />
  return <IconChamado />
}

// ── Day Reminder Popup ────────────────────────────────────────────────────

interface ReminderPopupProps {
  day: string
  x: number
  y: number
  logged: number
  programmed: number
  onClose: () => void
}

function DayReminderPopup({ day, x, y, logged, programmed, onClose }: ReminderPopupProps) {
  const pending  = Math.max(0, programmed - logged)
  const pct      = programmed > 0 ? Math.min(100, (logged / programmed) * 100) : (logged > 0 ? 100 : 0)
  const isDone   = programmed > 0 && logged >= programmed - 0.01
  const { abbr, num, monthShort } = formatDayHeader(day)

  const popupW = Math.min(window.innerWidth * 0.52, 860)
  const left   = Math.max(16, Math.min(x - popupW / 2, window.innerWidth - popupW - 16))
  const top    = y < window.innerHeight / 2 ? y + 20 : y - 20

  return (
    <>
      <div className="apo-reminder-overlay" onClick={onClose} />
      <div
        className="apo-reminder-popup"
        style={{ left, top, transform: y < window.innerHeight / 2 ? 'none' : 'translateY(-100%)' }}
        onClick={e => e.stopPropagation()}
      >
        {/* header */}
        <div className="apo-reminder-head">
          <div className="apo-reminder-bell">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/>
              <path d="M13.73 21a2 2 0 0 1-3.46 0"/>
            </svg>
          </div>
          <div className="apo-reminder-titles">
            <span className="apo-reminder-day-label">{abbr}, {num} de {monthShort}</span>
            <span className="apo-reminder-msg">Não esqueça de realizar seus apontamentos!</span>
          </div>
          <button className="apo-reminder-close" onClick={onClose}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
            </svg>
          </button>
        </div>

        {/* progress bar */}
        <div className="apo-reminder-bar-wrap">
          <div className="apo-reminder-bar-track">
            <div
              className={`apo-reminder-bar-fill ${isDone ? 'apo-rbar-green' : 'apo-rbar-blue'}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <span className="apo-reminder-pct">{Math.round(pct)}%</span>
        </div>

        {/* stats row */}
        <div className="apo-reminder-stats">
          <div className="apo-reminder-stat">
            <div className={`apo-rs-icon ${logged > 0 ? 'apo-rs-done' : 'apo-rs-empty'}`}>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <polyline points="20 6 9 17 4 12"/>
              </svg>
            </div>
            <div className="apo-rs-info">
              <span className="apo-rs-label">Apontado</span>
              <span className={`apo-rs-val ${logged > 0 ? 'apo-rsv-done' : 'apo-rsv-empty'}`}>{formatDuration(logged)}</span>
            </div>
          </div>

          {programmed > 0 && (
            <>
              <div className="apo-rs-divider" />
              <div className="apo-reminder-stat">
                <div className="apo-rs-icon apo-rs-prog">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <rect x="3" y="4" width="18" height="18" rx="2"/>
                    <line x1="16" y1="2" x2="16" y2="6"/>
                    <line x1="8" y1="2" x2="8" y2="6"/>
                    <line x1="3" y1="10" x2="21" y2="10"/>
                  </svg>
                </div>
                <div className="apo-rs-info">
                  <span className="apo-rs-label">Programado</span>
                  <span className="apo-rs-val">{formatDuration(programmed)}</span>
                </div>
              </div>

              <div className="apo-rs-divider" />
              <div className="apo-reminder-stat">
                <div className={`apo-rs-icon ${isDone ? 'apo-rs-done' : 'apo-rs-warn'}`}>
                  {isDone
                    ? <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><polyline points="20 6 9 17 4 12"/></svg>
                    : <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
                  }
                </div>
                <div className="apo-rs-info">
                  <span className="apo-rs-label">{isDone ? 'Concluído!' : 'Faltam'}</span>
                  <span className={`apo-rs-val ${isDone ? 'apo-rsv-done' : 'apo-rsv-warn'}`}>
                    {isDone ? formatDuration(logged) : formatDuration(pending)}
                  </span>
                </div>
              </div>
            </>
          )}

          {programmed === 0 && (
            <>
              <div className="apo-rs-divider" />
              <div className="apo-reminder-stat">
                <div className="apo-rs-icon apo-rs-empty">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <circle cx="12" cy="12" r="10"/>
                    <line x1="12" y1="8" x2="12" y2="12"/>
                    <line x1="12" y1="16" x2="12.01" y2="16"/>
                  </svg>
                </div>
                <div className="apo-rs-info">
                  <span className="apo-rs-label">Sem programação</span>
                  <span className="apo-rs-val apo-rsv-empty">—</span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  )
}

// ── appointment card (week cell) ──────────────────────────────────────────

interface CardProps { ap: Apontamento; onEdit: (ap: Apontamento) => void }

function WeekCard({ ap, onEdit }: CardProps) {
  const top      = (ap.start_hour - TIMELINE_START) * HOUR_HEIGHT
  const height   = Math.max((ap.end_hour - ap.start_hour) * HOUR_HEIGHT, 28)
  const duration = ap.end_hour - ap.start_hour

  return (
    <div
      className={`apo-week-card apo-card-${ap.activity_type}`}
      style={{ top, height }}
      onClick={e => { e.stopPropagation(); onEdit(ap) }}
      title={`${ap.project} · ${formatHour(ap.start_hour)}–${formatHour(ap.end_hour)}`}
    >
      <div className="apo-wcard-type">
        <TypeIcon type={ap.activity_type} />
        <span>{TYPE_LABELS[ap.activity_type]}</span>
      </div>
      {duration >= 0.75 && <div className="apo-wcard-title">{ap.project}</div>}
      {duration >= 1.5 && (
        <div className="apo-wcard-meta">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
          {ap.client}
        </div>
      )}
      {duration >= 1.0 && (
        <div className="apo-wcard-time">
          {formatHour(ap.start_hour)}–{formatHour(ap.end_hour)}
          <span className="apo-wcard-dur">{formatDuration(ap.hours_realized)}</span>
        </div>
      )}
    </div>
  )
}

// ── modal ─────────────────────────────────────────────────────────────────

interface ModalProps {
  open: boolean
  editApo: Apontamento | null
  initialHour: number
  initialDate: string
  consultant: string
  tasks: Task[]
  onClose: () => void
  onSaved: () => void
  onDelete?: (id: number) => void
}

function ApontamentoModal({ open, editApo, initialHour, initialDate, consultant, tasks, onClose, onSaved, onDelete }: ModalProps) {
  const [type,     setType]     = useState<'projeto'|'melhoria'|'chamado'>('projeto')
  const [client,   setClient]   = useState('')
  const [project,  setProject]  = useState('')
  const [taskName, setTaskName] = useState('')
  const [desc,     setDesc]     = useState('')
  const [startStr, setStartStr] = useState('')
  const [endStr,   setEndStr]   = useState('')
  const [billable, setBillable] = useState(true)
  const [saving,   setSaving]   = useState(false)
  const [error,    setError]    = useState('')
  const [confirmDel, setConfirmDel] = useState(false)

  useEffect(() => {
    if (!open) return
    if (editApo) {
      setType(editApo.activity_type as 'projeto'|'melhoria'|'chamado')
      setClient(editApo.client); setProject(editApo.project); setTaskName(editApo.task_name)
      setDesc(editApo.description ?? ''); setStartStr(formatHour(editApo.start_hour))
      setEndStr(formatHour(editApo.end_hour)); setBillable(editApo.billable)
    } else {
      setType('projeto'); setClient(''); setProject(''); setTaskName('')
      setDesc(''); setStartStr(formatHour(initialHour)); setEndStr(''); setBillable(true)
    }
    setError(''); setSaving(false); setConfirmDel(false)
  }, [open, editApo, initialHour])

  useEffect(() => { setProject(''); setTaskName('') }, [client])
  useEffect(() => { setTaskName('') }, [project])

  const clients   = useMemo(() => [...new Set(tasks.map(t => t.client))].sort(), [tasks])
  const projects  = useMemo(() => [...new Set(tasks.filter(t => t.client === client).map(t => t.project))].sort(), [tasks, client])
  const taskNames = useMemo(() => tasks.filter(t => t.client === client && t.project === project).map(t => t.task_name).sort(), [tasks, client, project])

  const hoursRealized    = useMemo(() => {
    const s = parseHour(startStr), e = parseHour(endStr)
    return (startStr && endStr && e > s) ? e - s : 0
  }, [startStr, endStr])
  const hoursRepresented = useMemo(() => hoursRealized * 1.2, [hoursRealized])

  const projectLabel = type === 'chamado' ? 'Chamado' : type === 'melhoria' ? 'Melhoria' : 'Projeto'
  const dateLabel    = editApo ? formatModalDateLabel(editApo.date) : formatModalDateLabel(initialDate)

  async function handleSave() {
    if (!client || !project || !taskName || !startStr || !endStr) { setError('Preencha todos os campos obrigatórios.'); return }
    const s = parseHour(startStr), e = parseHour(endStr)
    if (e <= s) { setError('Hora de término deve ser após hora de início.'); return }
    setSaving(true); setError('')
    try {
      const payload: ApontamentoCreate = {
        consultant, date: editApo?.date ?? initialDate, activity_type: type,
        client, project, task_name: taskName, description: desc || undefined,
        start_hour: s, end_hour: e, billable,
      }
      if (editApo) await api.updateApontamento(editApo.id, payload)
      else         await api.createApontamento(payload)
      onSaved()
    } catch (err: any) {
      setError(err?.response?.data?.detail ?? 'Erro ao salvar apontamento.')
    } finally { setSaving(false) }
  }

  if (!open) return null

  return (
    <div className="apo-modal-overlay" onClick={onClose}>
      <div className="apo-modal" onClick={e => e.stopPropagation()}>
        <div className="apo-modal-header">
          <div>
            <h2 className="apo-modal-title">
              {editApo ? 'Editar apontamento' : `Novo apontamento às ${formatHour(initialHour)}`}
            </h2>
            <p className="apo-modal-sub">{dateLabel} · Informar atividade executada</p>
          </div>
          <div style={{ display:'flex', gap:8, alignItems:'center' }}>
            {editApo && (
              <button className="apo-modal-del-btn" onClick={() => setConfirmDel(true)} title="Remover apontamento">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>
              </button>
            )}
            <button className="apo-modal-close" onClick={onClose}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        </div>

        {confirmDel ? (
          <div className="apo-confirm-inline">
            <p>Remover este apontamento permanentemente?</p>
            <div className="apo-confirm-actions">
              <button className="apo-btn-cancel" onClick={() => setConfirmDel(false)}>Cancelar</button>
              <button className="apo-btn-danger" onClick={() => { onDelete?.(editApo!.id); onClose() }}>Remover</button>
            </div>
          </div>
        ) : (
          <>
            <div className="apo-modal-types">
              {(['projeto','melhoria','chamado'] as const).map(t => (
                <button key={t} className={`apo-type-btn ${type===t ? 'apo-type-btn-active':''}`} onClick={() => setType(t)}>
                  <span className="apo-type-btn-icon"><TypeIcon type={t} /></span>
                  <span className="apo-type-btn-label">{TYPE_LABELS[t]}</span>
                  <span className="apo-type-btn-desc">{t==='projeto'?'Atividades de projetos':t==='melhoria'?'Atividades de melhoria':'Atendimento a chamados'}</span>
                </button>
              ))}
            </div>

            <div className="apo-modal-grid">
              <div className="apo-form-group">
                <label className="apo-label">Cliente <span className="apo-req">*</span></label>
                <select className="apo-select" value={client} onChange={e => setClient(e.target.value)}>
                  <option value="">Selecione</option>
                  {clients.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className="apo-form-group">
                <label className="apo-label">{projectLabel} <span className="apo-req">*</span></label>
                <select className="apo-select" value={project} onChange={e => setProject(e.target.value)} disabled={!client}>
                  <option value="">Selecione</option>
                  {projects.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
              <div className="apo-form-group">
                <label className="apo-label">Hora de início <span className="apo-req">*</span></label>
                <input className="apo-input" type="time" value={startStr} onChange={e => setStartStr(e.target.value)} />
              </div>
              <div className="apo-form-group">
                <label className="apo-label">Hora de término <span className="apo-req">*</span></label>
                <input className="apo-input" type="time" value={endStr} onChange={e => setEndStr(e.target.value)} />
              </div>
              <div className="apo-form-group apo-span-2">
                <label className="apo-label">Atividade realizada <span className="apo-req">*</span></label>
                <select className="apo-select" value={taskName} onChange={e => setTaskName(e.target.value)} disabled={!project}>
                  <option value="">Selecione</option>
                  {taskNames.map(n => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
              <div className="apo-form-group apo-span-2">
                <label className="apo-label">Descrição detalhada</label>
                <textarea className="apo-textarea" placeholder="Descreva as atividades realizadas, entregas, participantes, decisões, etc." value={desc} onChange={e => setDesc(e.target.value)} rows={3} />
              </div>
            </div>

            <div className="apo-modal-footer-row">
              <label className="apo-checkbox-label">
                <input type="checkbox" checked={billable} onChange={e => setBillable(e.target.checked)} />
                <span>Hora faturável</span>
              </label>
              <div className="apo-hours-display">
                <div className="apo-hours-block">
                  <span className="apo-hours-label">Horas Realizadas</span>
                  <span className="apo-hours-value">{formatDuration(hoursRealized)}</span>
                  <span className="apo-hours-unit">(hh:mm)</span>
                </div>
                <div className="apo-hours-sep" />
                <div className="apo-hours-block">
                  <span className="apo-hours-label">Horas Representadas</span>
                  <span className="apo-hours-value apo-represented">{formatDuration(hoursRepresented)}</span>
                  <span className="apo-hours-unit">(+20% eficiência)</span>
                </div>
              </div>
            </div>

            {error && <p className="apo-modal-error">{error}</p>}

            <div className="apo-modal-actions">
              <button className="apo-btn-cancel" onClick={onClose}>Cancelar</button>
              <button className="apo-btn-save" onClick={handleSave} disabled={saving}>
                {saving ? 'Salvando…' : 'Salvar apontamento'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ── main page ─────────────────────────────────────────────────────────────

export default function ApontamentoPage() {
  const { user } = useAuth()

  const [weekStart,    setWeekStart]    = useState(() => getWeekStart(todayStr()))
  const [consultant,   setConsultant]   = useState(user?.consultant_name ?? '')
  const [consultants,  setConsultants]  = useState<string[]>([])
  const [tasks,        setTasks]        = useState<Task[]>([])
  const [apontamentos, setApontamentos] = useState<Apontamento[]>([])
  const [scheduled,    setScheduled]    = useState<ScheduledActivity[]>([])

  const [modalOpen,    setModalOpen]    = useState(false)
  const [editApo,      setEditApo]      = useState<Apontamento | null>(null)
  const [initialDate,  setInitialDate]  = useState(todayStr())
  const [initialHour,  setInitialHour]  = useState(9)
  const [reminderPopup, setReminderPopup] = useState<{ day: string; x: number; y: number } | null>(null)

  const weekDays = useMemo(() => getWeekDays(weekStart), [weekStart])
  const today    = todayStr()

  useEffect(() => {
    if (user?.role !== 'admin' && user?.consultant_name) setConsultant(user.consultant_name)
  }, [user])

  useEffect(() => {
    if (user?.role === 'admin') {
      api.getConsultants().then(list => {
        setConsultants(list)
        if (!consultant && list.length > 0) setConsultant(list[0])
      })
    }
  }, [user])

  useEffect(() => {
    if (!consultant) return
    api.getTasks(user?.role === 'admin' ? consultant : undefined).then(setTasks)
  }, [consultant, user])

  const reload = useCallback(() => {
    if (!consultant || weekDays.length === 0) return
    const [d0, d4] = [weekDays[0], weekDays[4]]
    api.getApontamentos({
      date_from: d0, date_to: d4,
      consultant: user?.role === 'admin' ? consultant : undefined,
    }).then(setApontamentos)
    api.getScheduled(d0, d4).then(acts => {
      const taskIds = new Set(tasks.map(t => t.id))
      setScheduled(user?.role === 'admin' ? acts.filter(a => taskIds.has(a.task_id)) : acts)
    })
  }, [consultant, weekDays, tasks, user])

  useEffect(() => { reload() }, [reload])

  // ── week summary ───────────────────────────────────────────
  const weekLogged      = useMemo(() => apontamentos.reduce((s, a) => s + a.hours_realized,    0), [apontamentos])
  const weekRepresented = useMemo(() => apontamentos.reduce((s, a) => s + a.hours_represented, 0), [apontamentos])
  const weekProgrammed  = useMemo(() => {
    const taskIds = new Set(tasks.map(t => t.id))
    return scheduled.filter(a => taskIds.has(a.task_id)).reduce((s, a) => s + a.hours_scheduled, 0)
  }, [scheduled, tasks])
  const progressPct = weekProgrammed > 0 ? Math.min(100, (weekLogged / weekProgrammed) * 100) : 0

  const statusLabel = weekProgrammed === 0 ? 'Sem programação'
    : weekLogged === 0 ? 'Não iniciado'
    : progressPct >= 100 ? 'Completo' : 'Em andamento'
  const statusClass = weekLogged === 0 ? 'apo-status-pending'
    : progressPct >= 100 ? 'apo-status-done' : 'apo-status-progress'

  // per-day totals for column headers
  const dayTotals = useMemo(() =>
    weekDays.map(d => apontamentos.filter(a => a.date === d).reduce((s, a) => s + a.hours_realized, 0)),
    [weekDays, apontamentos]
  )

  // per-day programmed hours (from scheduled activities)
  const dayProgrammed = useMemo(() => {
    const taskIds = new Set(tasks.map(t => t.id))
    return weekDays.map(d =>
      scheduled.filter(s => s.date === d && taskIds.has(s.task_id)).reduce((sum, s) => sum + s.hours_scheduled, 0)
    )
  }, [weekDays, scheduled, tasks])

  // 'green' | 'red' | '' — only for today and past days with programmed hours
  function dayStatusClass(dayStr: string, logged: number, programmed: number): string {
    if (dayStr > today) return ''       // future: sem cor
    if (programmed <= 0) return ''      // sem programação: sem cor
    return logged >= programmed - 0.01 ? 'apo-day-green' : 'apo-day-red'
  }

  // ── modal helpers ──────────────────────────────────────────
  function openNew(date: string, hour: number) {
    setEditApo(null); setInitialDate(date); setInitialHour(hour); setModalOpen(true)
  }
  function openEdit(ap: Apontamento) {
    setEditApo(ap); setInitialDate(ap.date); setInitialHour(ap.start_hour); setModalOpen(true)
  }
  function handleSaved()   { setModalOpen(false); reload() }
  async function handleDelete(id: number) {
    try { await api.deleteApontamento(id); reload() } catch { /* ignore */ }
  }

  // ── timeline helpers ───────────────────────────────────────
  const hours = Array.from({ length: TIMELINE_END - TIMELINE_START }, (_, i) => TIMELINE_START + i)
  const totalH = (TIMELINE_END - TIMELINE_START) * HOUR_HEIGHT

  function isOccupied(date: string, h: number) {
    return apontamentos.some(a => a.date === date && a.start_hour <= h && a.end_hour > h + 0.01)
  }

  const specialty = user?.role !== 'admin' ? (user?.specialty ?? 'Consultor') : 'Administrador'

  // header default date for "Novo" button: today if in week, else Monday
  const defaultNewDate = weekDays.includes(today) ? today : weekDays[0]

  return (
    <div className="apo-page">

      {/* ── Header ──────────────────────────────────────── */}
      <div className="apo-header">
        <h1 className="apo-header-title">Apontamento de Horas</h1>

        <div className="apo-date-nav">
          <button className="apo-date-nav-btn" onClick={() => setWeekStart(ws => addDays(ws, -7))}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <span className="apo-date-label">{formatWeekRange(weekStart)}</span>
          <button className="apo-date-nav-btn" onClick={() => setWeekStart(ws => addDays(ws, 7))}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </div>

        <div className="apo-header-actions">
          <button className="apo-btn-today" onClick={() => setWeekStart(getWeekStart(todayStr()))}>Esta semana</button>
          <button className="apo-btn-new" onClick={() => openNew(defaultNewDate, 9)}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Novo apontamento
          </button>
        </div>
      </div>

      {/* ── Summary ─────────────────────────────────────── */}
      <div className="apo-summary">
        <div className="apo-summary-card">
          <div className="apo-summary-icon apo-summary-icon-user">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
          </div>
          <div className="apo-summary-info">
            <span className="apo-summary-card-label">Consultor</span>
            {user?.role === 'admin' ? (
              <select className="apo-consultant-select" value={consultant} onChange={e => setConsultant(e.target.value)}>
                {consultants.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            ) : (
              <span className="apo-summary-card-value">{consultant || user?.name}</span>
            )}
            <span className="apo-summary-card-sub">{specialty}</span>
          </div>
        </div>

        <div className="apo-summary-card">
          <div className="apo-summary-icon apo-summary-icon-blue">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          </div>
          <div className="apo-summary-info">
            <span className="apo-summary-card-label">Horas realizadas</span>
            <span className="apo-summary-card-value apo-val-blue">
              {formatDuration(weekLogged)}
              <span className="apo-summary-of"> de {formatDuration(weekProgrammed)} h</span>
            </span>
            <div className="apo-progress-bar">
              <div className="apo-progress-fill apo-fill-blue" style={{ width:`${progressPct}%` }} />
            </div>
          </div>
        </div>

        <div className="apo-summary-card">
          <div className="apo-summary-icon apo-summary-icon-purple">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/></svg>
          </div>
          <div className="apo-summary-info">
            <span className="apo-summary-card-label">Horas representadas</span>
            <span className="apo-summary-card-value apo-val-purple">{formatDuration(weekRepresented)}</span>
            <span className="apo-summary-card-sub">Realizadas × 1,20 (eficiência)</span>
          </div>
        </div>

        <div className="apo-summary-card">
          <div className={`apo-summary-icon ${statusClass==='apo-status-done'?'apo-summary-icon-green':statusClass==='apo-status-progress'?'apo-summary-icon-orange':'apo-summary-icon-gray'}`}>
            {progressPct >= 100
              ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><polyline points="20 6 9 17 4 12"/></svg>
              : <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
            }
          </div>
          <div className="apo-summary-info">
            <span className="apo-summary-card-label">Status da semana</span>
            <span className={`apo-summary-card-value ${statusClass}`}>{statusLabel}</span>
            <span className="apo-summary-card-sub">
              {formatDuration(weekLogged)} de {formatDuration(weekProgrammed)} h registradas
            </span>
          </div>
        </div>
      </div>

      {/* ── Week grid ───────────────────────────────────── */}
      <div className="apo-week-wrapper">

        {/* Day headers (sticky) */}
        <div className="apo-week-header-row">
          <div className="apo-week-corner" />
          {weekDays.map((day, di) => {
            const { abbr, num, monthShort } = formatDayHeader(day)
            const isT  = day === today
            const stat = dayStatusClass(day, dayTotals[di], dayProgrammed[di])
            return (
              <div
                key={day}
                className={`apo-week-day-hdr ${isT ? 'apo-today-hdr' : ''} ${stat}`}
                title="Shift+clique para ver resumo do dia"
                onClick={e => { if (e.shiftKey) setReminderPopup({ day, x: e.clientX, y: e.clientY }) }}
              >
                <span className="apo-dhdr-abbr">{abbr}</span>
                <span className={`apo-dhdr-num ${isT ? `apo-today-num ${stat ? `apo-today-${stat === 'apo-day-green' ? 'green' : 'red'}` : ''}` : ''}`}>
                  {num}/{monthShort}
                </span>
                <span className={`apo-dhdr-total ${dayTotals[di] > 0 ? 'apo-dhdr-has' : ''} ${stat === 'apo-day-red' ? 'apo-dhdr-pending' : ''}`}>
                  {dayProgrammed[di] > 0
                    ? `${formatDuration(dayTotals[di])} / ${formatDuration(dayProgrammed[di])}`
                    : dayTotals[di] > 0 ? formatDuration(dayTotals[di]) : '—'}
                </span>
              </div>
            )
          })}
        </div>

        {/* Scrollable timeline */}
        <div className="apo-week-body">
          {/* Hour labels */}
          <div className="apo-week-labels">
            {hours.map(h => (
              <div key={h} className="apo-week-label-row" style={{ height: HOUR_HEIGHT }}>
                {formatHour(h)}
              </div>
            ))}
            <div className="apo-week-label-row" style={{ height: 1 }}>{formatHour(TIMELINE_END)}</div>
          </div>

          {/* Day columns */}
          {weekDays.map((day, di) => {
            const isT = day === today
            return (
              <div key={day} className={`apo-week-day-col ${isT ? 'apo-today-col' : ''}`} style={{ height: totalH }}>
                {/* Clickable hour slots */}
                {hours.map(h => (
                  <div
                    key={h}
                    className="apo-week-slot"
                    style={{ top: (h - TIMELINE_START) * HOUR_HEIGHT, height: HOUR_HEIGHT }}
                    onClick={e => {
                      if (e.shiftKey) { setReminderPopup({ day, x: e.clientX, y: e.clientY }); return }
                      if (!isOccupied(day, h)) openNew(day, h)
                    }}
                  />
                ))}

                {/* Appointment cards */}
                {apontamentos.filter(a => a.date === day).map(ap => (
                  <WeekCard key={ap.id} ap={ap} onEdit={openEdit} />
                ))}
              </div>
            )
          })}
        </div>
      </div>

      {/* ── Day Reminder Popup ───────────────────────────── */}
      {reminderPopup && (
        <DayReminderPopup
          day={reminderPopup.day}
          x={reminderPopup.x}
          y={reminderPopup.y}
          logged={dayTotals[weekDays.indexOf(reminderPopup.day)] ?? 0}
          programmed={dayProgrammed[weekDays.indexOf(reminderPopup.day)] ?? 0}
          onClose={() => setReminderPopup(null)}
        />
      )}

      {/* ── Modal ─────────────────────────────────────────── */}
      <ApontamentoModal
        open={modalOpen}
        editApo={editApo}
        initialHour={initialHour}
        initialDate={initialDate}
        consultant={consultant}
        tasks={tasks}
        onClose={() => setModalOpen(false)}
        onSaved={handleSaved}
        onDelete={handleDelete}
      />
    </div>
  )
}
