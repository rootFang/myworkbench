import type { Issue, IssuePriority, IssueStatus } from '../types'
import { diffDays, toISODate, todayISO } from './dates'

export const ISSUE_STATUS_LABEL: Record<IssueStatus, string> = {
  open: '未开始',
  doing: '处理中',
  closed: '已闭环',
}

export const ISSUE_PRIORITY_LABEL: Record<IssuePriority, string> = {
  high: '高',
  mid: '中',
  low: '低',
}

export type IssueAchievement = 'normal' | 'late'

export const ISSUE_ACHIEVEMENT_LABEL: Record<IssueAchievement, string> = {
  normal: '正常',
  late: '逾期',
}

export type IssueDimension = 'owner' | 'reporter' | 'module' | 'priority' | 'status' | 'achievement'

export const ISSUE_DIMENSION_LABEL: Record<IssueDimension, string> = {
  owner: '责任人',
  reporter: '提出人',
  module: '模块',
  priority: '优先级',
  status: '闭环',
  achievement: '达成',
}

/** 筛选/统计里代表「没有填写模块」的键，避免和空字符串混淆。 */
export const ISSUE_MODULE_NONE = '__none__'
export const ISSUE_MODULE_NONE_LABEL = '未指定'

export function issueModuleMatches(issue: Issue, module: string | null): boolean {
  if (!module) return true
  const value = issue.module.trim()
  if (module === ISSUE_MODULE_NONE) return !value
  return value === module
}

/** 达成状况：未闭环看今天，已闭环看闭环日；超过计划完成日即逾期。 */
export function issueAchievement(issue: Issue, today = todayISO()): IssueAchievement {
  const ref = issue.status === 'closed' && issue.closedAt ? toISODate(new Date(issue.closedAt)) : today
  return ref > issue.dueDate ? 'late' : 'normal'
}

export function issueCreatedDay(issue: Issue): string {
  return toISODate(new Date(issue.createdAt))
}

export function issueClosedDay(issue: Issue): string | null {
  return issue.closedAt ? toISODate(new Date(issue.closedAt)) : null
}

/** 截至某天是否已经闭环；兼容「闭环后又重新打开」的历史。 */
export function issueClosedAsOf(issue: Issue, dateISO: string): boolean {
  const day = issueClosedDay(issue)
  if (issue.status === 'closed' && day && day <= dateISO) return true
  const updates = issue.updates.filter((update) => toISODate(new Date(update.at)) <= dateISO)
  return updates.length > 0 && updates[updates.length - 1].status === 'closed'
}

/** 截至某天的闭环日期；闭环后又重开时取最后一次闭环那条更新。 */
export function issueClosedDayAsOf(issue: Issue, dateISO: string): string | null {
  const day = issueClosedDay(issue)
  if (issue.status === 'closed' && day && day <= dateISO) return day
  const updates = issue.updates.filter((update) => toISODate(new Date(update.at)) <= dateISO)
  for (let index = updates.length - 1; index >= 0; index -= 1) {
    if (updates[index].status === 'closed') {
      return toISODate(new Date(updates[index].at))
    }
  }
  return null
}

export function issueStatusAsOf(issue: Issue, dateISO: string): IssueStatus {
  if (issueClosedAsOf(issue, dateISO)) return 'closed'
  const updates = issue.updates.filter((update) => toISODate(new Date(update.at)) <= dateISO)
  if (updates.length) return updates[updates.length - 1].status
  return issue.status === 'closed' ? 'open' : issue.status
}

/** 截至某天的最新一条进展文字。 */
export function issueNoteAsOf(issue: Issue, dateISO: string): string {
  const updates = issue.updates.filter((update) => toISODate(new Date(update.at)) <= dateISO)
  return updates.length ? updates[updates.length - 1].note : ''
}

/** 已闭环问题从提出到闭环的天数。 */
export function issueDaysToClose(issue: Issue): number | null {
  if (!issue.closedAt) return null
  return Math.max(0, diffDays(toISODate(new Date(issue.closedAt)), issueCreatedDay(issue)))
}

export function issueLatestUpdate(issue: Issue): Issue['updates'][number] | null {
  return issue.updates.length ? issue.updates[issue.updates.length - 1] : null
}

/** 最新进展文字；没有更新时退回闭环处理结果或空。 */
export function issueProgressText(issue: Issue): string {
  return issueLatestUpdate(issue)?.note.trim() || issue.resolution.trim()
}

export function issueProgressDay(issue: Issue): string {
  const latest = issueLatestUpdate(issue)
  if (latest) return toISODate(new Date(latest.at))
  if (issue.closedAt) return toISODate(new Date(issue.closedAt))
  return issueCreatedDay(issue)
}

const PRIORITY_RANK: Record<IssuePriority, number> = { high: 0, mid: 1, low: 2 }

/** 默认顺序：逾期未闭环 → 未闭环 → 已闭环，再按计划完成日、优先级。 */
export function sortIssues(list: Issue[], today = todayISO()): Issue[] {
  const group = (issue: Issue): number => {
    if (issue.status !== 'closed') return issueAchievement(issue, today) === 'late' ? 0 : 1
    return 2
  }
  return [...list].sort((a, b) => {
    const ga = group(a)
    const gb = group(b)
    if (ga !== gb) return ga - gb
    if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1
    const pa = PRIORITY_RANK[a.priority]
    const pb = PRIORITY_RANK[b.priority]
    if (pa !== pb) return pa - pb
    return a.createdAt.localeCompare(b.createdAt)
  })
}

