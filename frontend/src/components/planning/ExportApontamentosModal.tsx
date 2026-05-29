import React, { useState } from 'react'
import './ScenarioModals.css'

interface Props {
  consultantFilter?: string         // perfil user — força esse consultor
  isAdmin?: boolean
  consultantOptions?: string[]
  defaultConsultant?: string
  onClose: () => void
}

export default function ExportApontamentosModal({
  consultantFilter, isAdmin = false, consultantOptions = [], defaultConsultant = '', onClose,
}: Props) {
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo,   setDateTo]   = useState('')
  const [adminCons, setAdminCons] = useState<string>(defaultConsultant)
  const [busy,     setBusy]     = useState(false)
  const [error,    setError]    = useState('')

  const effectiveConsultant = isAdmin ? (adminCons || undefined) : consultantFilter

  async function handleExport() {
    if (!dateFrom || !dateTo) { setError('Informe a data início e a data fim.'); return }
    if (dateTo < dateFrom)    { setError('Data fim deve ser maior ou igual à data início.'); return }
    setBusy(true); setError('')
    try {
      const token  = localStorage.getItem('auth_token') ?? ''
      const params = new URLSearchParams({ date_from: dateFrom, date_to: dateTo })
      if (effectiveConsultant) params.set('consultant', effectiveConsultant)
      const apiRoot = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
      const endpoint = `${apiRoot}/api/planning-apontamentos/export?${params.toString()}`
      const resp = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!resp.ok) {
        setError('Erro ao gerar arquivo.')
        setBusy(false)
        return
      }
      const blob = await resp.blob()
      const blobUrl = URL.createObjectURL(blob)
      const a    = document.createElement('a')
      a.href     = blobUrl
      a.download = `apontamentos_${dateFrom}_a_${dateTo}.xlsx`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(blobUrl)
      onClose()
    } catch {
      setError('Erro ao gerar arquivo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="sc-overlay" onClick={e => e.target === e.currentTarget && !busy && onClose()}>
      <div className="sc-box">
        <div className="sc-header">
          <span className="sc-title">📥 Exportar Apontamentos (Excel)</span>
          <button className="sc-close" onClick={onClose} disabled={busy}>×</button>
        </div>

        <div className="sc-body">
          <div className="sc-field">
            <label className="sc-label">Data Início</label>
            <input
              type="date" className="sc-input"
              value={dateFrom}
              onChange={e => { setDateFrom(e.target.value); setError('') }}
              disabled={busy}
            />
          </div>
          <div className="sc-field">
            <label className="sc-label">Data Fim</label>
            <input
              type="date" className="sc-input"
              value={dateTo}
              onChange={e => { setDateTo(e.target.value); setError('') }}
              disabled={busy}
            />
          </div>

          {isAdmin && (
            <div className="sc-field">
              <label className="sc-label">Consultor</label>
              <select
                className="sc-input"
                value={adminCons}
                onChange={e => { setAdminCons(e.target.value); setError('') }}
                disabled={busy}
              >
                <option value="">Todos</option>
                {consultantOptions.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          )}

          {error && <div className="sc-error-banner">{error}</div>}

          <div style={{ fontSize: 12, color: 'rgba(255,255,255,.4)', lineHeight: 1.5 }}>
            O arquivo conterá: <strong style={{ color: 'rgba(255,255,255,.7)' }}>Consultor, Cliente, Projeto, Etapa, Data, Hora Inicial, Hora Final, Total de Horas</strong>
            {effectiveConsultant
              ? <><br/>Filtrando por consultor: <strong style={{ color: '#93c5fd' }}>{effectiveConsultant}</strong></>
              : isAdmin && <><br/>Sem filtro de consultor — incluirá <strong style={{ color: '#93c5fd' }}>todos</strong>.</>}
          </div>
        </div>

        <div className="sc-footer">
          <button className="sc-btn sc-btn--cancel" onClick={onClose} disabled={busy}>Cancelar</button>
          <button className="sc-btn sc-btn--save" onClick={handleExport} disabled={busy || !dateFrom || !dateTo}>
            {busy ? <span className="sc-spinner" /> : '📥'} Baixar Excel
          </button>
        </div>
      </div>
    </div>
  )
}
