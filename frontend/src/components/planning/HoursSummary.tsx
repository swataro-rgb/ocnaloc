import React from 'react'
import './HoursSummary.css'

interface Props {
  plannedHours: number
  scheduledHours: number
  periodLabel: string   // ex: 'NA SEMANA', 'NO MÊS', 'NO DIA', 'NO ANO'
}

export default function HoursSummary({ plannedHours, scheduledHours, periodLabel }: Props) {
  const pct = plannedHours > 0
    ? Math.min(100, Math.round(scheduledHours / plannedHours * 100))
    : 0

  return (
    <div className="hours-summary">
      <div className="hours-card">
        <span className="hours-label">PLANEJADAS {periodLabel}</span>
        <span className="hours-value">{plannedHours.toFixed(0)}h</span>
      </div>
      <div className="hours-card hours-card--blue">
        <span className="hours-label">PROGRAMADAS {periodLabel}</span>
        <span className="hours-value">{scheduledHours.toFixed(1)}h</span>
        <div className="hours-progress-bar">
          <div className="hours-progress-fill" style={{ width: `${pct}%` }} />
        </div>
        <span className="hours-progress-label">{pct}%</span>
      </div>
    </div>
  )
}
