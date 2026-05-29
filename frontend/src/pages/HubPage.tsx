import React, { useState } from 'react'
import type { AppView } from '../layouts/HubLayout'
import { useAuth } from '../contexts/AuthContext'
import './HubPage.css'

interface AppCard {
  id: AppView
  name: string
  description: string
  icon: React.ReactNode
  color: string
  tags: string[]
}

const APPS: AppCard[] = [
  {
    id: 'alocacao',
    name: 'Alocação de Consultores',
    description: 'Visualize e gerencie a alocação dos consultores em projetos e etapas com o painel Gantt interativo.',
    color: '#1a6bff',
    tags: ['Gantt', 'Projetos', 'Consultores'],
    icon: (
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
        <rect x="4" y="8" width="14" height="4" rx="2" fill="white" fillOpacity=".9"/>
        <rect x="4" y="14" width="20" height="4" rx="2" fill="white" fillOpacity=".7"/>
        <rect x="4" y="20" width="10" height="4" rx="2" fill="white" fillOpacity=".5"/>
        <rect x="2" y="6" width="2" height="20" rx="1" fill="white" fillOpacity=".4"/>
        <rect x="2" y="26" width="28" height="2" rx="1" fill="white" fillOpacity=".4"/>
      </svg>
    ),
  },
  {
    id: 'planning',
    name: 'Programação de Atividades',
    description: 'Planeje e agende as atividades dos consultores com calendário drag-and-drop e controle de horas.',
    color: '#7c3aed',
    tags: ['Calendário', 'Agendamento', 'Horas'],
    icon: (
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
        <rect x="4" y="6" width="24" height="22" rx="3" stroke="white" strokeWidth="2" fill="none" strokeOpacity=".5"/>
        <line x1="4" y1="13" x2="28" y2="13" stroke="white" strokeWidth="1.5" strokeOpacity=".6"/>
        <line x1="11" y1="4" x2="11" y2="9" stroke="white" strokeWidth="2" strokeLinecap="round" strokeOpacity=".8"/>
        <line x1="21" y1="4" x2="21" y2="9" stroke="white" strokeWidth="2" strokeLinecap="round" strokeOpacity=".8"/>
        <circle cx="11" cy="20" r="2.5" fill="white" fillOpacity=".9"/>
        <circle cx="19" cy="20" r="2.5" fill="white" fillOpacity=".5"/>
        <circle cx="11" cy="26" r="2.5" fill="white" fillOpacity=".3"/>
      </svg>
    ),
  },
  {
    id: 'consultor',
    name: 'Gantt Geral',
    description: 'Visualize a programação de horas de todos os consultores em formato Gantt com barras coloridas por volume de horas.',
    color: '#0891b2',
    tags: ['Gantt', 'Consultor', 'Horas'],
    icon: (
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
        <circle cx="16" cy="10" r="5" stroke="white" strokeWidth="2" fill="none" strokeOpacity=".8"/>
        <path d="M6 28v-2a6 6 0 0 1 6-6h8a6 6 0 0 1 6 6v2" stroke="white" strokeWidth="2" strokeLinecap="round" fill="none" strokeOpacity=".6"/>
        <rect x="4" y="17" width="8" height="3" rx="1.5" fill="white" fillOpacity=".7"/>
        <rect x="4" y="22" width="14" height="3" rx="1.5" fill="white" fillOpacity=".5"/>
        <rect x="4" y="27" width="10" height="3" rx="1.5" fill="white" fillOpacity=".35"/>
      </svg>
    ),
  },
  {
    id: 'apontamento',
    name: 'Apontamento de Horas',
    description: 'Registre as horas trabalhadas por atividade, com cálculo automático de Horas Realizadas e Horas Representadas.',
    color: '#0f2147',
    tags: ['Apontamento', 'Horas', 'Atividades'],
    icon: (
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
        <circle cx="16" cy="16" r="11" stroke="white" strokeWidth="2" fill="none" strokeOpacity=".7"/>
        <polyline points="16 9 16 16 21 19" stroke="white" strokeWidth="2" strokeLinecap="round" strokeOpacity=".9"/>
        <circle cx="16" cy="16" r="1.5" fill="white" fillOpacity=".9"/>
      </svg>
    ),
  },
]

interface Props {
  onOpenApp: (v: AppView) => void
}

export default function HubPage({ onOpenApp }: Props) {
  const [tab, setTab] = useState<'ativos' | 'biblioteca'>('ativos')
  const { user } = useAuth()

  const visibleApps = APPS.filter(app => {
    // Admin não tem acesso ao app Apontamento
    if (app.id === 'apontamento' && user?.role === 'admin') return false
    return user?.role === 'admin' || user?.allowed_apps?.includes(app.id)
  })

  return (
    <div className="hub-page">
      {/* ── Top breadcrumb ──────────────────── */}
      <div className="hub-page-topbar">
        <div className="hub-page-breadcrumb">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/>
            <rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>
          </svg>
          Meus Apps
        </div>
      </div>

      {/* ── Content ─────────────────────────── */}
      <div className="hub-page-content">
        <div className="hub-page-header">
          <h1 className="hub-page-title">App Marketplace</h1>
          <p className="hub-page-subtitle">
            Explore e gerencie aplicativos que melhoram suas operações diárias.
          </p>
        </div>

        {/* Tabs */}
        <div className="hub-page-tabs">
          <button
            className={`hub-page-tab ${tab === 'ativos' ? 'hub-page-tab-active' : ''}`}
            onClick={() => setTab('ativos')}
          >
            Apps Ativos
          </button>
          <button
            className={`hub-page-tab ${tab === 'biblioteca' ? 'hub-page-tab-active' : ''}`}
            onClick={() => setTab('biblioteca')}
          >
            Biblioteca
          </button>
        </div>

        {/* Section title */}
        <div className="hub-section">
          <h2 className="hub-section-title">Meus Apps</h2>
          <p className="hub-section-desc">
            Visualize e gerencie os aplicativos atualmente ativos em seu ambiente.
          </p>
        </div>

        {/* Cards */}
        <div className="hub-cards-grid">
          {visibleApps.map(app => (
            <div
              key={app.id}
              className="hub-app-card"
              onClick={() => onOpenApp(app.id)}
              role="button"
              tabIndex={0}
              onKeyDown={e => e.key === 'Enter' && onOpenApp(app.id)}
            >
              <div className="hub-app-card-icon" style={{ background: app.color }}>
                {app.icon}
              </div>
              <h3 className="hub-app-card-name">{app.name}</h3>
              <p className="hub-app-card-desc">{app.description}</p>
              <div className="hub-app-card-tags">
                {app.tags.map(tag => (
                  <span key={tag} className="hub-app-tag">{tag}</span>
                ))}
              </div>
              <button
                className="hub-app-open-btn"
                onClick={e => { e.stopPropagation(); onOpenApp(app.id) }}
              >
                Abrir
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
