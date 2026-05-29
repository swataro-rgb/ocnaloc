import React, { useState, useRef, useEffect } from 'react'
import { useAuth } from '../contexts/AuthContext'
import './HubLayout.css'

function OceanLogo({ size = 36 }: { size?: number }) {
  const [failed, setFailed] = useState(false)
  if (!failed) {
    return (
      <img
        src="/logo.png"
        alt="Ocean Tech Group"
        style={{ height: size, width: 'auto', objectFit: 'contain' }}
        onError={() => setFailed(true)}
      />
    )
  }
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none">
      <circle cx="18" cy="18" r="18" fill="url(#grad-logo2)"/>
      <defs>
        <linearGradient id="grad-logo2" x1="0" y1="0" x2="36" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1a6bff"/>
          <stop offset="100%" stopColor="#0097b2"/>
        </linearGradient>
      </defs>
      <path d="M7 20 Q10 16 13 20 Q16 24 19 20 Q22 16 25 20 Q27 22 29 20"
            stroke="white" strokeWidth="2" fill="none" strokeLinecap="round"/>
    </svg>
  )
}

export type AppView = 'hub' | 'alocacao' | 'planning' | 'consultor' | 'apontamento' | 'users' | 'profile'

interface Props {
  activeView: AppView
  onNavigate: (v: AppView) => void
  children: React.ReactNode
}

const NAV_ITEMS: { view: AppView; label: string; icon: React.ReactNode }[] = [
  {
    view: 'hub',
    label: 'Dashboard',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/>
        <rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>
      </svg>
    ),
  },
  {
    view: 'hub',
    label: 'Aplicativos',
    icon: (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>
      </svg>
    ),
  },
]

const APP_ITEMS: { view: AppView; label: string; icon: React.ReactNode }[] = [
  {
    view: 'alocacao',
    label: 'Alocação',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/>
        <line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>
      </svg>
    ),
  },
  {
    view: 'planning',
    label: 'Programação',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/>
        <line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
      </svg>
    ),
  },
  {
    view: 'consultor',
    label: 'Gantt Geral',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
        <circle cx="12" cy="7" r="4"/>
        <line x1="8" y1="13" x2="16" y2="13"/>
      </svg>
    ),
  },
  {
    view: 'apontamento',
    label: 'Apontamento',
    icon: (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
      </svg>
    ),
  },
]

export default function HubLayout({ activeView, onNavigate, children }: Props) {
  const { user, logout } = useAuth()
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const userMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const initials = user
    ? user.name.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase()
    : '?'

  const isHubActive = activeView === 'hub'

  return (
    <div className="hub-shell">
      {/* ── Sidebar ────────────────────────────────── */}
      <aside className="hub-sidebar">
        {/* Logo */}
        <div className="hub-logo">
          <div className="hub-logo-icon">
            <OceanLogo size={38} />
          </div>
          <div className="hub-logo-text">
            <span className="hub-logo-name">OceanIA</span>
            <span className="hub-logo-sub">Ocean Inteligência Artificial</span>
          </div>
        </div>

        {/* Nav */}
        <nav className="hub-nav">
          <p className="hub-nav-label">Plataforma</p>
          {NAV_ITEMS.map((item, i) => (
            <button
              key={i}
              className={`hub-nav-item ${isHubActive && item.view === 'hub' && i === 0 ? 'hub-nav-active' : ''}`}
              onClick={() => onNavigate(item.view)}
            >
              <span className="hub-nav-icon">{item.icon}</span>
              {item.label}
            </button>
          ))}

          <p className="hub-nav-label" style={{ marginTop: 24 }}>Meus Apps</p>
          {APP_ITEMS.filter(item => {
            // Admin não tem acesso ao app Apontamento
            if (item.view === 'apontamento' && user?.role === 'admin') return false
            return user?.role === 'admin' || user?.allowed_apps?.includes(item.view)
          }).map((item) => (
            <button
              key={item.view}
              className={`hub-nav-item ${activeView === item.view ? 'hub-nav-active' : ''}`}
              onClick={() => onNavigate(item.view)}
            >
              <span className="hub-nav-icon">{item.icon}</span>
              {item.label}
            </button>
          ))}

          {user?.role === 'admin' && (
            <>
              <p className="hub-nav-label" style={{ marginTop: 24 }}>Administração</p>
              <button
                className={`hub-nav-item ${activeView === 'users' ? 'hub-nav-active' : ''}`}
                onClick={() => onNavigate('users')}
              >
                <span className="hub-nav-icon">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
                    <circle cx="9" cy="7" r="4"/>
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
                    <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
                  </svg>
                </span>
                Usuários
              </button>
            </>
          )}
        </nav>

        {/* Bottom */}
        <div className="hub-sidebar-bottom">
          <div className="hub-user-card" ref={userMenuRef}>
            <div className="hub-user-row" onClick={() => setUserMenuOpen(o => !o)}>
              <div className="hub-user-avatar">{initials}</div>
              <div className="hub-user-info">
                <span className="hub-user-name">{user?.name}</span>
                <span className="hub-user-role">
                  {user?.role === 'admin' ? 'Administrador' : user?.specialty || 'Usuário'}
                </span>
              </div>
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" className="hub-user-chevron">
                <path d="M2 4l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
              </svg>
            </div>

            {userMenuOpen && (
              <div className="hub-user-menu">
                <button className="hub-user-menu-item" onClick={() => { onNavigate('profile'); setUserMenuOpen(false) }}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>
                  </svg>
                  Meu perfil
                </button>
                <div className="hub-user-menu-divider"/>
                <button className="hub-user-menu-item hub-user-menu-logout" onClick={logout}>
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                    <polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>
                  </svg>
                  Sair
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* ── Main content ───────────────────────────── */}
      <div className="hub-main">
        {children}
      </div>
    </div>
  )
}
