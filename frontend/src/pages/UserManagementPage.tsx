import React, { useState, useEffect } from 'react'
import { api } from '../api'
import type { User, UserCreate, UserUpdate } from '../types'
import './UserManagementPage.css'

const ALL_APPS = ['alocacao', 'planning', 'consultor']
const APP_LABELS: Record<string, string> = {
  alocacao:  'Alocação',
  planning:  'Programação',
  consultor: 'Gantt Geral',
}

const EMPTY_FORM: UserCreate = {
  email: '', name: '', specialty: '', birthdate: '',
  password: '', role: 'user', consultant_name: '',
}

export default function UserManagementPage() {
  const [users, setUsers]           = useState<User[]>([])
  const [loading, setLoading]       = useState(true)
  const [modal, setModal]           = useState<'create' | 'edit' | 'password' | null>(null)
  const [selected, setSelected]     = useState<User | null>(null)
  const [form, setForm]             = useState<UserCreate>(EMPTY_FORM)
  const [formApps, setFormApps]     = useState<string[]>(ALL_APPS)
  const [newPw, setNewPw]           = useState('')
  const [error, setError]           = useState('')
  const [saving, setSaving]         = useState(false)
  const [deleteConfirm, setDeleteConfirm] = useState<User | null>(null)
  const [cloneSource,   setCloneSource]   = useState<string>('')

  const load = () => {
    setLoading(true)
    api.listUsers().then(setUsers).finally(() => setLoading(false))
  }

  useEffect(() => { load() }, [])

  const openCreate = () => {
    setSelected(null)
    setForm(EMPTY_FORM)
    setFormApps(ALL_APPS)
    setCloneSource('')
    setError('')
    setModal('create')
  }

  const openClone = (u: User) => {
    setSelected(null)
    setForm({
      email: '', name: '',
      specialty: u.specialty || '',
      birthdate: '',
      password: '',
      role: u.role,
      consultant_name: '',
    })
    setFormApps(u.allowed_apps?.length ? [...u.allowed_apps] : ALL_APPS)
    setCloneSource(u.name)
    setError('')
    setModal('create')
  }

  const openEdit = (u: User) => {
    setSelected(u)
    setForm({
      email: u.email, name: u.name,
      specialty: u.specialty || '', birthdate: u.birthdate || '',
      password: '', role: u.role,
      consultant_name: u.consultant_name || '',
    })
    setFormApps(u.allowed_apps?.length ? u.allowed_apps : ALL_APPS)
    setError('')
    setModal('edit')
  }

  const openPassword = (u: User) => {
    setSelected(u)
    setNewPw('')
    setError('')
    setModal('password')
  }

  const closeModal = () => { setModal(null); setSelected(null); setCloneSource(''); setError('') }

  const toggleApp = (appId: string) => {
    setFormApps(prev =>
      prev.includes(appId) ? prev.filter(a => a !== appId) : [...prev, appId]
    )
  }

  const handleSave = async () => {
    setError('')
    setSaving(true)
    try {
      if (modal === 'create') {
        await api.createUser({ ...form, allowed_apps: formApps })
      } else if (modal === 'edit' && selected) {
        const upd: UserUpdate = {
          email: form.email, name: form.name,
          specialty: form.specialty || undefined,
          birthdate: form.birthdate || undefined,
          role: form.role,
          consultant_name: form.consultant_name || undefined,
          allowed_apps: formApps,
        }
        await api.updateUser(selected.id, upd)
      }
      load()
      closeModal()
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Erro ao salvar')
    } finally {
      setSaving(false)
    }
  }

  const handleResetPw = async () => {
    if (!selected) return
    setError('')
    setSaving(true)
    try {
      await api.resetPassword(selected.id, newPw)
      closeModal()
    } catch (err: any) {
      setError(err?.response?.data?.detail || 'Erro ao redefinir senha')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (u: User) => {
    try {
      await api.deleteUser(u.id)
      setDeleteConfirm(null)
      load()
    } catch (err: any) {
      alert(err?.response?.data?.detail || 'Erro ao remover usuário')
    }
  }

  const handleToggleActive = async (u: User) => {
    try {
      await api.updateUser(u.id, { active: !u.active })
      load()
    } catch (err: any) {
      alert(err?.response?.data?.detail || 'Erro')
    }
  }

  const f = (field: keyof UserCreate) => (
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm(prev => ({ ...prev, [field]: e.target.value }))
  )

  return (
    <div className="um-page">
      <div className="um-header">
        <div>
          <h2 className="um-title">Gestão de Usuários</h2>
          <p className="um-subtitle">{users.length} usuário(s) cadastrado(s)</p>
        </div>
        <button className="um-btn-primary" onClick={openCreate}>+ Novo usuário</button>
      </div>

      {loading ? (
        <div className="um-loading">Carregando…</div>
      ) : (
        <div className="um-table-wrap">
          <table className="um-table">
            <thead>
              <tr>
                <th>Nome</th>
                <th>E-mail</th>
                <th>Especialidade</th>
                <th>Consultor vinculado</th>
                <th>Perfil</th>
                <th>Apps</th>
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {users.map(u => (
                <tr key={u.id} className={u.active ? '' : 'um-row-inactive'}>
                  <td className="um-name">
                    <div className="um-avatar">{u.name.charAt(0).toUpperCase()}</div>
                    <span>{u.name}</span>
                  </td>
                  <td>{u.email}</td>
                  <td>{u.specialty || <span className="um-empty">—</span>}</td>
                  <td>{u.consultant_name || <span className="um-empty">—</span>}</td>
                  <td>
                    <span className={`um-badge um-badge-${u.role}`}>
                      {u.role === 'admin' ? 'Admin' : 'Usuário'}
                    </span>
                  </td>
                  <td>
                    <div className="um-apps-chips">
                      {u.role === 'admin' ? (
                        <span className="um-app-chip um-app-chip--all">Todos</span>
                      ) : ALL_APPS.map(appId => (
                        <span
                          key={appId}
                          className={`um-app-chip ${u.allowed_apps?.includes(appId) ? 'um-app-chip--on' : 'um-app-chip--off'}`}
                        >
                          {APP_LABELS[appId]}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td>
                    <button
                      className={`um-toggle ${u.active ? 'um-toggle-on' : 'um-toggle-off'}`}
                      onClick={() => handleToggleActive(u)}
                      title={u.active ? 'Desativar' : 'Ativar'}
                    >
                      {u.active ? 'Ativo' : 'Inativo'}
                    </button>
                  </td>
                  <td className="um-actions">
                    <button className="um-btn-icon" title="Editar" onClick={() => openEdit(u)}>✏️</button>
                    <button className="um-btn-icon" title="Duplicar usuário" onClick={() => openClone(u)}>📋</button>
                    <button className="um-btn-icon" title="Redefinir senha" onClick={() => openPassword(u)}>🔑</button>
                    <button className="um-btn-icon um-btn-danger" title="Excluir" onClick={() => setDeleteConfirm(u)}>🗑️</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create / Edit modal */}
      {(modal === 'create' || modal === 'edit') && (
        <div className="um-overlay" onClick={closeModal}>
          <div className="um-modal" onClick={e => e.stopPropagation()}>
            <h3>
              {modal === 'create'
                ? (cloneSource ? `📋 Novo usuário (cópia de ${cloneSource})` : 'Novo usuário')
                : 'Editar usuário'}
            </h3>

            <div className="um-form-grid">
              <label>Nome completo *
                <input value={form.name} onChange={f('name')} placeholder="Nome" />
              </label>
              <label>E-mail *
                <input type="email" value={form.email} onChange={f('email')} placeholder="email@exemplo.com" />
              </label>
              <label>Especialidade
                <input value={form.specialty} onChange={f('specialty')} placeholder="Ex: Financeiro" />
              </label>
              <label>Data de nascimento
                <input type="date" value={form.birthdate} onChange={f('birthdate')} />
              </label>
              <label>Consultor vinculado
                <input value={form.consultant_name} onChange={f('consultant_name')}
                       placeholder="Nome exato no Excel" />
              </label>
              <label>Perfil
                <select value={form.role} onChange={f('role')}>
                  <option value="user">Usuário</option>
                  <option value="admin">Administrador</option>
                </select>
              </label>
              {modal === 'create' && (
                <label className="um-full">Senha *
                  <input type="password" value={form.password} onChange={f('password')}
                         placeholder="Mínimo 6 caracteres" />
                </label>
              )}
            </div>

            {/* Apps permission toggles — only for non-admin role */}
            {form.role !== 'admin' && (
              <div className="um-apps-section">
                <span className="um-apps-section-label">Apps permitidos</span>
                <div className="um-apps-toggle-row">
                  {ALL_APPS.map(appId => (
                    <button
                      key={appId}
                      type="button"
                      className={`um-app-toggle-btn ${formApps.includes(appId) ? 'active' : ''}`}
                      onClick={() => toggleApp(appId)}
                    >
                      <span className="um-app-toggle-dot" />
                      {APP_LABELS[appId]}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {error && <p className="um-error">{error}</p>}

            <div className="um-modal-actions">
              <button className="um-btn-ghost" onClick={closeModal}>Cancelar</button>
              <button className="um-btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? 'Salvando…' : 'Salvar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset password modal */}
      {modal === 'password' && selected && (
        <div className="um-overlay" onClick={closeModal}>
          <div className="um-modal um-modal-sm" onClick={e => e.stopPropagation()}>
            <h3>Redefinir senha — {selected.name}</h3>
            <label>Nova senha
              <input type="password" value={newPw} onChange={e => setNewPw(e.target.value)}
                     placeholder="Mínimo 6 caracteres" autoFocus />
            </label>
            {error && <p className="um-error">{error}</p>}
            <div className="um-modal-actions">
              <button className="um-btn-ghost" onClick={closeModal}>Cancelar</button>
              <button className="um-btn-primary" onClick={handleResetPw} disabled={saving}>
                {saving ? 'Salvando…' : 'Redefinir'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirm */}
      {deleteConfirm && (
        <div className="um-overlay" onClick={() => setDeleteConfirm(null)}>
          <div className="um-modal um-modal-sm" onClick={e => e.stopPropagation()}>
            <h3>Confirmar exclusão</h3>
            <p className="um-confirm-text">
              Deseja excluir o usuário <strong>{deleteConfirm.name}</strong>? Esta ação não pode ser desfeita.
            </p>
            <div className="um-modal-actions">
              <button className="um-btn-ghost" onClick={() => setDeleteConfirm(null)}>Cancelar</button>
              <button className="um-btn-danger-solid" onClick={() => handleDelete(deleteConfirm)}>Excluir</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
