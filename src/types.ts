export type Priority = 0 | 1 | 2 | 3 // 无 / 低 / 中 / 高
export type ViewMode = 'overview' | 'board' | 'list' | 'calendar' | 'milestones' | 'issues'
export type Theme = 'system' | 'light' | 'dark'
export type SmartView = 'inbox' | 'today' | 'upcoming' | 'done' | 'archived'

/** 项目：任务的第一层容器，决定列与视图，也是周报的汇总维度。 */
export interface Project {
  id: string
  name: string
  color: string
  order: number
  view: ViewMode
}

/**
 * 列的系统角色。待办 / 进行中 / 逾期 / 完成 由程序自动流转，
 * 自定义列（custom）不参与自动移动。
 */
export type ColumnRole = 'todo' | 'doing' | 'overdue' | 'done' | 'custom'

export interface Column {
  id: string
  projectId: string
  name: string
  order: number
  isDone: boolean
  /** 旧数据没有该字段，载入时会自动补齐 */
  role?: ColumnRole
}

export type RepeatFreq = 'daily' | 'weekly' | 'monthly'

/**
 * 周期规则。完成一次后，自动生成下一次任务。
 * weekly 的 weekdays 使用 1=周一 … 7=周日；为空时沿用截止日期的星期。
 */
export interface RepeatRule {
  freq: RepeatFreq
  interval: number
  weekdays: number[]
}

export interface Task {
  id: string
  /** 所属看板 */
  projectId: string
  columnId: string
  title: string
  notes: string
  /** 任务成果：做成了什么、交付了什么，周报会展示 */
  outcome: string
  order: number
  priority: Priority
  tagIds: string[]
  /** 计划开始日期 YYYY-MM-DD；为空表示旧任务，不参与到点自动流转 */
  startDate: string | null
  /** 计划开始时间 HH:mm */
  startTime: string | null
  /** 实际自动进入「进行中」的时间（ISO），用于收件箱提醒 */
  startedAt: string | null
  dueDate: string | null // YYYY-MM-DD（本地日期）
  dueTime: string | null // HH:mm，可空；为空表示当天内不限时间
  createdAt: string
  updatedAt: string
  completedAt: string | null
  /** 已完成任务被归档的时间；归档后从项目看板/列表的已完成列隐藏 */
  archivedAt: string | null
  /** 周期规则；完成后规则会转移到下一次任务 */
  repeat: RepeatRule | null
  /** 同一周期系列的任务共享该 ID，便于追溯历史 */
  seriesId: string | null
}

export interface Tag {
  id: string
  name: string
  color: string
}

/** 关键节点的一次进度更新。 */
export interface MilestoneUpdate {
  id: string
  /** ISO 时间 */
  at: string
  /** 更新后的进度，0–100 */
  progress: number
  /** 本次交付了什么 */
  content: string
}

/** 项目关键节点：计划交付的里程碑，进度手动维护。 */
export interface Milestone {
  id: string
  projectId: string
  title: string
  /** 交付物 / 验收标准 */
  deliverable: string
  /** 计划完成日 YYYY-MM-DD */
  dueDate: string
  /** 0–100 */
  progress: number
  order: number
  completedAt: string | null
  createdAt: string
  updatedAt: string
  updates: MilestoneUpdate[]
}

export type IssueStatus = 'open' | 'doing' | 'closed'
export type IssuePriority = 'high' | 'mid' | 'low'

/** 遗留问题的一条日常进展。 */
export interface IssueUpdate {
  id: string
  /** ISO 时间 */
  at: string
  note: string
  status: IssueStatus
}

/** 遗留问题：项目里没有当场解决、需要持续跟踪的问题。 */
export interface Issue {
  id: string
  projectId: string
  description: string
  /** 所属模块（自由输入），用于按功能域归类 */
  module: string
  /** 提出人（自由输入） */
  reporter: string
  /** 责任人（自由输入） */
  owner: string
  priority: IssuePriority
  status: IssueStatus
  /** 计划完成日 YYYY-MM-DD */
  dueDate: string
  createdAt: string
  updatedAt: string
  closedAt: string | null
  /** 闭环处理结果 */
  resolution: string
  updates: IssueUpdate[]
}

export interface Settings {
  theme: Theme
  lastProjectId: string | null
  lastSmartView: SmartView | null
  sidebarCollapsed: boolean
  /** 自定义导出目录；null 表示数据目录下的 exports */
  exportDir: string | null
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
  milestones: Milestone[]
  issues: Issue[]
  settings: Settings
  timesheet: Timesheet
}
