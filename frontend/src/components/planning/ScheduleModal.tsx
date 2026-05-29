import React, { useState, useEffect } from 'react'
import type { Task, ScheduledActivity, PlanningApontamento } from '../../types'
import { formatHour, parseDate, formatDateBR } from '../../utils'
import { api } from '../../api'
import './ScheduleModal.css'

interface ApoData { apoStartH: number; apoEndH: number }

interface Props {
  task: Task
  date: Date
  defaultStartHour: number
  existingActivity: ScheduledActivity | null
  onConfirm: (startHour: number, endHour: number, apo?: ApoData | null) => void
  onCancel: () => void
  onComplete?: () => void
  onReopen?: () => void
  error?: string
  allowDelay?: boolean
  allowOverflow?: boolean
  dailyUsedHours?: number
}

function lunchAwareEnd(startH: number, workingH: number): number {
  if (startH < 12 && workingH > (12 - startH)) {
    return 13 + (workingH - (12 - startH))
  }
  return startH + workingH
}

function workingHoursFromClock(startH: number, endH: number): number {
  if (endH <= 12 || startH >= 13) return endH - startH
  const pre  = Math.max(0, 12 - startH)
  const post = Math.max(0, endH - 13)
  return pre + post
}

const WHOLE_HOURS = Array.from({ length: 25 }, (_, i) => i)

