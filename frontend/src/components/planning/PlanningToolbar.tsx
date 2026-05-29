import React, { useState, useRef, useEffect } from 'react'
import './PlanningToolbar.css'

interface Props {
  isAdmin: boolean
  selectedDays: Set<string>
  selectedConsultant: string
  onClearSelection: () => void
  onAutoScheduleEarliest: () => void
  onAutoScheduleForward: () => void
  onAutoScheduleBackward: () => void
  autoScheduling: boolean
  autoSchedulingMode: 'earliest' | 'forward' | 'backward' | null
  onUnscheduleAll: () => void
  unscheduling: boolean
  onFreezeSelectedDays: (frozen: boolean) => void
  freezing: boolean
  allowDelay: boolean
  onToggleAllowDelay: () => void
  allowOverflow: boolean
  onToggleAllowOverflow: () => void
  onSaveScenario: () => void
  onOpenScenario: () => void
  onViewReport: () => void
  onExportReport: () => void
  readOnly: boolean
  onToggleReadOnly: () => void
  showReadOnlyToggle: boolean
}

export default function PlanningToolbar({
  isAdmin, selectedDays, selectedConsultant,
  onClearSelection,
  onAutoScheduleEarliest, onAutoScheduleForward, onAutoScheduleBackward, autoScheduling, autoSchedulingMode,
  onUnscheduleAll, unscheduling,
  onFreezeSelectedDays, freezing,
  allowDelay, onToggleAllowDelay,
  allowOverflow, onToggleAllowOverflow,
  onSaveScenario, onOpenScenario, onViewReport, onExportReport,
  readOnly, onToggleReadOnly, showReadOnlyToggle,
}: Props) {
  const [open, setOpen]         = useState(false)
  const [progOpen, setProgOpen] = useState(false)
  const [relOpen,  setRelOpen]  = useState(false)
  const menuRef                 = useRef<HTMLDivElement>(null)
  const progRef                 = useRef<HTMLDivElement>(null)
  const relRef                  = useRef<HTMLDivElement>(null)
  const n = selectedDays.size
  const busy = autoScheduling || unscheduling || freezing
  const locked = readOnly   // bloqueia ações de alteração quando modo Visualizar está ativo

  useEffect(() => {
    if (!open) return
    function onDown(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  useEffect(() => {
    if (!progOpen) return
    function onDown(e: MouseEvent) {
      if (progRef.current && !progRef.current.contains(e.target as Node)) setProgOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [progOpen])

  useEffect(() => {
    if (!relOpen) return
    function onDown(e: MouseEvent) {
      if (relRef.current && !relRef.current.contains(e.target as Node)) setRelOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [relOpen])

  function run(fn: () => void) { setOpen(false); fn() }
  function runProg(fn: () => void) { setProgOpen(false); fn() }
  function runRel(fn: () => void) { setRelOpen(false); fn() }

  const consultantLabel = selectedConsultant !== 'todos' ? ` — ${selectedConsultant}` : ''

  return (
    <div className="planning-toolbar" onClick={e => e.stopPropagation()}>
      {/* ── Menu Cenários (visível para todos) ── */}
      <div className="toolbar-menu" ref={progRef}>
        <button
          className={`toolbar-menu-btn${progOpen ? ' open' : ''}`}
          onClick={() => setProgOpen(v => !v)}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
            <polyline points="14 2 14 8 20 8"/>
          </svg>
          Cenários
          <span className="toolbar-menu-caret">▾</span>
        </button>
        {progOpen && (
          <div className="toolbar-dropdown">
            <div className="toolbar-dropdown-section">Cenário</div>
            <button
              className={`toolbar-dropdown-item${locked ? ' disabled' : ''}`}
              onClick={() => !locked && runProg(onOpenScenario)}
              title={locked ? 'Bloqueado pelo modo Visualizar' : 'Abrir cenário salvo'}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
              </svg>
              Abrir
            </button>
            <button
              className={`toolbar-dropdown-item${locked ? ' disabled' : ''}`}
              onClick={() => !locked && runProg(onSaveScenario)}
              title={locked ? 'Bloqueado pelo modo Visualizar' : 'Salvar cenário'}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/>
                <polyline points="17 21 17 13 7 13 7 21"/>
                <polyline points="7 3 7 8 15 8"/>
              </svg>
              Salvar
            </button>
          </div>
        )}
      </div>
      {isAdmin && (
        <div className="toolbar-menu" ref={menuRef}>
          <button
            className={`toolbar-menu-btn${open ? ' open' : ''}`}
            onClick={() => setOpen(v => !v)}
            disabled={busy}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="3" y1="6" x2="21" y2="6"/>
              <line x1="3" y1="12" x2="21" y2="12"/>
              <line x1="3" y1="18" x2="21" y2="18"/>
            </svg>
            Ferramentas
            <span className="toolbar-menu-caret">▾</span>
          </button>

          {open && (
            <div className="toolbar-dropdown">
              {showReadOnlyToggle && (
                <>
                  <div className="toolbar-dropdown-section">Modo</div>
                  <div
                    className={`toolbar-dropdown-toggle${readOnly ? ' active' : ''}`}
                    onClick={() => onToggleReadOnly()}
                    title="Quando ativado, bloqueia todas as alterações — somente visualização"
                  >
                    <span className={`toolbar-toggle-switch${readOnly ? ' on' : ''}`}>
                      <span className="toolbar-toggle-thumb" />
                    </span>
                    <span className="toolbar-toggle-label">👁 Visualizar (somente leitura)</span>
                  </div>
                  <div className="toolbar-dropdown-sep" />
                </>
              )}
              <div className="toolbar-dropdown-section">Programação{consultantLabel}</div>

              {/* Earliest scheduling */}
              <button
                className={`toolbar-dropdown-item${autoScheduling && autoSchedulingMode === 'earliest' ? ' loading' : ''}${locked ? ' disabled' : ''}`}
                onClick={() => !busy && !locked && run(onAutoScheduleEarliest)}
                title="Programa o mais cedo possível, ignorando a data de início individual de cada tarefa"
              >
                {autoScheduling && autoSchedulingMode === 'earliest'
                  ? <span className="toolbar-spinner" />
                  : <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <circle cx="12" cy="12" r="10"/>
                      <polyline points="12 6 12 12 16 14"/>
                    </svg>
                }
                {autoScheduling && autoSchedulingMode === 'earliest' ? 'Programando…' : 'Programar Mais Cedo'}
              </button>

              {/* Forward scheduling */}
              <button
                className={`toolbar-dropdown-item${autoScheduling && autoSchedulingMode === 'forward' ? ' loading' : ''}${locked ? ' disabled' : ''}`}
                onClick={() => !busy && !locked && run(onAutoScheduleForward)}
                title="Programa de frente para trás a partir da data de início"
              >
                {autoScheduling && autoSchedulingMode === 'forward'
                  ? <span className="toolbar-spinner" />
                  : <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
                    </svg>
                }
                {autoScheduling && autoSchedulingMode === 'forward' ? 'Programando…' : 'Programar Frente → Trás'}
              </button>

              {/* Backward scheduling */}
              <button
                className={`toolbar-dropdown-item${autoScheduling && autoSchedulingMode === 'backward' ? ' loading' : ''}${locked ? ' disabled' : ''}`}
                onClick={() => !busy && !locked && run(onAutoScheduleBackward)}
                title="Programa de trás para frente a partir da data de fim"
              >
                {autoScheduling && autoSchedulingMode === 'backward'
                  ? <span className="toolbar-spinner" />
                  : <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="11 2 21 14 12 14 13 22 3 10 12 10 11 2"/>
                    </svg>
                }
                {autoScheduling && autoSchedulingMode === 'backward' ? 'Programando…' : 'Programar Trás → Frente'}
              </button>

              {/* Allow delay toggle */}
              <div
                className={`toolbar-dropdown-toggle${allowDelay ? ' active' : ''}${locked ? ' disabled' : ''}`}
                onClick={() => !locked && onToggleAllowDelay()}
                title="Quando ativado, permite programar atividades além da data fim (com atraso)"
              >
                <span className={`toolbar-toggle-switch${allowDelay ? ' on' : ''}`}>
                  <span className="toolbar-toggle-thumb" />
                </span>
                <span className="toolbar-toggle-label">Permitir programar com atraso</span>
              </div>

              {/* Allow overflow toggle */}
              <div
                className={`toolbar-dropdown-toggle${allowOverflow ? ' active' : ''}${locked ? ' disabled' : ''}`}
                onClick={() => !locked && onToggleAllowOverflow()}
                title="Quando ativado, permite programar mais de 8h por dia por consultor (estouro de capacidade)"
              >
                <span className={`toolbar-toggle-switch${allowOverflow ? ' on' : ''}`}>
                  <span className="toolbar-toggle-thumb" />
                </span>
                <span className="toolbar-toggle-label">Estouro de capacidade</span>
              </div>

              <button
                className={`toolbar-dropdown-item danger${unscheduling ? ' loading' : ''}${locked ? ' disabled' : ''}`}
                onClick={() => !busy && !locked && run(onUnscheduleAll)}
              >
                {unscheduling
                  ? <span className="toolbar-spinner toolbar-spinner--red" />
                  : <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="3 6 5 6 21 6"/>
                      <path d="M19 6l-1 14H6L5 6"/>
                      <path d="M10 11v6M14 11v6"/>
                      <path d="M9 6V4h6v2"/>
                    </svg>
                }
                {unscheduling ? 'Removendo…' : 'Desprogramar Tudo'}
              </button>

              <div className="toolbar-dropdown-sep" />
              <div className="toolbar-dropdown-section">Dias selecionados ({n})</div>

              <button
                className={`toolbar-dropdown-item amber${n === 0 || busy || locked ? ' disabled' : ''}`}
                onClick={() => n > 0 && !busy && !locked && run(() => onFreezeSelectedDays(true))}
                title={n === 0 ? 'Selecione dias no calendário primeiro' : `Congelar ${n} dia${n !== 1 ? 's' : ''}`}
              >
                <span>🔒</span>
                Congelar{n > 0 ? ` (${n} dia${n !== 1 ? 's' : ''})` : ''}
              </button>

              <button
                className={`toolbar-dropdown-item amber${n === 0 || busy || locked ? ' disabled' : ''}`}
                onClick={() => n > 0 && !busy && !locked && run(() => onFreezeSelectedDays(false))}
                title={n === 0 ? 'Selecione dias no calendário primeiro' : `Descongelar ${n} dia${n !== 1 ? 's' : ''}`}
              >
                <span>🔓</span>
                Descongelar{n > 0 ? ` (${n} dia${n !== 1 ? 's' : ''})` : ''}
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Menu Relatórios (visível para todos) ── */}
      <div className="toolbar-menu" ref={relRef}>
        <button
          className={`toolbar-menu-btn${relOpen ? ' open' : ''}`}
          onClick={() => setRelOpen(v => !v)}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/>
            <line x1="6" y1="20" x2="6" y2="14"/>
          </svg>
          Relatórios
          <span className="toolbar-menu-caret">▾</span>
        </button>
        {relOpen && (
          <div className="toolbar-dropdown">
            <div className="toolbar-dropdown-section">Apontamentos</div>
            <button className="toolbar-dropdown-item" onClick={() => runRel(onViewReport)}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                <polyline points="14 2 14 8 20 8"/>
                <line x1="16" y1="13" x2="8" y2="13"/>
                <line x1="16" y1="17" x2="8" y2="17"/>
                <polyline points="10 9 9 9 8 9"/>
              </svg>
              Visualizar Apontamentos
            </button>
            <button className="toolbar-dropdown-item" onClick={() => runRel(onExportReport)}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="7 10 12 15 17 10"/>
                <line x1="12" y1="15" x2="12" y2="3"/>
              </svg>
              Exportar Apontamentos (Excel)
            </button>
          </div>
        )}
      </div>

      {n > 0 ? (
        <div className="toolbar-sel-info">
          <span className="toolbar-sel-badge">{n}</span>
          dia{n !== 1 ? 's' : ''} selecionado{n !== 1 ? 's' : ''}
          <button className="toolbar-sel-clear" onClick={onClearSelection} title="Limpar seleção">×</button>
        </div>
      ) : (
        isAdmin && (
          <span className="toolbar-sel-hint">
            Clique no cabeçalho dos dias para selecioná-los
          </span>
        )
      )}
    </div>
  )
}
