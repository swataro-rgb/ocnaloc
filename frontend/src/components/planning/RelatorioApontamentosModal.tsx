import React, { useState, useRef } from 'react'
import { api } from '../../api'
import type { PlanningApontamento } from '../../types'
import './RelatorioApontamentosModal.css'

interface Props {
  consultantFilter?: string         // perfil user — força esse consultor (não-editável)
  isAdmin?: boolean                 // admin vê dropdown e pode escolher
  consultantOptions?: string[]      // lista de consultores disponíveis (apenas admin)
  defaultConsultant?: string        // pré-seleção (admin) — ex: consultor já filtrado na página
  onClose: () => void
}

function formatHourFull(h: number): string {
  const hh = Math.floor(h)
  const mm = Math.round((h - hh) * 60)
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

function formatDateBR(iso: string): string {
  try {
    const [y, m, d] = iso.split('-')
    return `${d}/${m}/${y}`
  } catch { return iso }
}

function formatHorasH(h: number): string {
  if (h <= 0) return '0h'
  const int  = Math.floor(h)
  const frac = h - int
  if (frac < 0.05) return `${int}h`
  const min = Math.round(frac * 60)
  return `${int}h${String(min).padStart(2, '0')}m`
}

// Agrupa por cliente > projeto
function groupRecords(records: PlanningApontamento[]) {
  const map: Record<string, Record<string, PlanningApontamento[]>> = {}
  for (const r of records) {
    if (!map[r.client])          map[r.client]          = {}
    if (!map[r.client][r.project]) map[r.client][r.project] = []
    map[r.client][r.project].push(r)
  }
  return map
}

export default function RelatorioApontamentosModal({
  consultantFilter, isAdmin = false, consultantOptions = [], defaultConsultant = '', onClose,
}: Props) {
  const [dateFrom,   setDateFrom]   = useState('')
  const [dateTo,     setDateTo]     = useState('')
  const [adminCons,  setAdminCons]  = useState<string>(defaultConsultant)  // admin pode escolher consultor
  const [records,    setRecords]    = useState<PlanningApontamento[]>([])
  const [loading,    setLoading]    = useState(false)
  const [generated,  setGenerated]  = useState(false)
  const [error,      setError]      = useState('')
  const printRef = useRef<HTMLDivElement>(null)

  // Consultor efetivo aplicado ao filtro:
  //  - usuário comum: o nome dele (forçado pelo backend de toda forma)
  //  - admin: o que ele escolheu no dropdown (vazio = todos)
  const effectiveConsultant = isAdmin ? (adminCons || undefined) : consultantFilter

  async function handleGenerate() {
    if (!dateFrom || !dateTo) { setError('Informe a data início e a data fim.'); return }
    if (dateTo < dateFrom)    { setError('Data fim deve ser maior ou igual à data início.'); return }
    setError(''); setLoading(true)
    try {
      const data = await api.getPlanningApontamentos({
        date_from:  dateFrom,
        date_to:    dateTo,
        consultant: effectiveConsultant,
      })
      setRecords(data)
      setGenerated(true)
    } catch {
      setError('Erro ao carregar apontamentos.')
    } finally {
      setLoading(false)
    }
  }

  function handlePrint() {
    window.print()
  }

  const grouped    = groupRecords(records)
  const grandTotal = records.reduce((s, r) => s + r.hours_logged, 0)

  return (
    <div className="rel-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="rel-box">

        {/* ── Header ── */}
        <div className="rel-header no-print-close">
          <button className="rel-close" onClick={onClose}>×</button>
        </div>

        <div className="rel-content" ref={printRef}>

          {/* ── Identidade / Logo ── */}
          <div className="rel-brand">
            <img
              src="/logo.png"
              alt="Ocean Tech"
              className="rel-logo"
              onError={e => { (e.target as HTMLImageElement).style.display = 'none' }}
            />
            <div className="rel-brand-text">
              <div className="rel-brand-title">Relatório de Apontamentos</div>
              <div className="rel-brand-sub">Programação — Horas Trabalhadas</div>
            </div>
          </div>

          {/* ── Filtros ── */}
          <div className="rel-filters no-print">
            <div className="rel-filter-row">
              <div className="rel-filter-field">
                <label>Data Início</label>
                <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="rel-date-input" />
              </div>
              <div className="rel-filter-field">
                <label>Data Fim</label>
                <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="rel-date-input" />
              </div>
              {isAdmin && (
                <div className="rel-filter-field">
                  <label>Consultor</label>
                  <select
                    className="rel-date-input"
                    value={adminCons}
                    onChange={e => setAdminCons(e.target.value)}
                  >
                    <option value="">Todos</option>
                    {consultantOptions.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              )}
              <button className="rel-btn-generate" onClick={handleGenerate} disabled={loading}>
                {loading ? <span className="rel-spinner" /> : (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                  </svg>
                )}
                {loading ? 'Gerando…' : 'Gerar Relatório'}
              </button>
              {generated && records.length > 0 && (
                <button className="rel-btn-print" onClick={handlePrint} title="Imprimir / Exportar PDF">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/>
                    <rect x="6" y="14" width="12" height="8"/>
                  </svg>
                  Imprimir
                </button>
              )}
            </div>
            {error && <div className="rel-error">{error}</div>}
          </div>

          {/* ── Período no print ── */}
          {generated && (
            <div className="rel-period print-only">
              Período: <strong>{formatDateBR(dateFrom)}</strong> a <strong>{formatDateBR(dateTo)}</strong>
              {effectiveConsultant
                ? <span className="rel-period-cons"> · Consultor: <strong>{effectiveConsultant}</strong></span>
                : isAdmin && <span className="rel-period-cons"> · Consultor: <strong>Todos</strong></span>}
            </div>
          )}

          {/* ── Resultado ── */}
          {generated && records.length === 0 && !loading && (
            <div className="rel-empty">
              <span>📋</span>
              <span>Nenhum apontamento encontrado para o período selecionado.</span>
            </div>
          )}

          {generated && records.length > 0 && (
            <div className="rel-report">

              {/* Itera por cliente > projeto */}
              {Object.entries(grouped).map(([client, projects]) => {
                const clientTotal = Object.values(projects).flat().reduce((s, r) => s + r.hours_logged, 0)
                return (
                  <div key={client} className="rel-client-group">
                    <div className="rel-client-header">
                      <span className="rel-client-name">{client}</span>
                      <span className="rel-client-total">{formatHorasH(clientTotal)}</span>
                    </div>

                    {Object.entries(projects).map(([project, rows]) => {
                      const projTotal = rows.reduce((s, r) => s + r.hours_logged, 0)
                      return (
                        <div key={project} className="rel-project-group">
                          <div className="rel-project-header">
                            <span className="rel-project-name">{project}</span>
                            <span className="rel-project-total">{formatHorasH(projTotal)}</span>
                          </div>

                          <table className="rel-table">
                            <thead>
                              <tr>
                                <th>Data</th>
                                <th>Consultor</th>
                                <th>Atividade</th>
                                <th>Início</th>
                                <th>Fim</th>
                                <th className="rel-th-num">Horas</th>
                                <th>Status</th>
                              </tr>
                            </thead>
                            <tbody>
                              {rows.map(r => (
                                <tr key={r.id} className={r.task_completed ? 'rel-row--done' : ''}>
                                  <td className="rel-td-date">{formatDateBR(r.date)}</td>
                                  <td>{r.consultant}</td>
                                  <td className="rel-td-task">{r.task_name}</td>
                                  <td className="rel-td-time">{formatHourFull(r.apo_start_hour)}</td>
                                  <td className="rel-td-time">{formatHourFull(r.apo_end_hour)}</td>
                                  <td className="rel-td-num">{formatHorasH(r.hours_logged)}</td>
                                  <td className="rel-td-status">
                                    {r.task_completed
                                      ? <span className="rel-badge rel-badge--done">🏁 Concluída</span>
                                      : <span className="rel-badge rel-badge--open">Em andamento</span>}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot>
                              <tr className="rel-proj-subtotal">
                                <td colSpan={5} className="rel-subtotal-label">Subtotal — {project}</td>
                                <td className="rel-td-num rel-subtotal-val">{formatHorasH(projTotal)}</td>
                                <td />
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      )
                    })}
                  </div>
                )
              })}

              {/* Total geral */}
              <div className="rel-grand-total">
                <span className="rel-grand-label">Total Geral de Horas Apontadas</span>
                <span className="rel-grand-value">{formatHorasH(grandTotal)}</span>
              </div>

            </div>
          )}
        </div>
      </div>
    </div>
  )
}
