export type Priority = 0 | 1 | 2 | 3 // 无 / 低 / 中 / 高
export type ViewMode = 'board' | 'list' | 'calendar'
export type Theme = 'system' | 'light' | 'dark'
export type SmartView = 'inbox' | 'today' | 'upcoming' | 'done'

export interface Project {
  id: string
  name: string
  color: string
  order: number
  view: ViewMode
}

export interface Column {
  id: string
  projectId: string
  name: string
  order: number
  isDone: boolean
}

export interface Task {
  id: string
  projectId: string
  columnId: string
  title: string
  notes: string
  order: number
  priority: Priority
  tagIds: string[]
  dueDate: string | null // YYYY-MM-DD（本地日期）
  dueTime: string | null // HH:mm，可空；为空表示当天内不限时间
  createdAt: string
  updatedAt: string
  completedAt: string | null
}

export interface Tag {
  id: string
  name: string
  color: string
}

export interface Settings {
  theme: Theme
  lastProjectId: string | null
  lastSmartView: SmartView | null
  sidebarCollapsed: boolean
}

/** 某一天的打卡记录；一天最多一条。 */
export interface WorkEntry {
  id: string
  date: string // YYYY-MM-DD
  start: string | null // HH:mm
  end: string | null // HH:mm
  note: string
}

export interface WorkRules {
  /** 早于该时间到岗不计工时 */
  startFrom: string
  lunch: { from: string; to: string }
  dinner: { from: string; to: string }
  /** 不扣晚饭的星期（1=周一 … 7=周日） */
  dinnerExemptWeekdays: number[]
  /** 达标线：每个工作日的小时数 */
  dailyHours: number
}

export type DayKind = 'workday' | 'rest'

export interface Timesheet {
  entries: WorkEntry[]
  /** 手动覆盖某天的类型，用于法定节假日与调休补班 */
  overrides: Record<string, DayKind>
  rules: WorkRules
}

export interface Workspace {
  version: number
  projects: Project[]
  columns: Column[]
  tasks: Task[]
  tags: Tag[]
  settings: Settings
  timesheet: Timesheet
}
