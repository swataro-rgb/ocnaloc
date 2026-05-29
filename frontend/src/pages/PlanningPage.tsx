import React, { useState, useEffect, useCallback, useMemo } from 'react'
import { api } from '../api'
import { useAuth } from '../contexts/AuthContext'
import type { Task, ScheduledActivity, ViewMode } from '../types'
import { startOfWeek, addDays, toDateStr, parseDate, formatHour, startOfMonth, endOfMonth } from '../utils'
import WeeklyCalendar from '../components/planning/WeeklyCalendar'
import PendingTasks from '../components/planning/PendingTasks'
import MiniCalendar from '../components/planning/MiniCalendar'
import HoursSummary from '../components/planning/HoursSummary'
import ProjectLegend from '../components/planning/ProjectLegend'
import ScheduleModal from '../components/planning/ScheduleModal'
import ConfirmModal from '../components/planning/ConfirmModal'
import PlanningToolbar from '../components/planning/PlanningToolbar'
import { SaveScenarioModal, OpenScenarioModal } from '../components/planning/ScenarioModals'
import RelatorioApontamentosModal from '../components/planning/RelatorioApontamentosModal'
import ExportApontamentosModal from '../components/planning/ExportApontamentosModal'
import './PlanningPage.css'

interface ModalState {
  open: boolean
  task: Task | null
  date: Date | null
  defaultHour: number
  existingActivity: ScheduledActivity | null
}

const MODAL_CLOSED: ModalState = {
  open: false, task: null, date: null, defaultHour: 8, existingActivity: null,
}

