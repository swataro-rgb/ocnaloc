import axios from 'axios'
import type { Task, ScheduledActivity, Scenario, PlanningApontamento, PlanningApontamentoCreate, User, UserCreate, UserUpdate, Apontamento, ApontamentoCreate, ApontamentoUpdate } from './types'

// Em dev usa proxy do Vite (/api → 8051). Em produção, VITE_API_URL aponta para o FastAPI no Render.
const API_ROOT = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
const BASE = API_ROOT ? `${API_ROOT}/api` : '/api'

const http = axios.create({ baseURL: BASE })

http.interceptors.request.use((config) => {
  const token = localStorage.getItem('auth_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

http.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('auth_token')
      window.location.href = '/login'
    }
    return Promise.reject(err)
  },
)

export const api = {
  // ── Auth ──────────────────────────────────────────────────────
  login: async (email: string, password: string): Promise<{ access_token: string }> => {
    const { data } = await http.post('/auth/login', { email, password })
    return data
  },

  me: async (): Promise<User> => {
    const { data } = await http.get<User>('/auth/me')
    return data
  },

  changePassword: async (current_password: string, new_password: string): Promise<void> => {
    await http.post('/auth/change-password', { current_password, new_password })
  },

  // ── Users (admin) ─────────────────────────────────────────────
  listUsers: async (): Promise<User[]> => {
    const { data } = await http.get<User[]>('/users')
    return data
  },

  createUser: async (payload: UserCreate): Promise<User> => {
    const { data } = await http.post<User>('/users', payload)
    return data
  },

  updateUser: async (id: number, payload: UserUpdate): Promise<User> => {
    const { data } = await http.put<User>(`/users/${id}`, payload)
    return data
  },

  resetPassword: async (id: number, new_password: string): Promise<void> => {
    await http.post(`/users/${id}/reset-password`, { new_password })
  },

  deleteUser: async (id: number): Promise<void> => {
    await http.delete(`/users/${id}`)
  },

  // ── Planning ──────────────────────────────────────────────────
  uploadExcel: async (file: File): Promise<{ count: number; message: string }> => {
    const form = new FormData()
    form.append('file', file)
    const { data } = await http.post('/upload', form)
    return data
  },

  getTasks: async (consultant?: string): Promise<Task[]> => {
    const params = consultant ? { consultant } : {}
    const { data } = await http.get<Task[]>('/tasks', { params })
    return data
  },

  getConsultants: async (): Promise<string[]> => {
    const { data } = await http.get<string[]>('/consultants')
    return data
  },

  getScheduled: async (dateFrom?: string, dateTo?: string): Promise<ScheduledActivity[]> => {
    const params: Record<string, string> = {}
    if (dateFrom) params.date_from = dateFrom
    if (dateTo)   params.date_to   = dateTo
    const { data } = await http.get<ScheduledActivity[]>('/scheduled', { params })
    return data
  },

  createScheduled: async (payload: {
    task_id: string
    date: string
    start_hour: number
    end_hour: number
    allow_delay?: boolean
    allow_overflow?: boolean
  }): Promise<ScheduledActivity> => {
    const { data } = await http.post<ScheduledActivity>('/scheduled', payload)
    return data
  },

  updateScheduled: async (
    id: number,
    payload: { date: string; start_hour: number; end_hour: number; hours_scheduled?: number; allow_overflow?: boolean }
  ): Promise<ScheduledActivity> => {
    const { data } = await http.put<ScheduledActivity>(`/scheduled/${id}`, payload)
    return data
  },

  autoScheduleEarliest: async (startDate?: string, consultant?: string, allowDelay = false, allowOverflow = false): Promise<{ created: number; start_date: string }> => {
    const today = new Date().toISOString().split('T')[0]
    const { data } = await http.post('/scheduled/auto-earliest', {
      start_date: startDate ?? today,
      allow_delay: allowDelay,
      allow_overflow: allowOverflow,
      ...(consultant && consultant !== 'todos' ? { consultant } : {}),
    })
    return data
  },

  deleteScheduled: async (id: number): Promise<void> => {
    await http.delete(`/scheduled/${id}`)
  },

  autoSchedule: async (startDate?: string, consultant?: string): Promise<{ created: number; start_date: string }> => {
    const today = new Date().toISOString().split('T')[0]
    const { data } = await http.post('/scheduled/auto', {
      start_date: startDate ?? today,
      ...(consultant && consultant !== 'todos' ? { consultant } : {}),
    })
    return data
  },

  autoScheduleForward: async (startDate?: string, consultant?: string, allowDelay = false, allowOverflow = false): Promise<{ created: number; start_date: string }> => {
    const today = new Date().toISOString().split('T')[0]
    const { data } = await http.post('/scheduled/auto-forward', {
      start_date: startDate ?? today,
      allow_delay: allowDelay,
      allow_overflow: allowOverflow,
      ...(consultant && consultant !== 'todos' ? { consultant } : {}),
    })
    return data
  },

  autoScheduleBackward: async (startDate?: string, consultant?: string, allowDelay = false, allowOverflow = false): Promise<{ created: number; start_date: string }> => {
    const today = new Date().toISOString().split('T')[0]
    const { data } = await http.post('/scheduled/auto-backward', {
      start_date: startDate ?? today,
      allow_delay: allowDelay,
      allow_overflow: allowOverflow,
      ...(consultant && consultant !== 'todos' ? { consultant } : {}),
    })
    return data
  },

  freezeDay: async (date: string, frozen: boolean): Promise<{ date: string; frozen: boolean; count: number }> => {
    const { data } = await http.patch('/scheduled/freeze-date', { date, frozen })
    return data
  },

  freezeDays: async (dates: string[], frozen: boolean): Promise<{ frozen: boolean; count: number }> => {
    const { data } = await http.patch('/scheduled/freeze-dates', { dates, frozen })
    return data
  },

  unscheduleAll: async (consultant?: string): Promise<void> => {
    const params = consultant && consultant !== 'todos' ? { consultant } : {}
    await http.delete('/scheduled/all', { params })
  },

  freezeActivity: async (id: number): Promise<{ id: number; frozen: boolean }> => {
    const { data } = await http.patch(`/scheduled/${id}/freeze`)
    return data
  },

  completeActivities: async (id: number, completed: boolean): Promise<{ task_id: string; completed: boolean }> => {
    const { data } = await http.patch(`/scheduled/${id}/complete`, { completed })
    return data
  },

  // ── Planning Apontamentos ─────────────────────────────────────
  getPlanningApontamentos: async (opts?: { date_from?: string; date_to?: string; consultant?: string; task_id?: string }): Promise<PlanningApontamento[]> => {
    const { data } = await http.get<PlanningApontamento[]>('/planning-apontamentos', { params: opts ?? {} })
    return data
  },

  createPlanningApontamento: async (payload: PlanningApontamentoCreate): Promise<PlanningApontamento> => {
    const { data } = await http.post<PlanningApontamento>('/planning-apontamentos', payload)
    return data
  },

  updatePlanningApontamento: async (id: number, payload: { apo_start_hour: number; apo_end_hour: number; date?: string; notes?: string }): Promise<PlanningApontamento> => {
    const { data } = await http.put<PlanningApontamento>(`/planning-apontamentos/${id}`, payload)
    return data
  },

  deletePlanningApontamento: async (id: number): Promise<void> => {
    await http.delete(`/planning-apontamentos/${id}`)
  },

  // ── Cenários ──────────────────────────────────────────────────
  listScenarios: async (): Promise<Scenario[]> => {
    const { data } = await http.get<Scenario[]>('/scenarios')
    return data
  },

  saveScenario: async (name: string, consultant: string | null, activities: ScheduledActivity[]): Promise<Scenario> => {
    const { data } = await http.post<Scenario>('/scenarios', { name, consultant, activities })
    return data
  },

  deleteScenario: async (id: number): Promise<void> => {
    await http.delete(`/scenarios/${id}`)
  },

  loadScenario: async (id: number): Promise<{ message: string; count: number }> => {
    const { data } = await http.post(`/scenarios/${id}/load`)
    return data
  },

  // ── Apontamentos ──────────────────────────────────────────────
  getApontamentos: async (opts?: {
    date?: string
    date_from?: string
    date_to?: string
    consultant?: string
  }): Promise<Apontamento[]> => {
    const params: Record<string, string> = {}
    if (opts?.date)       params.date       = opts.date
    if (opts?.date_from)  params.date_from  = opts.date_from
    if (opts?.date_to)    params.date_to    = opts.date_to
    if (opts?.consultant) params.consultant = opts.consultant
    const { data } = await http.get<Apontamento[]>('/apontamentos', { params })
    return data
  },

  createApontamento: async (payload: ApontamentoCreate): Promise<Apontamento> => {
    const { data } = await http.post<Apontamento>('/apontamentos', payload)
    return data
  },

  updateApontamento: async (id: number, payload: ApontamentoUpdate): Promise<Apontamento> => {
    const { data } = await http.put<Apontamento>(`/apontamentos/${id}`, payload)
    return data
  },

  deleteApontamento: async (id: number): Promise<void> => {
    await http.delete(`/apontamentos/${id}`)
  },
}
