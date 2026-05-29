import React, { useState, useEffect, useRef } from 'react'
import { api } from '../../api'
import type { Scenario, ScheduledActivity } from '../../types'
import './ScenarioModals.css'

// ── Modal Salvar ──────────────────────────────────────────────────────────────

interface SaveProps {
  consultant: string | null
  activityCount: number
  onSave: (name: string) => Promise<void>
  onClose: () => void
}

export function SaveScenarioModal({ consultant, activityCount, onSave, onClose }: SaveProps) {
  const [name, setName]     = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError]   = useState('')
  const inputRef            = useRef<HTMLInputElement>(null)

  useEffect(() => { inputRef.current?.focus() }, [])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) { setError('Digite um nome para o cenário.'); return }
    setSaving(true); setError('')
    try {
      await onSave(trimmed)
    } catch {
      setError('Erro ao salvar cenário.')
      setSaving(false)
    }
  }

  return (
    <div className="sc-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="sc-box">
        <div className="sc-header">
          <span className="sc-title">💾 Salvar Cenário</span>
          <button className="sc-close" onClick={onClose}>×</button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="sc-body">
            <div className="sc-scope">
              <span className="sc-scope-label">Escopo:</span>
              <span className="sc-scope-value">{consultant ?? 'Todos os consultores'}</span>
              <span className="sc-scope-count">{activityCount} atividade{activityCount !== 1 ? 's' : ''}</span>
            </div>

            <div className="sc-field">
              <label className="sc-label">Nome do cenário</label>
              <input
                ref={inputRef}
                className="sc-input"
                value={name}
                onChange={e => { setName(e.target.value); setError('') }}
                placeholder="Ex: Cenário Otimista Junho"
                maxLength={120}
                disabled={saving}
              />
              {error && <span className="sc-error">{error}</span>}
            </div>
          </div>

          <div className="sc-footer">
            <button type="button" className="sc-btn sc-btn--cancel" onClick={onClose} disabled={saving}>
              Cancelar
            </button>
            <button type="submit" className="sc-btn sc-btn--save" disabled={saving || !name.trim()}>
              {saving ? <span className="sc-spinner" /> : '💾'} Salvar
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// ── Modal Abrir ───────────────────────────────────────────────────────────────

interface OpenProps {
  onLoad: (id: number, name: string) => Promise<void>
  onClose: () => void
}

export function OpenScenarioModal({ onLoad, onClose }: OpenProps) {
  const [scenarios, setScenarios]     = useState<Scenario[]>([])
  const [loading, setLoading]         = useState(true)
  const [loadingId, setLoadingId]     = useState<number | null>(null)
  const [deletingId, setDeletingId]   = useState<number | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<Scenario | null>(null)
  const [error, setError]             = useState('')

  useEffect(() => { fetchScenarios() }, [])

  async function fetchScenarios() {
    setLoading(true)
    try {
      setScenarios(await api.listScenarios())
    } catch {
      setError('Erro ao carregar cenários.')
    } finally {
      setLoading(false)
    }
  }

  async function handleLoad(s: Scenario) {
    setLoadingId(s.id); setError('')
    try {
      await onLoad(s.id, s.name)
    } catch {
      setError('Erro ao carregar cenário.')
      setLoadingId(null)
    }
  }

  async function handleDelete(s: Scenario) {
    setDeletingId(s.id); setConfirmDelete(null); setError('')
    try {
      await api.deleteScenario(s.id)
      setScenarios(prev => prev.filter(x => x.id !== s.id))
    } catch {
      setError('Erro ao excluir cenário.')
    } finally {
      setDeletingId(null)
    }
  }

  function formatDate(iso: string) {
    try {
      const d = new Date(iso)
      return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    } catch { return iso }
  }

  return (
    <div className="sc-overlay" onClick={e => e.target === e.currentTarget && !loadingId && onClose()}>
      <div className="sc-box sc-box--open">
        <div className="sc-header">
          <span className="sc-title">📂 Abrir Cenário</span>
          <button className="sc-close" onClick={onClose} disabled={!!loadingId}>×</button>
        </div>

        <div className="sc-body sc-body--list">
          {error && <div className="sc-error-banner">{error}</div>}

          {loading ? (
            <div className="sc-empty">
              <span className="sc-spinner sc-spinner--lg" />
              <span>Carregando cenários…</span>
            </div>
          ) : scenarios.length === 0 ? (
            <div className="sc-empty">
              <span className="sc-empty-icon">📋</span>
              <span>Nenhum cenário salvo ainda.</span>
              <span className="sc-empty-hint">Use "Salvar" para guardar o estado atual da programação.</span>
            </div>
          ) : (
            <div className="sc-list">
              {scenarios.map(s => (
                <div key={s.id} className={`sc-item${loadingId === s.id ? ' sc-item--loading' : ''}`}>
                  <div className="sc-item-info">
                    <span className="sc-item-name">{s.name}</span>
                    <div className="sc-item-meta">
                      <span className="sc-item-consultant">{s.consultant ?? 'Todos'}</span>
                      <span className="sc-item-dot">·</span>
                      <span className="sc-item-count">{s.activity_count} atividade{s.activity_count !== 1 ? 's' : ''}</span>
                      <span className="sc-item-dot">·</span>
                      <span className="sc-item-date">{formatDate(s.created_at)}</span>
                    </div>
                  </div>
                  <div className="sc-item-actions">
                    <button
                      className="sc-btn sc-btn--load"
                      onClick={() => handleLoad(s)}
                      disabled={!!loadingId || !!deletingId}
                    >
                      {loadingId === s.id ? <span className="sc-spinner" /> : '▶ Abrir'}
                    </button>
                    <button
                      className="sc-btn sc-btn--del"
                      onClick={() => setConfirmDelete(s)}
                      disabled={!!loadingId || deletingId === s.id}
                      title="Excluir cenário"
                    >
                      {deletingId === s.id ? <span className="sc-spinner sc-spinner--red" /> : '✕'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="sc-footer">
          <button className="sc-btn sc-btn--cancel" onClick={onClose} disabled={!!loadingId}>
            Fechar
          </button>
        </div>
      </div>

      {confirmDelete && (
        <div className="sc-confirm-overlay" onClick={() => setConfirmDelete(null)}>
          <div className="sc-confirm" onClick={e => e.stopPropagation()}>
            <p className="sc-confirm-msg">
              Excluir o cenário <strong>"{confirmDelete.name}"</strong>? Esta ação não pode ser desfeita.
            </p>
            <div className="sc-confirm-actions">
              <button className="sc-btn sc-btn--cancel" onClick={() => setConfirmDelete(null)}>Cancelar</button>
              <button className="sc-btn sc-btn--danger" onClick={() => handleDelete(confirmDelete)}>Excluir</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