export default function PlanningPage() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'admin'
  const consultantName = user?.consultant_name ?? ''

  const [tasks,       setTasks]       = useState<Task[]>([])
  const [activities,  setActivities]  = useState<ScheduledActivity[]>([])
  const [viewMode,    setViewMode]    = useState<ViewMode>('week')
  const [curDate,     setCurDate]     = useState<Date>(new Date())
  const [miniDate,    setMiniDate]    = useState<Date>(new Date())
  const [modal,       setModal]       = useState<ModalState>(MODAL_CLOSED)
  const [uploading,           setUploading]           = useState(false)
  const [autoScheduling,      setAutoScheduling]      = useState(false)
  const [autoSchedulingMode,  setAutoSchedulingMode]  = useState<'earliest' | 'forward' | 'backward' | null>(null)
  const [unscheduling,        setUnscheduling]        = useState(false)
  const [freezing,            setFreezing]            = useState(false)
  const [apiError,            setApiError]            = useState('')
  const [selectedConsultant,  setSelectedConsultant]  = useState<string>(
    () => !isAdmin && consultantName ? consultantName : 'todos'
  )
  const [selectedDays,        setSelectedDays]        = useState<Set<string>>(new Set())
  const [allowDelay,          setAllowDelay]          = useState(false)
  const [allowOverflow,       setAllowOverflow]       = useState(false)
  const [readOnly,            setReadOnly]            = useState<boolean>(() => isAdmin)  // Admin entra em modo Visualizar por padrão
  const [confirmModal,        setConfirmModal]        = useState<{
    open: boolean; title: string; message: string
    danger: boolean; confirmLabel: string; onConfirm: () => void
  }>({ open: false, title: '', message: '', danger: false, confirmLabel: 'Confirmar', onConfirm: () => {} })
  const [highlightedActivityId,  setHighlightedActivityId]  = useState<number | null>(null)
  const [highlightedProject,     setHighlightedProject]      = useState<{ client: string; project: string } | null>(null)
  const [showSaveScenario,  setShowSaveScenario]  = useState(false)
  const [showOpenScenario,  setShowOpenScenario]  = useState(false)
  const [showRelatorio,     setShowRelatorio]     = useState(false)
  const [showExport,        setShowExport]        = useState(false)

  useEffect(() => { loadAll() }, [])

  async function loadAll() {
    try {
      const [t, a] = await Promise.all([api.getTasks(), api.getScheduled()])
      setTasks(t)
      setActivities(a)
    } catch { /* backend pode não estar rodando */ }
  }

  async function handleUpload(file: File) {
    setUploading(true)
    setApiError('')
    try {
      await api.uploadExcel(file)
      await loadAll()
    } catch (e: any) {
      setApiError(e?.response?.data?.detail ?? 'Erro ao carregar arquivo.')
    } finally {
      setUploading(false)
    }
  }

  // ── Lookup maps ────────────────────────────────────────────────
  const taskMapFull = useMemo(() => new Map(tasks.map(t => [t.id, t])), [tasks])

  // ── Filtro por colaborador ─────────────────────────────────────
  const consultants = useMemo(() => {
    const set = new Set(tasks.map(t => t.consultant))
    return Array.from(set).sort()
  }, [tasks])

  const filteredTasks = useMemo(() =>
    selectedConsultant === 'todos'
      ? tasks
      : tasks.filter(t => t.consultant === selectedConsultant),
    [tasks, selectedConsultant]
  )

  const filteredActivities = useMemo(() =>
    selectedConsultant === 'todos'
      ? activities
      : activities.filter(a => taskMapFull.get(a.task_id)?.consultant === selectedConsultant),
    [activities, selectedConsultant, taskMapFull]
  )

  // ── Overlap check ──────────────────────────────────────────────
  function checkOverlap(
    date: string, startH: number, endH: number, excludeId?: number
  ): ScheduledActivity | null {
    for (const a of filteredActivities) {
      if (excludeId !== undefined && a.id === excludeId) continue
      if (a.date !== date) continue
      if (startH < a.end_hour && endH > a.start_hour) return a
    }
    return null
  }

  function overlapMessage(a: ScheduledActivity): string {
    const t = taskMapFull.get(a.task_id)
    return `Sobreposição com "${t?.task_name ?? 'outra tarefa'}" (${formatHour(a.start_hour)}–${formatHour(a.end_hour)}).`
  }

  // ── Drop de tarefa pendente → abre modal ───────────────────────
  const handleDropTask = useCallback((task: Task, date: Date, hour: number) => {
    if (readOnly) return
    setModal({ open: true, task, date, defaultHour: hour, existingActivity: null })
  }, [readOnly])

  // ── Duplo clique na atividade → abre modal para edição ─────────
  const handleDoubleClickActivity = useCallback((activity: ScheduledActivity) => {
    if (readOnly) return
    const task = tasks.find(t => t.id === activity.task_id) ?? null
    if (!task) return
    const date = parseDate(activity.date)
    setModal({ open: true, task, date, defaultHour: activity.start_hour, existingActivity: activity })
  }, [tasks, readOnly])

  // ── Drag de atividade → mover direto sem modal ─────────────────
  const handleMoveActivity = useCallback(async (
    activity: ScheduledActivity, date: Date, startHour: number
  ) => {
    if (readOnly) return
    const workingH = activity.hours_scheduled
    // Compute clock end respecting 12–13 lunch gap
    const newEnd = Math.min(24,
      startHour < 12 && workingH > (12 - startHour)
        ? 13 + (workingH - (12 - startHour))
        : startHour + workingH
    )
    const newStart = startHour
    const newDate  = toDateStr(date)

    if (newDate === activity.date && newStart === activity.start_hour) return

    const clash = checkOverlap(newDate, newStart, newEnd, activity.id)
    if (clash) { setApiError(overlapMessage(clash)); return }

    if (!allowOverflow) {
      const consultant = taskMapFull.get(activity.task_id)?.consultant
      const dailyUsed  = filteredActivities
        .filter(a => a.date === newDate && a.id !== activity.id && taskMapFull.get(a.task_id)?.consultant === consultant)
        .reduce((s, a) => s + a.hours_scheduled, 0)
      if (dailyUsed + workingH > 8 + 0.01) {
        setApiError(`Estouro de capacidade: ${(dailyUsed + workingH).toFixed(1)}h no dia (máx 8h). Ative "Estouro de capacidade" para continuar.`)
        return
      }
    }

    try {
      const updated = await api.updateScheduled(activity.id, {
        date: newDate, start_hour: newStart, end_hour: newEnd,
        hours_scheduled: workingH, allow_overflow: allowOverflow,
      })
      setActivities(prev => prev.map(a => a.id === activity.id ? updated : a))
    } catch (e: any) {
      setApiError(e?.response?.data?.detail ?? 'Erro ao mover atividade.')
    }
  }, [filteredActivities, taskMapFull, allowOverflow, readOnly])

  const handleShiftClickActivity = useCallback((activity: ScheduledActivity) => {
    setHighlightedProject(null)
    setHighlightedActivityId(id => id === activity.id ? null : activity.id)
  }, [])

  const handleShiftClickProject = useCallback((_client: string, _project: string) => {
    // kept for future use
  }, [])

  const handleToggleDaySelection = useCallback((date: Date) => {
    const ds = toDateStr(date)
    setSelectedDays(prev => {
      const next = new Set(prev)
      if (next.has(ds)) next.delete(ds)
      else next.add(ds)
      return next
    })
  }, [])

  function handlePageClick() {
    if (highlightedActivityId !== null) setHighlightedActivityId(null)
    if (highlightedProject !== null) setHighlightedProject(null)
  }

  // ── Gantt day click → navigate main calendar ──────────────────
  const handleGanttDayClick = useCallback((date: Date) => {
    setCurDate(date)
    setMiniDate(date)
    setViewMode('day')
  }, [])

  // ── Retornar atividade para lista pendente ─────────────────────
  const handleReturnActivity = useCallback(async (activity: ScheduledActivity) => {
    if (readOnly) return
    try {
      await api.deleteScheduled(activity.id)
      setActivities(prev => prev.filter(a => a.id !== activity.id))
      const updated = await api.getTasks()
      setTasks(updated)
    } catch (e: any) {
      setApiError(e?.response?.data?.detail ?? 'Erro ao remover atividade.')
    }
  }, [readOnly])

  // ── Confirmação do modal ───────────────────────────────────────
  async function handleModalConfirm(
    startHour: number, endHour: number,
    apo?: { apoStartH: number; apoEndH: number } | null,
  ) {
    if (!modal.task || !modal.date) return
    setApiError('')

    const dateStr = toDateStr(modal.date)
    const clash   = checkOverlap(dateStr, startHour, endHour, modal.existingActivity?.id)
    if (clash) { setApiError(overlapMessage(clash)); return }

    try {
      let savedId: number | undefined
      if (modal.existingActivity) {
        const result = await api.updateScheduled(modal.existingActivity.id, {
          date: dateStr, start_hour: startHour, end_hour: endHour, allow_overflow: allowOverflow,
        })
        setActivities(prev =>
          prev.map(a => a.id === modal.existingActivity!.id ? result : a)
        )
        savedId = result.id
      } else {
        const created = await api.createScheduled({
          task_id:        modal.task.id,
          date:           dateStr,
          start_hour:     startHour,
          end_hour:       endHour,
          allow_delay:    allowDelay,
          allow_overflow: allowOverflow,
        })
        setActivities(prev => [...prev, created])
        const updated = await api.getTasks()
        setTasks(updated)
        savedId = created.id
      }

      // Criar apontamento se usuário preencheu os campos
      if (apo && apo.apoStartH < apo.apoEndH && savedId !== undefined) {
        try {
          await api.createPlanningApontamento({
            scheduled_activity_id: savedId,
            task_id:       modal.task.id,
            consultant:    modal.task.consultant,
            client:        modal.task.client,
            project:       modal.task.project,
            task_name:     modal.task.task_name,
            date:          dateStr,
            apo_start_hour: apo.apoStartH,
            apo_end_hour:   apo.apoEndH,
            task_completed: Boolean(modal.existingActivity?.completed),
          })
        } catch {
          // apontamento falhou mas programação foi salva — não bloquear
        }
      }

      setModal(MODAL_CLOSED)
    } catch (e: any) {
      setApiError(e?.response?.data?.detail ?? 'Erro ao programar atividade.')
    }
  }

  function openConfirm(
    title: string, message: string,
    onConfirm: () => void,
    danger = false, confirmLabel = 'Confirmar'
  ) {
    setConfirmModal({ open: true, title, message, danger, confirmLabel, onConfirm })
  }

  // ── Auto-schedule earliest (ignore start_date, schedule ASAP) ─
  function handleAutoScheduleEarliest() {
    if (readOnly) return
    const today      = new Date().toLocaleDateString('pt-BR')
    const filterNote = selectedConsultant !== 'todos' ? ` de ${selectedConsultant}` : ''
    const consultant = selectedConsultant !== 'todos' ? selectedConsultant : undefined
    openConfirm(
      'Programar Mais Cedo',
      `As tarefas sem nenhuma programação${filterNote} serão agendadas o mais cedo possível, ignorando as datas de início individuais. Atividades já programadas não serão alteradas.`,
      async () => {
        setAutoScheduling(true); setAutoSchedulingMode('earliest'); setApiError('')
        try {
          const result = await api.autoScheduleEarliest(undefined, consultant, allowDelay, allowOverflow)
          await loadAll()
          setApiError(`✓ ${result.created} atividades programadas (Mais Cedo Possível).`)
        } catch (e: any) {
          setApiError(e?.response?.data?.detail ?? 'Erro ao programar automaticamente.')
        } finally { setAutoScheduling(false); setAutoSchedulingMode(null) }
      }
    )
  }

  // ── Auto-schedule forward (start_date → forward) ──────────────
  function handleAutoScheduleForward() {
    if (readOnly) return
    const today      = new Date().toLocaleDateString('pt-BR')
    const filterNote = selectedConsultant !== 'todos' ? ` de ${selectedConsultant}` : ''
    const consultant = selectedConsultant !== 'todos' ? selectedConsultant : undefined
    openConfirm(
      'Programar Frente → Trás',
      `As tarefas sem nenhuma programação${filterNote} serão agendadas automaticamente pela data de início (Frente → Trás). Atividades já programadas não serão alteradas.`,
      async () => {
        setAutoScheduling(true); setAutoSchedulingMode('forward'); setApiError('')
        try {
          const result = await api.autoScheduleForward(undefined, consultant, allowDelay, allowOverflow)
          await loadAll()
          setApiError(`✓ ${result.created} atividades programadas (Frente → Trás).`)
        } catch (e: any) {
          setApiError(e?.response?.data?.detail ?? 'Erro ao programar automaticamente.')
        } finally { setAutoScheduling(false); setAutoSchedulingMode(null) }
      }
    )
  }

  // ── Auto-schedule backward (end_date → backward) ─────────────
  function handleAutoScheduleBackward() {
    if (readOnly) return
    const today      = new Date().toLocaleDateString('pt-BR')
    const filterNote = selectedConsultant !== 'todos' ? ` de ${selectedConsultant}` : ''
    const consultant = selectedConsultant !== 'todos' ? selectedConsultant : undefined
    openConfirm(
      'Programar Trás → Frente',
      `As tarefas sem nenhuma programação${filterNote} serão agendadas automaticamente pela data de fim (Trás → Frente). Atividades já programadas não serão alteradas.`,
      async () => {
        setAutoScheduling(true); setAutoSchedulingMode('backward'); setApiError('')
        try {
          const result = await api.autoScheduleBackward(undefined, consultant, allowDelay, allowOverflow)
          await loadAll()
          setApiError(`✓ ${result.created} atividades programadas (Trás → Frente).`)
        } catch (e: any) {
          setApiError(e?.response?.data?.detail ?? 'Erro ao programar automaticamente.')
        } finally { setAutoScheduling(false); setAutoSchedulingMode(null) }
      }
    )
  }

  function handleUnscheduleAll() {
    if (readOnly) return
    const filterNote = selectedConsultant !== 'todos' ? ` de ${selectedConsultant}` : ''
    const consultant = selectedConsultant !== 'todos' ? selectedConsultant : undefined
    openConfirm(
      'Desprogramar Tudo',
      `Toda a programação não-congelada${filterNote} será apagada permanentemente. Atividades congeladas (🔒) serão mantidas.`,
      async () => {
        setUnscheduling(true); setApiError('')
        try {
          await api.unscheduleAll(consultant)
          await loadAll()
          setApiError('✓ Programação removida.')
        } catch (e: any) {
          setApiError(e?.response?.data?.detail ?? 'Erro ao desprogramar.')
        } finally { setUnscheduling(false) }
      },
      true, 'Apagar Tudo'
    )
  }

  async function handleFreezeSelectedDays(frozen: boolean) {
    if (readOnly) return
    if (selectedDays.size === 0) return
    setFreezing(true)
    setApiError('')
    try {
      const result = await api.freezeDays(Array.from(selectedDays), frozen)
      setActivities(prev =>
        prev.map(a => selectedDays.has(a.date) ? { ...a, frozen } : a)
      )
      if (result.count === 0) {
        setApiError('Nenhuma atividade programada nos dias selecionados.')
      } else {
        setApiError(`✓ ${result.count} atividade${result.count !== 1 ? 's' : ''} ${frozen ? 'congelada' : 'descongelada'}${result.count !== 1 ? 's' : ''}.`)
      }
      setSelectedDays(new Set())
    } catch (e: any) {
      setApiError(e?.response?.data?.detail ?? 'Erro ao congelar dias.')
    } finally {
      setFreezing(false)
    }
  }

  const handleFreezeActivity = useCallback(async (activity: ScheduledActivity) => {
    if (readOnly) return
    try {
      const result = await api.freezeActivity(activity.id)
      setActivities(prev =>
        prev.map(a => a.id === activity.id ? { ...a, frozen: result.frozen } : a)
      )
    } catch (e: any) {
      setApiError(e?.response?.data?.detail ?? 'Erro ao congelar atividade.')
    }
  }, [readOnly])

  const handleFreezeDay = useCallback(async (date: Date, frozen: boolean) => {
    if (readOnly) return
    const dateStr = toDateStr(date)
    try {
      const result = await api.freezeDay(dateStr, frozen)
      setActivities(prev =>
        prev.map(a => a.date === dateStr ? { ...a, frozen } : a)
      )
      if (result.count === 0) setApiError('Nenhuma atividade programada neste dia.')
    } catch (e: any) {
      setApiError(e?.response?.data?.detail ?? 'Erro ao congelar dia.')
    }
  }, [readOnly])

  async function handleRemoveActivity(activity: ScheduledActivity) {
    if (readOnly) return
    if (activity.completed) return   // concluídas não podem ser removidas
    try {
      await api.deleteScheduled(activity.id)
      setActivities(prev => prev.filter(a => a.id !== activity.id))
      const updated = await api.getTasks()
      setTasks(updated)
    } catch (e: any) {
      setApiError(e?.response?.data?.detail ?? 'Erro ao remover atividade.')
    }
  }

  const handleCompleteActivity = useCallback(async (activity: ScheduledActivity) => {
    if (readOnly) return
    try {
      const result = await api.completeActivities(activity.id, true)
      setActivities(prev => prev.map(a => a.task_id === result.task_id ? { ...a, completed: true } : a))
      setModal(MODAL_CLOSED)
      setApiError('✓ Etapa marcada como concluída.')
    } catch (e: any) {
      setApiError(e?.response?.data?.detail ?? 'Erro ao concluir etapa.')
    }
  }, [readOnly])

  const handleReopenActivity = useCallback(async (activity: ScheduledActivity) => {
    if (readOnly) return
    try {
      const result = await api.completeActivities(activity.id, false)
      setActivities(prev => prev.map(a => a.task_id === result.task_id ? { ...a, completed: false } : a))
      setModal(MODAL_CLOSED)
      setApiError('✓ Etapa reaberta.')
    } catch (e: any) {
      setApiError(e?.response?.data?.detail ?? 'Erro ao reabrir etapa.')
    }
  }, [readOnly])

  const highlightedTaskId = useMemo(() => {
    if (highlightedActivityId === null) return null
    const act  = activities.find(a => a.id === highlightedActivityId)
    if (!act) return null
    const task = taskMapFull.get(act.task_id)
    return (task && task.hours_remaining > 0) ? task.id : null
  }, [highlightedActivityId, activities, taskMapFull])

  const modalDailyUsedHours = useMemo(() => {
    if (!modal.task || !modal.date) return 0
    const dateStr    = toDateStr(modal.date)
    const consultant = modal.task.consultant
    return filteredActivities
      .filter(a => {
        if (a.date !== dateStr) return false
        if (modal.existingActivity && a.id === modal.existingActivity.id) return false
        return taskMapFull.get(a.task_id)?.consultant === consultant
      })
      .reduce((s, a) => s + a.hours_scheduled, 0)
  }, [modal.task, modal.date, modal.existingActivity, filteredActivities, taskMapFull])

  const { periodFrom, periodTo, periodLabel } = useMemo(() => {
    let from: string, to: string, label: string
    if (viewMode === 'day') {
      from = to = toDateStr(curDate)
      label = 'NO DIA'
    } else if (viewMode === 'week') {
      const ws = startOfWeek(curDate)
      from  = toDateStr(ws)
      to    = toDateStr(addDays(ws, 6))
      label = 'NA SEMANA'
    } else if (viewMode === 'month') {
      from  = toDateStr(startOfMonth(curDate))
      to    = toDateStr(endOfMonth(curDate))
      label = 'NO MÊS'
    } else {
      from  = `${curDate.getFullYear()}-01-01`
      to    = `${curDate.getFullYear()}-12-31`
      label = 'NO ANO'
    }
    return { periodFrom: from, periodTo: to, periodLabel: label }
  }, [viewMode, curDate])

  const { periodScheduledHours, periodPlannedHours } = useMemo(() => {
    const sched = filteredActivities
      .filter(a => a.date >= periodFrom && a.date <= periodTo)
      .reduce((s, a) => s + a.hours_scheduled, 0)

    const planned = filteredTasks
      .filter(t => t.end_date && t.end_date >= periodFrom && t.end_date <= periodTo)
      .reduce((s, t) => s + t.hours_planned, 0)

    return { periodScheduledHours: sched, periodPlannedHours: planned }
  }, [filteredActivities, filteredTasks, periodFrom, periodTo])

  // Usuário comum tem acesso às ferramentas quando está visualizando os próprios dados
  const canUseTools = isAdmin || selectedConsultant === consultantName

  async function handleSaveScenario(name: string) {
    if (readOnly) return
    const consultant = selectedConsultant !== 'todos' ? selectedConsultant : null
    await api.saveScenario(name, consultant, filteredActivities)
    setShowSaveScenario(false)
    setApiError('✓ Cenário salvo com sucesso.')
  }

  async function handleLoadScenario(id: number, name: string) {
    if (readOnly) return
    await api.loadScenario(id)
    await loadAll()
    setShowOpenScenario(false)
    setApiError(`✓ Cenário "${name}" carregado.`)
  }

  return (
    <div className={`planning-page${readOnly ? ' planning-page--readonly' : ''}`} onClick={handlePageClick}>
      {readOnly && (
        <div className="planning-readonly-banner">
          👁 Modo Visualizar ativo — alterações bloqueadas. Desative em Ferramentas → Visualizar.
        </div>
      )}
      <PlanningToolbar
        isAdmin={canUseTools}
        selectedDays={selectedDays}
        selectedConsultant={selectedConsultant}
        onClearSelection={() => setSelectedDays(new Set())}
        onAutoScheduleEarliest={handleAutoScheduleEarliest}
        onAutoScheduleForward={handleAutoScheduleForward}
        onAutoScheduleBackward={handleAutoScheduleBackward}
        autoScheduling={autoScheduling}
        autoSchedulingMode={autoSchedulingMode}
        onUnscheduleAll={handleUnscheduleAll}
        unscheduling={unscheduling}
        onFreezeSelectedDays={handleFreezeSelectedDays}
        freezing={freezing}
        allowDelay={allowDelay}
        onToggleAllowDelay={() => setAllowDelay(v => !v)}
        allowOverflow={allowOverflow}
        onToggleAllowOverflow={() => setAllowOverflow(v => !v)}
        onSaveScenario={() => setShowSaveScenario(true)}
        onOpenScenario={() => setShowOpenScenario(true)}
        onViewReport={() => setShowRelatorio(true)}
        onExportReport={() => setShowExport(true)}
        readOnly={readOnly}
        onToggleReadOnly={() => setReadOnly(v => !v)}
        showReadOnlyToggle={isAdmin}
      />

      <div className="planning-body">
        <div className="planning-main">
          <WeeklyCalendar
            viewMode={viewMode}
            currentDate={curDate}
            onDateChange={setCurDate}
            onViewChange={setViewMode}
            tasks={filteredTasks}
            activities={filteredActivities}
            onDropTask={handleDropTask}
            onMoveActivity={handleMoveActivity}
            onDoubleClickActivity={handleDoubleClickActivity}
            onShiftClickActivity={handleShiftClickActivity}
            onRemoveActivity={handleRemoveActivity}
            onFreezeActivity={handleFreezeActivity}
            onFreezeDay={handleFreezeDay}
            selectedDays={selectedDays}
            onToggleDaySelection={handleToggleDaySelection}
            highlightedActivityId={highlightedActivityId}
            highlightedProject={highlightedProject}
          />

          <ProjectLegend
            activities={filteredActivities}
            tasks={filteredTasks}
            selectedConsultant={selectedConsultant}
            onGanttDayClick={handleGanttDayClick}
          />
        </div>

        <div className="planning-sidebar">
          {apiError && (
            <div className={`planning-api-error${apiError.startsWith('✓') ? ' planning-api-success' : ''}`}>
              <span>{apiError}</span>
              <button onClick={() => setApiError('')}>×</button>
            </div>
          )}

          <PendingTasks
            tasks={filteredTasks}
            consultants={consultants}
            selectedConsultant={selectedConsultant}
            onConsultantChange={setSelectedConsultant}
            highlightedTaskId={highlightedTaskId}
            onFileUpload={handleUpload}
            onReturnActivity={handleReturnActivity}
            uploading={uploading}
            isAdmin={isAdmin}
          />

          <HoursSummary
            scheduledHours={periodScheduledHours}
            plannedHours={periodPlannedHours}
            periodLabel={periodLabel}
          />

          <MiniCalendar
            viewDate={miniDate}
            onMonthChange={setMiniDate}
            scheduledActivities={filteredActivities}
            selectedDate={curDate}
            onDayClick={(d) => { setCurDate(d); setMiniDate(d); setViewMode('week') }}
            consultants={consultants}
            selectedConsultant={selectedConsultant}
          />
        </div>
      </div>

      {confirmModal.open && (
        <ConfirmModal
          title={confirmModal.title}
          message={confirmModal.message}
          danger={confirmModal.danger}
          confirmLabel={confirmModal.confirmLabel}
          onConfirm={() => { setConfirmModal(c => ({ ...c, open: false })); confirmModal.onConfirm() }}
          onCancel={() => setConfirmModal(c => ({ ...c, open: false }))}
        />
      )}

      {modal.open && modal.task && modal.date && (
        <ScheduleModal
          task={modal.task}
          date={modal.date}
          defaultStartHour={modal.defaultHour}
          existingActivity={modal.existingActivity}
          onConfirm={handleModalConfirm}
          onCancel={() => { setModal(MODAL_CLOSED); setApiError('') }}
          onComplete={modal.existingActivity ? () => handleCompleteActivity(modal.existingActivity!) : undefined}
          onReopen={modal.existingActivity ? () => handleReopenActivity(modal.existingActivity!) : undefined}
          error={apiError}
          allowDelay={allowDelay}
          allowOverflow={allowOverflow}
          dailyUsedHours={modalDailyUsedHours}
        />
      )}

      {showSaveScenario && (
        <SaveScenarioModal
          consultant={selectedConsultant !== 'todos' ? selectedConsultant : null}
          activityCount={filteredActivities.length}
          onSave={handleSaveScenario}
          onClose={() => setShowSaveScenario(false)}
        />
      )}

      {showOpenScenario && (
        <OpenScenarioModal
          onLoad={handleLoadScenario}
          onClose={() => setShowOpenScenario(false)}
        />
      )}

      {showRelatorio && (
        <RelatorioApontamentosModal
          consultantFilter={!isAdmin ? consultantName || undefined : undefined}
          isAdmin={isAdmin}
          consultantOptions={consultants}
          defaultConsultant={isAdmin && selectedConsultant !== 'todos' ? selectedConsultant : ''}
          onClose={() => setShowRelatorio(false)}
        />
      )}

      {showExport && (
        <ExportApontamentosModal
          consultantFilter={!isAdmin ? consultantName || undefined : undefined}
          isAdmin={isAdmin}
          consultantOptions={consultants}
          defaultConsultant={isAdmin && selectedConsultant !== 'todos' ? selectedConsultant : ''}
          onClose={() => setShowExport(false)}
        />
      )}
    </div>
  )
}
