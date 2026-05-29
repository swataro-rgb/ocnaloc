import React, { useState } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { api } from '../api'
import './ProfilePage.css'

export default function ProfilePage() {
  const { user } = useAuth()
  const [currentPw, setCurrentPw] = useState('')
  const [newPw, setNewPw]         = useState('')
  const [confirm, setConfirm]     = useState('')
  const [error, setError]         = useState('')
  const [success, setSuccess]     = useState('')
  const [saving, setSaving]       = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    if (newPw !== confirm) { setError('As senhas não coincidem'); return }
    if (newPw.length < 6) { setError('Nova senha deve ter no mínimo 6 caracteres'); return }
    setSaving(true)
    try {
      await api.changePassword(currentPw, newPw)
      setSuccess('Senha alterada com sucesso!')
      setCurrentPw(''); setNewPw(''); setConfirm('')
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Erro ao alterar senha')
    } finally {
      setSaving(false)
    }
  }

  if (!user) return null

  return (
    <div className="profile-page">
      <div className="profile-card">
        <div className="profile-avatar">{user.name.charAt(0).toUpperCase()}</div>
        <h2 className="profile-name">{user.name}</h2>
        <p className="profile-email">{user.email}</p>
        <div className="profile-tags">
          <span className={`profile-badge profile-badge-${user.role}`}>
            {user.role === 'admin' ? 'Administrador' : 'Usuário'}
          </span>
          {user.specialty && <span className="profile-badge profile-badge-spec">{user.specialty}</span>}
        </div>

        {user.consultant_name && (
          <div className="profile-info-row">
            <span className="profile-info-label">Consultor vinculado:</span>
            <span className="profile-info-value">{user.consultant_name}</span>
          </div>
        )}
        {user.birthdate && (
          <div className="profile-info-row">
            <span className="profile-info-label">Data de nascimento:</span>
            <span className="profile-info-value">
              {new Date(user.birthdate + 'T00:00:00').toLocaleDateString('pt-BR')}
            </span>
          </div>
        )}

        <hr className="profile-divider" />

        <h3 className="profile-section-title">Alterar senha</h3>
        <form className="profile-form" onSubmit={handleSubmit}>
          <label>Senha atual
            <input type="password" value={currentPw} onChange={e => setCurrentPw(e.target.value)}
                   placeholder="••••••••" autoComplete="current-password" />
          </label>
          <label>Nova senha
            <input type="password" value={newPw} onChange={e => setNewPw(e.target.value)}
                   placeholder="Mínimo 6 caracteres" autoComplete="new-password" />
          </label>
          <label>Confirmar nova senha
            <input type="password" value={confirm} onChange={e => setConfirm(e.target.value)}
                   placeholder="Repita a nova senha" autoComplete="new-password" />
          </label>
          {error   && <p className="profile-error">{error}</p>}
          {success && <p className="profile-success">{success}</p>}
          <button type="submit" className="profile-btn" disabled={saving}>
            {saving ? 'Salvando…' : 'Alterar senha'}
          </button>
        </form>
      </div>
    </div>
  )
}