export interface IssueFilters {
  owner: string | null
  reporter: string | null
  module: string | null
  priority: IssuePriority | null
  status: IssueStatus | null
  achievement: IssueAchievement | null
  search: string
}

export const EMPTY_ISSUE_FILTERS: IssueFilters = {
  owner: null,
  reporter: null,
  module: null,
  priority: null,
  status: null,
  achievement: null,
  search: '',
}

export function hasActiveIssueFilters(filters: IssueFilters): boolean {
  return Boolean(
    filters.owner ||
      filters.reporter ||
      filters.module ||
      filters.priority ||
      filters.status ||
      filters.achievement ||
      filters.search.trim(),
  )
}

export function filterIssues(
  list: Issue[],
  filters: IssueFilters,
  today = todayISO(),
): Issue[] {
  const search = filters.search.trim().toLowerCase()
  return list.filter((issue) => {
    if (filters.owner && issue.owner !== filters.owner) return false
    if (filters.reporter && issue.reporter !== filters.reporter) return false
    if (!issueModuleMatches(issue, filters.module)) return false
    if (filters.priority && issue.priority !== filters.priority) return false
    if (filters.status && issue.status !== filters.status) return false
    if (filters.achievement && issueAchievement(issue, today) !== filters.achievement) return false
    if (!search) return true
    const text = [
      issue.description,
      issue.module,
      issue.owner,
      issue.reporter,
      issue.resolution,
      ...issue.updates.map((update) => update.note),
    ]
      .join(' ')
      .toLowerCase()
    return text.includes(search)
  })
}

export interface IssueStats {
  total: number
  closed: number
  open: number
  overdueOpen: number
  /** 0–1 */
  rate: number
  /** 平均闭环天数，四舍五入 */
  avgDays: number
}

export function issueStats(list: Issue[], today = todayISO()): IssueStats {
  let closed = 0
  let overdueOpen = 0
  let days = 0
  for (const issue of list) {
    if (issue.status === 'closed') {
      closed += 1
      days += issueDaysToClose(issue) ?? 0
    } else if (issueAchievement(issue, today) === 'late') {
      overdueOpen += 1
    }
  }
  const total = list.length
  return {
    total,
    closed,
    open: total - closed,
    overdueOpen,
    rate: total ? closed / total : 0,
    avgDays: closed ? Math.round(days / closed) : 0,
  }
}

export interface IssueGroupRow {
  key: string
  label: string
  total: number
  closed: number
  open: number
  /** 未闭环 / 总数，用于条形宽度 */
  openRatio: number
}

const STATUS_ORDER: IssueStatus[] = ['open', 'doing', 'closed']
const ACHIEVEMENT_ORDER: IssueAchievement[] = ['normal', 'late']

/**
 * 按某个维度分组统计。责任人/提出人只列出现过的名字；
 * 优先级/闭环/达成固定列出全部选项，0 的也显示。
 */
export function groupIssues(
  list: Issue[],
  dimension: IssueDimension,
  today = todayISO(),
): IssueGroupRow[] {
  const keys: { key: string; label: string }[] = []
  const seen = new Set<string>()

  const push = (key: string, label: string) => {
    if (seen.has(key)) return
    seen.add(key)
    keys.push({ key, label })
  }

  if (dimension === 'owner' || dimension === 'reporter') {
    const names = new Map<string, number>()
    for (const issue of list) {
      const name = (dimension === 'owner' ? issue.owner : issue.reporter).trim()
      if (!name) continue
      names.set(name, (names.get(name) ?? 0) + 1)
    }
    for (const [name] of [...names.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
      push(name, name)
    }
  } else if (dimension === 'module') {
    const modules = new Map<string, number>()
    for (const issue of list) {
      const name = issue.module.trim() || ISSUE_MODULE_NONE
      modules.set(name, (modules.get(name) ?? 0) + 1)
    }
    for (const [name] of [...modules.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    )) {
      push(name, name === ISSUE_MODULE_NONE ? ISSUE_MODULE_NONE_LABEL : name)
    }
  } else if (dimension === 'priority') {
    for (const key of ['high', 'mid', 'low'] as IssuePriority[]) {
      push(key, ISSUE_PRIORITY_LABEL[key])
    }
  } else if (dimension === 'status') {
    for (const key of STATUS_ORDER) push(key, ISSUE_STATUS_LABEL[key])
  } else {
    for (const key of ACHIEVEMENT_ORDER) push(key, ISSUE_ACHIEVEMENT_LABEL[key])
  }

  return keys.map(({ key, label }) => {
    const bucket = list.filter((issue) => {
      if (dimension === 'owner') return issue.owner === key
      if (dimension === 'reporter') return issue.reporter === key
      if (dimension === 'module') return issueModuleMatches(issue, key)
      if (dimension === 'priority') return issue.priority === key
      if (dimension === 'status') return issue.status === key
      return issueAchievement(issue, today) === key
    })
    const closed = bucket.filter((issue) => issue.status === 'closed').length
    return {
      key,
      label,
      total: bucket.length,
      closed,
      open: bucket.length - closed,
      openRatio: bucket.length ? (bucket.length - closed) / bucket.length : 0,
    }
  })
}

export function distinctPeople(list: Issue[], field: 'owner' | 'reporter'): string[] {
  const names = new Set<string>()
  for (const issue of list) {
    const name = issue[field].trim()
    if (name) names.add(name)
  }
  return [...names].sort((a, b) => a.localeCompare(b))
}

export function distinctModules(list: Issue[]): string[] {
  const modules = new Set<string>()
  for (const issue of list) {
    const name = issue.module.trim()
    if (name) modules.add(name)
  }
  return [...modules].sort((a, b) => a.localeCompare(b))
}
