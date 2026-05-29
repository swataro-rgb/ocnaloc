import React, { useState } from 'react'
import { DndProvider } from 'react-dnd'
import { HTML5Backend } from 'react-dnd-html5-backend'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import HubLayout, { type AppView } from './layouts/HubLayout'
import HubPage from './pages/HubPage'
import PlanningPage from './pages/PlanningPage'
import ConsultorPage from './pages/ConsultorPage'
import LoginPage from './pages/LoginPage'
import UserManagementPage from './pages/UserManagementPage'
import ProfilePage from './pages/ProfilePage'
import ApontamentoPage from './pages/ApontamentoPage'
import './App.css'

function AppInner() {
  const { user, loading } = useAuth()
  const [activeView, setActiveView] = useState<AppView>('hub')

  if (loading) {
    return (
      <div className="app-loading">
        <div className="app-loading-dot" />
        <span>Carregando…</span>
      </div>
    )
  }

  if (!user) return <LoginPage />

  const ganttBase = import.meta.env.VITE_DASH_URL || 'http://localhost:8050'
  const ganttSrc = user.role === 'admin'
    ? ganttBase
    : `${ganttBase}?consultant=${encodeURIComponent(user.consultant_name || '')}`

  return (
    <DndProvider backend={HTML5Backend}>
      <HubLayout activeView={activeView} onNavigate={setActiveView}>
        {activeView === 'hub' && (
          <HubPage onOpenApp={setActiveView} />
        )}

        {activeView === 'alocacao' && (user.role === 'admin' || user.allowed_apps?.includes('alocacao')) && (
          <iframe
            src={ganttSrc}
            title="Alocação de Consultores"
            className="hub-app-frame"
            frameBorder="0"
          />
        )}

        {activeView === 'alocacao' && user.role !== 'admin' && !user.allowed_apps?.includes('alocacao') && (
          <div className="hub-app-scroll hub-access-denied">
            <p>Você não tem acesso ao app Alocação.</p>
          </div>
        )}

        {activeView === 'planning' && (user.role === 'admin' || user.allowed_apps?.includes('planning')) && (
          <PlanningPage />
        )}

        {activeView === 'planning' && user.role !== 'admin' && !user.allowed_apps?.includes('planning') && (
          <div className="hub-app-scroll hub-access-denied">
            <p>Você não tem acesso ao app Programação.</p>
          </div>
        )}

        {activeView === 'consultor' && (user.role === 'admin' || user.allowed_apps?.includes('consultor')) && (
          <ConsultorPage />
        )}

        {activeView === 'consultor' && user.role !== 'admin' && !user.allowed_apps?.includes('consultor') && (
          <div className="hub-app-scroll hub-access-denied">
            <p>Você não tem acesso ao app Gantt Geral.</p>
          </div>
        )}

        {activeView === 'apontamento' && user.role !== 'admin' && user.allowed_apps?.includes('apontamento') && (
          <div className="hub-app-scroll">
            <ApontamentoPage />
          </div>
        )}

        {activeView === 'apontamento' && (user.role === 'admin' || !user.allowed_apps?.includes('apontamento')) && (
          <div className="hub-app-scroll hub-access-denied">
            <p>
              {user.role === 'admin'
                ? 'O app Apontamento não está disponível para o perfil Administrador.'
                : 'Você não tem acesso ao app Apontamento.'}
            </p>
          </div>
        )}

        {activeView === 'users' && user.role === 'admin' && (
          <div className="hub-app-scroll">
            <UserManagementPage />
          </div>
        )}

        {activeView === 'profile' && (
          <div className="hub-app-scroll">
            <ProfilePage />
          </div>
        )}
      </HubLayout>
    </DndProvider>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <AppInner />
    </AuthProvider>
  )
}
