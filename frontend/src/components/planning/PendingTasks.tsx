import React, { useRef, useState, useMemo } from 'react'
import { useDrag, useDrop } from 'react-dnd'
import type { Task, ScheduledActivity } from '../../types'
import { projectColor, parseDate, formatDateBR } from '../../utils'
import './PendingTasks.css'

interface Props {
  tasks: Task[]
  consultants: string[]
  selectedConsultant: string
  onConsultantChange: (c: string) => void
  highlightedTaskId: string | null
  onFileUpload: (file: File) => void
  onReturnActivity: (activity: ScheduledActivity) => void
  uploading: boolean
  isAdmin?: boolean
}

export default function PendingTasks({
  tasks, consultants, selectedConsultant, onConsultantChange,
  highlightedTaskId, onFileUpload, onReturnActivity, uploading,
  isAdmin = false,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [filterClient,  setFilterClient]  = useState<string>('')
  const [filterProject, setFilterProject] = useState<string>('')

  const [{ isOver }, dropZone] = useDrop<
    { type: string; activity: ScheduledActivity },
    void,
    { isOver: boolean }
  >({
    accept: 'SCHEDULED_ACTIVITY',
    drop: item => onReturnActivity(item.activity),
    collect: m => ({ isOver: m.isOver() }),
  })

  const pending = tasks
    .filter(t => t.hours_remaining > 0)
    .sort((a, b) => {
      if (!a.end_date && !b.end_date) return 0
      if (!a.end_date) return 1
      if (!b.end_date) return -1
      return a.end_date.localeCompare(b.end_date)
    })

  // Opções dos filtros — derivadas das tarefas pendentes
  const clientOptions = useMemo(
    () => Array.from(new Set(pending.map(t => t.client).filter(Boolean))).sort(),
    [pending]
  )
  const projectOptions = useMemo(
    () => Array.from(new Set(
      pending
        .filter(t => !filterClient || t.client === filterClient)
        .map(t => t.project)
        .filter(Boolean)
    )).sort(),
    [pending, filterClient]
  )

  // Aplicar filtros de cliente e projeto
  const filtered = pending.filter(t => {
    if (filterClient  && t.client  !== filterClient)  return false
    if (filterProject && t.project !== filterProject) return false
    return true
  })

  // Quando há realce, mostrar só a tarefa realçada
  const visibleTasks = highlightedTaskId !== null
    ? filtered.filter(t => t.id === highlightedTaskId)
    : filtered

  const hasFilter = Boolean(filterClient || filterProject)

  return (
    <div className="pending-panel">
      <div className="pending-header">
        <span className="pending-title">Tarefas Pendentes</span>
        {isAdmin && (
          <div className="pending-header-actions">
            <button
              className="pending-upload-btn"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              title="Carregar planilha Excel"
            >
              {uploading ? '…' : (
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>
                </svg>
              )}
            </button>
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls"
          style={{ display: 'none' }}
          onChange={e => {
            const f = e.target.files?.[0]
            if (f) { onFileUpload(f); e.target.value = '' }
          }}
        />
      </div>

      {isAdmin && consultants.length > 1 && (
        <div className="pending-filter pending-filter--inline pending-filter--top">
          <label className="pending-filter-label">Consultor</label>
          <select
            className="pending-filter-select"
            value={selectedConsultant}
            onChange={e => onConsultantChange(e.target.value)}
          >
            <option value="todos">Todos</option>
            {consultants.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      )}

      <div className="pending-filter-row">
        <div className="pending-filter pending-filter--inline">
          <label className="pending-filter-label">Cliente</label>
          <select
            className="pending-filter-select"
            value={filterClient}
            onChange={e => { setFilterClient(e.target.value); setFilterProject('') }}
          >
            <option value="">Todos</option>
            {clientOptions.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="pending-filter pending-filter--inline">
          <label className="pending-filter-label">Projeto</label>
          <select
            className="pending-filter-select"
            value={filterProject}
            onChange={e => setFilterProject(e.target.value)}
          >
            <option value="">Todos</option>
            {projectOptions.map(p => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </div>
        {hasFilter && (
          <button
            className="pending-filter-clear"
            onClick={() => { setFilterClient(''); setFilterProject('') }}
            title="Limpar filtros"
          >
            ✕
          </button>
        )}
      </div>

      <div
        ref={dropZone}
        className={`pending-list ${isOver ? 'pending-list--over' : ''} ${highlightedTaskId ? 'pending-list--highlighted' : ''}`}
      >
        {visibleTasks.length === 0 ? (
          <div className="pending-empty">
            {tasks.length === 0
              ? 'Carregue uma planilha (.xlsx) para ver as tarefas.'
              : highlightedTaskId
              ? 'Tarefa totalmente programada.'
              : hasFilter
              ? 'Nenhuma tarefa pendente para os filtros selecionados.'
              : 'Todas as tarefas foram programadas!'}
          </div>
        ) : (
          visibleTasks.map(task => (
            <TaskCard
              key={task.id}
              task={task}
              isHighlighted={task.id === highlightedTaskId}
            />
          ))
        )}
      </div>
    </div>
  )
}

function TaskCard({ task, isHighlighted }: { task: Task; isHighlighted: boolean }) {
  const color = projectColor(task.client, task.project)
  const [{ isDragging }, drag] = useDrag({
    type: 'PENDING_TASK',
    item: { type: 'PENDING_TASK', task },
    collect: m => ({ isDragging: m.isDragging() }),
  })

  const scheduled  = task.hours_scheduled
  const planned    = task.hours_planned
  const remaining  = task.hours_remaining
  const hoursLabel = scheduled > 0
    ? `${scheduled.toFixed(0)}/${planned.toFixed(0)} (${remaining.toFixed(0)}h)`
    : `${planned.toFixed(0)}h`

  const deadlineStr = task.end_date
    ? formatDateBR(parseDate(task.end_date))
    : null

  return (
    <div
      ref={drag}
      className={`task-card ${isHighlighted ? 'task-card--highlighted' : ''}`}
      style={{
        borderLeft: `4px solid ${color}`,
        opacity: isDragging ? 0.4 : 1,
        cursor: 'grab',
      }}
    >
      <div className="task-card-row">
        <span className="task-card-name" style={{ color }}>{task.task_name}</span>
        {deadlineStr && (
          <span className="task-card-deadline">{deadlineStr}</span>
        )}
      </div>
      <div className="task-card-row task-card-row--meta">
        <span className="task-card-project">{task.client} / {task.project}</span>
        <span className="task-card-hours">{hoursLabel}</span>
      </div>
    </div>
  )
}