export default function ScheduleModal({
  task, date, defaultStartHour, existingActivity,
  onConfirm, onCancel, onComplete, onReopen, error,
  allowDelay = false, allowOverflow = false, dailyUsedHours = 0,
}: Props) {
  const isCompleted = Boolean(existingActivity?.completed)

  // ── Programação state ──────────────────────────────────────────
  const [startH,     setStartH]     = useState(Math.round(defaultStartHour))
  const [endH,       setEndH]       = useState(Math.min(Math.round(defaultStartHour) + 1, 24))
  const [hoursInput, setHoursInput] = useState(1)
  const [localError, setLocalError] = useState('')

  // ── Apontamento state ──────────────────────────────────────────
  // -1 = não selecionado (usuário precisa escolher)
  const [apoStartH, setApoStartH] = useState<number>(-1)
  const [apoEndH,   setApoEndH]   = useState<number>(-1)
  const [apoFilled, setApoFilled] = useState(false)
  const [apoList,   setApoList]   = useState<PlanningApontamento[]>([])
  const [apoLoading, setApoLoading] = useState(false)

  const dayCap         = allowOverflow ? 12 : 8
  const dailyRemaining = Math.max(0, dayCap - dailyUsedHours)
  const baseMax        = Math.max(1, Math.round(task.hours_remaining + (existingActivity?.hours_scheduled ?? 0)))
  const maxSchedulable = Math.min(baseMax, dailyRemaining)

  useEffect(() => {
    if (existingActivity) {
      const s = Math.round(existingActivity.start_hour)
      const e = Math.round(existingActivity.end_hour)
      setStartH(s); setEndH(e)
      setHoursInput(Math.round(existingActivity.hours_scheduled))
    } else {
      const initHours = Math.max(1, Math.round(task.hours_remaining))
      const initStart = Math.round(defaultStartHour)
      const initEnd   = Math.min(24, lunchAwareEnd(initStart, initHours))
      setStartH(initStart); setEndH(initEnd)
      setHoursInput(workingHoursFromClock(initStart, initEnd))
    }
    // Campos de apontamento sempre começam vazios — usuário escolhe
    setApoStartH(-1); setApoEndH(-1)
    setApoFilled(false)
    setLocalError('')
  }, [defaultStartHour, existingActivity?.id, task.id])

  // Carregar apontamentos existentes desta tarefa
  useEffect(() => {
    let alive = true
    setApoLoading(true)
    api.getPlanningApontamentos({ task_id: task.id })
      .then(rows => { if (alive) setApoList(rows) })
      .catch(() => { if (alive) setApoList([]) })
      .finally(() => { if (alive) setApoLoading(false) })
    return () => { alive = false }
  }, [task.id])

  const duration    = workingHoursFromClock(startH, endH)
  const apoHours    = (apoStartH >= 0 && apoEndH > apoStartH) ? workingHoursFromClock(apoStartH, apoEndH) : 0
  const displayDate = formatDateBR(date)
  const isAfterDeadline = !allowDelay && (task.end_date ? date > parseDate(task.end_date) : false)

  // ── Programação handlers ──────────────────────────────────────
  function handleStartChange(v: number) {
    const sv = Math.round(v)
    const newEnd = Math.min(24, lunchAwareEnd(sv, hoursInput))
    setStartH(sv); setEndH(newEnd)
    setHoursInput(workingHoursFromClock(sv, newEnd))
    setLocalError('')
  }
  function handleEndChange(v: number) {
    const ev = Math.round(v)
    setEndH(ev)
    setHoursInput(Math.max(0, workingHoursFromClock(startH, ev)))
    setLocalError('')
  }
  function handleHoursChange(v: number) {
    if (isNaN(v) || v < 1) return
    const capped = Math.min(Math.round(v), maxSchedulable)
    setHoursInput(capped)
    setEndH(Math.min(24, lunchAwareEnd(startH, capped)))
    setLocalError('')
  }

  // ── Apontamento handlers ──────────────────────────────────────
  function handleApoStartChange(v: number) {
    setApoStartH(Math.round(v)); setApoFilled(true)
  }
  function handleApoEndChange(v: number) {
    setApoEndH(Math.round(v)); setApoFilled(true)
  }

  // ── Apontamentos CRUD ─────────────────────────────────────────
  const [editingId,   setEditingId]   = useState<number | null>(null)
  const [editStart,   setEditStart]   = useState(8)
  const [editEnd,     setEditEnd]     = useState(9)
  const [confirmDel,  setConfirmDel]  = useState<number | null>(null)
  const [apoBusy,     setApoBusy]     = useState(false)
  const [apoError,    setApoError]    = useState('')

  function refreshApoList() {
    api.getPlanningApontamentos({ task_id: task.id })
      .then(setApoList)
      .catch(() => {})
  }

  async function handleAddApontamento() {
    if (apoStartH < 0 || apoEndH < 0) { setApoError('Selecione hora inicial e hora final.'); return }
    if (apoEndH <= apoStartH) { setApoError('Hora final deve ser maior que hora inicial.'); return }
    setApoBusy(true); setApoError('')
    try {
      const created = await api.createPlanningApontamento({
        scheduled_activity_id: existingActivity?.id ?? null,
        task_id:    task.id,
        consultant: task.consultant,
        client:     task.client,
        project:    task.project,
        task_name:  task.task_name,
        date:       (date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0')),
        apo_start_hour: apoStartH,
        apo_end_hour:   apoEndH,
        task_completed: isCompleted,
      })
      setApoList(prev => [...prev, created])
      setApoFilled(false)
    } catch (e: any) {
      setApoError(e?.response?.data?.detail ?? 'Erro ao adicionar apontamento.')
    } finally {
      setApoBusy(false)
    }
  }

  function startEdit(r: PlanningApontamento) {
    setEditingId(r.id)
    setEditStart(Math.round(r.apo_start_hour))
    setEditEnd(Math.round(r.apo_end_hour))
    setApoError('')
  }

  async function handleSaveEdit() {
    if (editingId == null) return
    if (editEnd <= editStart) { setApoError('Hora final deve ser maior que hora inicial.'); return }
    setApoBusy(true); setApoError('')
    try {
      const updated = await api.updatePlanningApontamento(editingId, {
        apo_start_hour: editStart, apo_end_hour: editEnd,
      })
      setApoList(prev => prev.map(r => r.id === updated.id ? updated : r))
      setEditingId(null)
    } catch (e: any) {
      setApoError(e?.response?.data?.detail ?? 'Erro ao salvar.')
    } finally {
      setApoBusy(false)
    }
  }

  async function handleDeleteApontamento(id: number) {
    setApoBusy(true); setApoError(''); setConfirmDel(null)
    try {
      await api.deletePlanningApontamento(id)
      setApoList(prev => prev.filter(r => r.id !== id))
    } catch (e: any) {
      setApoError(e?.response?.data?.detail ?? 'Erro ao excluir.')
    } finally {
      setApoBusy(false)
    }
  }

  // ── Confirm ───────────────────────────────────────────────────
  function handleConfirm() {
    if (isAfterDeadline) return
    if (endH <= startH) { setLocalError('Hora fim deve ser maior que hora início.'); return }
    if (duration <= 0)  { setLocalError('Duração deve ser maior que zero.'); return }
    if (duration > maxSchedulable) {
      setLocalError(`Máximo: ${maxSchedulable}h (${Math.round(task.hours_remaining)}h restantes).`)
      return
    }
    // Apontamentos agora são CRUD independente — sempre passamos null
    onConfirm(startH, endH, null)
  }

  // ── Helpers ───────────────────────────────────────────────────
  function fmtH(h: number): string {
    if (h <= 0) return '—'
    return h % 1 === 0 ? `${h}h` : `${h.toFixed(1)}h`
  }

  const HourSelect = ({ value, onChange, disabled, placeholder }: { value: number; onChange: (v: number) => void; disabled?: boolean; placeholder?: string }) => (
    <select
      className={`sm-select ${value < 0 ? 'sm-select--placeholder' : ''}`}
      value={value < 0 ? '' : value}
      onChange={e => onChange(Number(e.target.value))}
      disabled={disabled}
    >
      {placeholder !== undefined && <option value="" disabled>{placeholder}</option>}
      {WHOLE_HOURS.map(h => <option key={h} value={h}>{formatHour(h)}</option>)}
    </select>
  )

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onCancel()}>
      <div className="modal-box sm-box">

        {/* ── Header ── */}
        <div className="modal-header">
          <span className="modal-title">Programar e Apontar Atividade</span>
          <button className="modal-close" onClick={onCancel}>×</button>
        </div>

        <div className="sm-scroll">

          {/* ── Task info ── */}
          <div className="sm-task-card">
            <div className="sm-task-name">{task.task_name}</div>
            <div className="sm-task-meta">{task.client} / {task.project}</div>
            <div className="sm-task-dates">
              {task.start_date && <span>Início planejado: <strong>{formatDateBR(parseDate(task.start_date))}</strong></span>}
              {task.end_date   && <span>Fim planejado: <strong>{formatDateBR(parseDate(task.end_date))}</strong></span>}
            </div>
            <div className="sm-task-hours-row">
              <span className={task.hours_remaining <= 0 ? 'sm-hours-done' : 'sm-hours-pending'}>
                Horas restantes: <strong>{Math.round(task.hours_remaining)}h</strong>
                {' '}({Math.round(task.hours_scheduled)}/{Math.round(task.hours_planned)}h programadas/planejadas)
              </span>
              <span className="sm-hours-cap">
                Capacidade do dia: <strong>{Math.round(dailyRemaining)}h disponíveis</strong>
                {' '}({Math.round(dailyUsedHours)}h já programadas
                {' '}— máx {dayCap}h{allowOverflow ? ' com estouro' : ''})
              </span>
            </div>
          </div>

          {isAfterDeadline && (
            <div className="modal-error modal-error--deadline">
              Não é possível programar após a data fim ({task.end_date ? formatDateBR(parseDate(task.end_date)) : ''}).
            </div>
          )}

          {/* ── Seção Programação ── */}
          <div className="sm-section">
            <div className="sm-section-label">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/>
                <line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
              </svg>
              Programação
            </div>

            <div className="sm-grid-2">
              {/* Data Programada */}
              <div className="sm-field sm-field--date">
                <label className="sm-label">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="3" y="4" width="18" height="18" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/>
                    <line x1="8" y1="2" x2="8" y2="6"/><line x1="16" y1="2" x2="16" y2="6"/>
                  </svg>
                  Data Programada
                </label>
                <div className="sm-date-display">{displayDate}</div>
              </div>

              {/* Horas a Programar */}
              <div className="sm-field">
                <label className="sm-label">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                  </svg>
                  Horas a Programar
                </label>
                <div className="sm-hours-stepper">
                  <span className="sm-hours-value">
                    {hoursInput}<span className="sm-hours-unit-inline">h</span>
                  </span>
                  <div className="sm-stepper-btns">
                    <button
                      type="button"
                      className="sm-stepper-btn"
                      onClick={() => handleHoursChange(hoursInput + 1)}
                      disabled={isCompleted || hoursInput >= maxSchedulable}
                    >▲</button>
                    <button
                      type="button"
                      className="sm-stepper-btn"
                      onClick={() => handleHoursChange(hoursInput - 1)}
                      disabled={isCompleted || hoursInput <= 1}
                    >▼</button>
                  </div>
                </div>
              </div>
            </div>

            <div className="sm-grid-3">
              <div className="sm-field">
                <label className="sm-label">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                  </svg>
                  Hora inicial
                </label>
                <HourSelect value={startH} onChange={handleStartChange} disabled={isCompleted} />
              </div>
              <div className="sm-field">
                <label className="sm-label">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                  </svg>
                  Hora final
                </label>
                <HourSelect value={endH} onChange={handleEndChange} disabled={isCompleted} />
              </div>
              <div className="sm-field">
                <label className="sm-label">Total Programado</label>
                <div className={`sm-total-box ${duration > 0 ? 'sm-total-box--active' : ''}`}>
                  {duration > 0 ? fmtH(duration) : '—'}
                </div>
              </div>
            </div>

            {(localError || (hoursInput > maxSchedulable)) && (
              <div className="modal-error">
                {localError || `Máximo: ${maxSchedulable}h disponíveis.`}
              </div>
            )}
          </div>

          {/* ── Seção Apontamento ── */}
          <div className="sm-section">
            <div className="sm-section-label">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
              </svg>
              Apontamento
            </div>
            <div className="sm-apo-hint">Opcional — registra as horas efetivamente trabalhadas</div>

            {isCompleted && (
              <div className="sm-apo-locked-note">
                🏁 Etapa concluída — apontamentos bloqueados. Reabra a tarefa para alterar.
              </div>
            )}

            {/* ── Form para adicionar novo apontamento ── */}
            <div className="sm-apo-form" style={{ display: isCompleted ? 'none' : undefined }}>
              <div className="sm-apo-form-fields">
                <div className="sm-field">
                  <label className="sm-label">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                    </svg>
                    Hora inicial
                  </label>
                  <HourSelect value={apoStartH} onChange={handleApoStartChange} placeholder="--:--" />
                </div>
                <div className="sm-field">
                  <label className="sm-label">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                    </svg>
                    Hora final
                  </label>
                  <HourSelect value={apoEndH} onChange={handleApoEndChange} placeholder="--:--" />
                </div>
                <div className="sm-field">
                  <label className="sm-label">Total</label>
                  <div className={`sm-total-box ${apoHours > 0 ? 'sm-total-box--apo' : ''}`}>
                    {apoHours > 0 ? fmtH(apoHours) : '—'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="sm-apo-add-btn"
                onClick={handleAddApontamento}
                disabled={apoBusy || apoStartH < 0 || apoEndH < 0 || apoEndH <= apoStartH}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                </svg>
                Adicionar Apontamento
              </button>
              {apoError && <div className="sm-apo-form-error">{apoError}</div>}
            </div>

            {/* ── Lista de apontamentos ── */}
            <div className="sm-apo-list">
              <div className="sm-apo-list-header">
                <span className="sm-apo-list-title">
                  Apontamentos da tarefa
                  {apoList.length > 0 && <span className="sm-apo-list-count">{apoList.length}</span>}
                </span>
                {apoList.length > 0 && (
                  <span className="sm-apo-list-total">
                    Total: {fmtH(apoList.reduce((s, r) => s + r.hours_logged, 0))}
                  </span>
                )}
              </div>
              {apoLoading ? (
                <div className="sm-apo-list-empty">Carregando…</div>
              ) : apoList.length === 0 ? (
                <div className="sm-apo-list-empty">Nenhum apontamento registrado ainda</div>
              ) : (
                <div className="sm-apo-list-rows">
                  {apoList.map(r => {
                    const isEditing = editingId === r.id
                    const isConfirmingDel = confirmDel === r.id
                    if (isEditing) {
                      return (
                        <div key={r.id} className="sm-apo-row sm-apo-row--editing">
                          <span className="sm-apo-row-date">{formatDateBR(parseDate(r.date))}</span>
                          <div className="sm-apo-row-edit-time">
                            <select className="sm-apo-edit-select" value={editStart} onChange={e => setEditStart(Number(e.target.value))}>
                              {WHOLE_HOURS.map(h => <option key={h} value={h}>{formatHour(h)}</option>)}
                            </select>
                            <span className="sm-apo-edit-sep">–</span>
                            <select className="sm-apo-edit-select" value={editEnd} onChange={e => setEditEnd(Number(e.target.value))}>
                              {WHOLE_HOURS.map(h => <option key={h} value={h}>{formatHour(h)}</option>)}
                            </select>
                          </div>
                          <span className="sm-apo-row-hours">{fmtH(workingHoursFromClock(editStart, editEnd))}</span>
                          <div className="sm-apo-row-actions">
                            <button className="sm-apo-icon-btn sm-apo-icon-btn--save" onClick={handleSaveEdit} disabled={apoBusy} title="Salvar">✓</button>
                            <button className="sm-apo-icon-btn sm-apo-icon-btn--cancel" onClick={() => setEditingId(null)} disabled={apoBusy} title="Cancelar">×</button>
                          </div>
                        </div>
                      )
                    }
                    return (
                      <div key={r.id} className="sm-apo-row">
                        <span className="sm-apo-row-date">{formatDateBR(parseDate(r.date))}</span>
                        <span className="sm-apo-row-time">
                          {formatHour(r.apo_start_hour)} – {formatHour(r.apo_end_hour)}
                        </span>
                        <span className="sm-apo-row-hours">{fmtH(r.hours_logged)}</span>
                        {isConfirmingDel ? (
                          <div className="sm-apo-row-confirm">
                            <span>Excluir?</span>
                            <button className="sm-apo-icon-btn sm-apo-icon-btn--del" onClick={() => handleDeleteApontamento(r.id)} disabled={apoBusy}>Sim</button>
                            <button className="sm-apo-icon-btn sm-apo-icon-btn--cancel" onClick={() => setConfirmDel(null)} disabled={apoBusy}>Não</button>
                          </div>
                        ) : isCompleted ? (
                          <div className="sm-apo-row-actions">
                            <span className="sm-apo-row-locked" title="Etapa concluída">🏁</span>
                          </div>
                        ) : (
                          <div className="sm-apo-row-actions">
                            <button className="sm-apo-icon-btn" onClick={() => startEdit(r)} disabled={apoBusy} title="Editar">✏</button>
                            <button className="sm-apo-icon-btn sm-apo-icon-btn--del" onClick={() => setConfirmDel(r.id)} disabled={apoBusy} title="Excluir">✕</button>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Botões Concluir / Reabrir */}
            {existingActivity && (
              <div className="sm-task-actions">
                <button
                  className={`sm-action-btn sm-action-btn--complete ${(isCompleted || apoList.length === 0) ? 'sm-action-btn--disabled' : ''}`}
                  onClick={(!isCompleted && apoList.length > 0) ? onComplete : undefined}
                  disabled={isCompleted || apoList.length === 0}
                  title={apoList.length === 0 ? 'Adicione ao menos um apontamento antes de concluir' : ''}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="20 6 9 17 4 12"/>
                  </svg>
                  Concluir a Tarefa
                </button>
                <button
                  className={`sm-action-btn sm-action-btn--reopen ${!isCompleted ? 'sm-action-btn--disabled' : ''}`}
                  onClick={isCompleted ? onReopen : undefined}
                  disabled={!isCompleted}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="1 4 1 10 7 10"/>
                    <path d="M3.51 15a9 9 0 1 0 .49-3.5"/>
                  </svg>
                  Reabrir a Tarefa
                </button>
              </div>
            )}
          </div>

          {error && <div className="modal-error sm-api-error">{error}</div>}
        </div>

        {/* ── Footer ── */}
        <div className="modal-footer">
          <button className="modal-btn modal-btn--cancel" onClick={onCancel}>Cancelar</button>
          <button
            className="modal-btn modal-btn--confirm"
            onClick={handleConfirm}
            disabled={isCompleted || isAfterDeadline || endH <= startH || hoursInput > maxSchedulable}
          >
            Confirmar
          </button>
        </div>

      </div>
    </div>
  )
}
