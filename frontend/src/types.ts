export interface Task {
  id: string
  consultant: string
  client: string
  project: string
  task_name: string
  module: string | null
  start_date: string | null
  end_date: string | null
  start_date_proj: string | null
  end_date_proj: string | null
  hours_planned: number
  hours_released: number
  hours_logged: number
  hours_scheduled: number
  hours_remaining: number
}

export interface ScheduledActivity {
  id: number
  task_id: string
  date: string
  start_hour: number
  end_hour: number
  hours_scheduled: number
  created_at?: string
  frozen?: boolean
  completed?: boolean
}

export type ViewMode = 'day' | 'week' | 'month' | 'year'

export interface DropPayload {
  type: 'PENDING_TASK' | 'SCHEDULED_ACTIVITY'
  task?: Task
  activity?: ScheduledActivity
}

export interface User {
  id: number
  email: string
  name: string
  specialty: string | null
  birthdate: string | null
  role: 'user' | 'admin'
  consultant_name: string | null
  allowed_apps: string[]
  active: boolean
  created_at: string | null
}

export interface Apontamento {
  id: number
  consultant: string
  date: string
  activity_type: 'projeto' | 'melhoria' | 'chamado'
  client: string
  project: string
  task_name: string
  description: string | null
  start_hour: number
  end_hour: number
  hours_realized: number
  hours_represented: number
  billable: boolean
  created_at: string
}

export interface ApontamentoCreate {
  consultant: string
  date: string
  activity_type: string
  client: string
  project: string
  task_name: string
  description?: string
  start_hour: number
  end_hour: number
  billable: boolean
}

export interface ApontamentoUpdate {
  activity_type?: string
  client?: string
  project?: string
  task_name?: string
  description?: string
  start_hour?: number
  end_hour?: number
  billable?: boolean
}

export interface PlanningApontamento {
  id: number
  scheduled_activity_id: number | null
  task_id: string
  consultant: string
  client: string
  project: string
  task_name: string
  date: string
  apo_start_hour: number
  apo_end_hour: number
  hours_logged: number
  task_completed: boolean
  notes: string | null
  created_at: string
}

export interface PlanningApontamentoCreate {
  scheduled_activity_id?: number | null
  task_id: string
  consultant: string
  client: string
  project: string
  task_name: string
  date: string
  apo_start_hour: number
  apo_end_hour: number
  task_completed: boolean
  notes?: string
}

export interface Scenario {
  id: number
  name: string
  consultant: string | null
  created_at: string
  activity_count: number
}

export interface UserCreate {
  email: string
  name: string
  specialty?: string
  birthdate?: string
  password: string
  role: 'user' | 'admin'
  consultant_name?: string
  allowed_apps?: string[]
}

export interface UserUpdate {
  email?: string
  name?: string
  specialty?: string
  birthdate?: string
  role?: 'user' | 'admin'
  consultant_name?: string
  allowed_apps?: string[]
  active?: boolean
}
