import React, { useState, useRef, useEffect } from 'react'
import { useAuth } from '../contexts/AuthContext'
import './TopBar.css'

type Tab = 'alocacao' | 'planning' | 'users' | 'profile'

interface Props {
  activeTab: Tab
  onTabChange: (t: Tab) => void
}

export default function TopBar({ activeTab, onTabChange }: Props) {
  const { user, logout } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const [logoFailed, setLogoFailed] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const initials = user
    ? user.name.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase()
    : '?'

  return (
    <header className="topbar">
      <div className="topbar-left">
        <div className="topbar-logo">
          {logoFailed ? (
            <>
              <svg width="28" height="28" viewBox="0 0 60 48" fill="none">
                <g transform="rotate(18, 30, 24)">
                  <ellipse cx="30" cy="24" rx="26" ry="14" stroke="rgba(255,255,255,0.5)" strokeWidth="3.5" fill="none" strokeLinecap="round"/>
                </g>
                <g transform="rotate(-4, 30, 24)">
                  <ellipse cx="30" cy="24" rx="25" ry="13" stroke="#22D3D3" strokeWidth="3" fill="none" strokeLinecap="round"/>
                </g>
                <g transform="rotate(-22, 30, 24)">
                  <ellipse cx="30" cy="24" rx="26" ry="14" stroke="#60a5fa" strokeWidth="4" fill="none" strokeLinecap="round"/>
                </g>
              </svg>
              <div className="topbar-brand">
                <span className="topbar-brand-name">ocean</span>
                <span className="topbar-brand-sub">TECH GROUP</span>
              </div>
            </>
          ) : (
            <img
              src="/logo.png"
              alt="Ocean Tech Group"
              className="topbar-logo-img"
              onError={() => setLogoFailed(true)}
            />
          )}
        </div>

        <div className="topbar-divider" />

        <nav className="topbar-tabs">
          <button
            className={`topbar-tab ${activeTab === 'alocacao' ? 'active' : ''}`}
            onClick={() => onTabChange('alocacao')}
          >
            Alocação
          </button>
          <button
            className={`topbar-tab ${activeTab === 'planning' ? 'active' : ''}`}
            onClick={() => onTabChange('planning')}
          >
            Programação
          </button>
          {user?.role === 'admin' && (
            <button
              className={`topbar-tab ${activeTab === 'users' ? 'active' : ''}`}
              onClick={() => onTabChange('users')}
            >
              Usuários
            </button>
          )}
        </nav>
      </div>

      <div className="topbar-center">
        <span className="topbar-title">Programação de Atividades do Consultor SAP</span>
      </div>

      <div className="topbar-right">
        {user?.role === 'admin' && (
          <span className="topbar-admin-badge">Admin</span>
        )}

        <div className="topbar-user" ref={menuRef}>
          <div
            className="topbar-user-inner"
            onClick={() => setMenuOpen(o => !o)}
          >
            <div className="topbar-avatar">{initials}</div>
            <div className="topbar-user-info">
              <span className="topbar-user-name">{user?.name}</span>
              <span className="topbar-user-role">{user?.specialty || (user?.role === 'admin' ? 'Administrador' : 'Usuário')}</span>
            </div>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ marginLeft: 4, opacity: 0.6 }}>
              <path d="M2 4l4 4 4-4" stroke="white" strokeWidth="1.5" strokeLinecap="round"/>
            </svg>
          </div>

          {menuOpen && (
            <div className="topbar-dropdown">
              <button className="topbar-dd-item" onClick={() => { onTabChange('profile'); setMenuOpen(false) }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
                  <circle cx="12" cy="7" r="4"/>
                </svg>
                Meu perfil
              </button>
              <div className="topbar-dd-divider" />
              <button className="topbar-dd-item topbar-dd-logout" onClick={logout}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                  <polyline points="16 17 21 12 16 7"/>
                  <line x1="21" y1="12" x2="9" y2="12"/>
                </svg>
                Sair
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
