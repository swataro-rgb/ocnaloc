const PALETTE = [
  '#4F7FFF','#FF6370','#00C9A7','#FFB020','#A855F7',
  '#06B6D4','#F97316','#10B981','#EC4899','#8B5CF6',
  '#6366F1','#14B8A6','#84CC16','#EF4444','#F59E0B',
]

function hashString(s: string): number {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}

export function projectColor(client: string, project: string): string {
  return PALETTE[hashString(`${client}|||${project}`) % PALETTE.length]
}

export function taskColor(taskId: string): string {
  return PALETTE[hashString(taskId) % PALETTE.length]
}

export function toDateStr(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function parseDate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() &&
         a.getMonth()    === b.getMonth()    &&
         a.getDate()     === b.getDate()
}

export function addDays(d: Date, n: number): Date {
  const r = new Date(d)
  r.setDate(r.getDate() + n)
  return r
}

export function startOfWeek(d: Date): Date {
  const r = new Date(d)
  r.setHours(0, 0, 0, 0)
  const dow = r.getDay()            // 0=Sun … 6=Sat
  const diff = dow === 0 ? -6 : 1 - dow  // move to Monday
  r.setDate(r.getDate() + diff)
  return r
}

export function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1)
}

export function endOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0)
}

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate()
}

export function formatDateBR(d: Date): string {
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

export function formatHour(h: number): string {
  const hh = Math.floor(h)
  const mm = h % 1 === 0.5 ? '30' : '00'
  return `${String(hh).padStart(2, '0')}:${mm}`
}

/** Color for mini-calendar day based on programmed hours */
export function dayColor(scheduledHours: number): string {
  if (scheduledHours <= 0)  return 'transparent'
  if (scheduledHours > 8)   return '#A855F7'   // purple – overtime >8h
  if (scheduledHours >= 8)  return '#22C55E'   // green  – exactly 8h
  if (scheduledHours > 5)   return '#F97316'   // orange – >5h to <8h
  return '#EF4444'                              // red    – ≤5h
}

export const WEEK_DAYS_SHORT = ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom']
export const MONTH_NAMES = [
  'Janeiro','Fevereiro','Março','Abril','Maio','Junho',
  'Julho','Agosto','Setembro','Outubro','Novembro','Dezembro',
]
export const MONTH_NAMES_SHORT = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez']
