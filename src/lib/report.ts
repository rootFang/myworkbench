import { addWeeks, startOfWeek, addDays } from 'date-fns'
import type { Issue, Milestone, Project, Task, Workspace } from '../types'
import { PRIORITY_LABEL } from './constants'
import { addDaysISO, diffDays, toISODate, todayISO } from './dates'
import {
  issueClosedAsOf,
  issueClosedDayAsOf,
  issueCreatedDay,
  type IssueStats,
} from './issues'
import {
  completedAsOf,
  createdDay,
  milestoneStatusAt,
  progressAsOf,
  updateDay,
  type MilestoneStatus,
} from './milestones'
import { sortByOrder } from './order'

export interface WeekRange {
  /** 周一，YYYY-MM-DD */
  start: string
  /** 周日，YYYY-MM-DD */
  end: string
  label: string
}

export function weekRange(offset = 0, anchor = new Date()): WeekRange {
  const startDate = startOfWeek(addWeeks(anchor, offset), { weekStartsOn: 1 })
  const endDate = addDays(startDate, 6)
  const sameYear = startDate.getFullYear() === endDate.getFullYear()
  return {
    start: toISODate(startDate),
    end: toISODate(endDate),
    label: sameYear
      ? `${formatDate(startDate)} – ${formatDate(endDate, 'M月d日')}`
      : `${formatDate(startDate)} – ${formatDate(endDate)}`,
  }
}

function formatDate(date: Date, pattern = 'yyyy年M月d日'): string {
  const year = date.getFullYear()
  const month = date.getMonth() + 1
  const day = date.getDate()
  if (pattern === 'M月d日') return `${month}月${day}日`
  return `${year}年${month}月${day}日`
}

/** 周报的「今天」：看历史周时用周日，避免拿现在的进度回看过去。 */
export function reportReference(range: WeekRange, today = todayISO()): string {
  return range.end < today ? range.end : today
}

export interface ReportMilestone {
  milestone: Milestone
  progress: number
  delta: number
  updated: boolean
  doneThisWeek: boolean
  status: MilestoneStatus
  weekContent: string
  /** 本周内的每一条进展，用于周报文本 */
  weekUpdates: Milestone['updates']
}

export interface ReportIssueSummary extends IssueStats {
  createdInWeek: number
  closedInWeek: number
}

export interface ReportGroup {
  project: Project
  tasks: Task[]
  milestones: ReportMilestone[]
  issues: ReportIssueSummary | null
}

export interface ReportRisk {
  project: Project
  row: ReportMilestone
}

export interface WeeklyReport {
  range: WeekRange
  groups: ReportGroup[]
  total: number
  /** 有完成任务的的项目数 */
  projectCount: number
  /** 平均每天完成数 */
  dailyAverage: number
  /** 参考日期（今天或周日） */
  reference: string
  lateMilestones: number
  closedIssues: number
  risks: ReportRisk[]
}

/** 完成时间落在 [start, end]（本地日期，含端点）内的任务。 */
export function tasksCompletedInRange(ws: Workspace, start: string, end: string): Task[] {
  return ws.tasks.filter((task) => {
    if (!task.completedAt) return false
    const day = toISODate(new Date(task.completedAt))
    return day >= start && day <= end
  })
}

export function weekMilestones(
  ws: Workspace,
  range: WeekRange,
  reference = reportReference(range),
): ReportMilestone[] {
  const start = range.start
  const end = range.end
  const before = addDaysISO(start, -1)
  const rows: ReportMilestone[] = []

  for (const milestone of ws.milestones) {
    if (createdDay(milestone) > reference) continue
    const weekUpdates = milestone.updates.filter((update) => {
      const day = updateDay(update.at)
      return day >= start && day <= end && day <= reference
    })
    const dueInWeek = milestone.dueDate >= start && milestone.dueDate <= end
    const doneDay = milestone.completedAt ? toISODate(new Date(milestone.completedAt)) : null
    const doneThisWeek = Boolean(doneDay && doneDay >= start && doneDay <= end && doneDay <= reference)
    const status = milestoneStatusAt(milestone, reference)
    if (!weekUpdates.length && !dueInWeek && !doneThisWeek && status.tone !== 'late') continue

    const progress = completedAsOf(milestone, reference) ? 100 : progressAsOf(milestone, reference)
    const baseline = progressAsOf(milestone, before)
    rows.push({
      milestone,
      progress,
      delta: progress - baseline,
      updated: weekUpdates.length > 0,
      doneThisWeek,
      status,
      weekContent: weekUpdates.length ? weekUpdates[weekUpdates.length - 1].content : '',
      weekUpdates,
    })
  }

  return rows.sort((a, b) => a.milestone.dueDate.localeCompare(b.milestone.dueDate))
}

export function issueSummaryForWeek(
  ws: Workspace,
  projectId: string,
  range: WeekRange,
  reference = reportReference(range),
): ReportIssueSummary | null {
  const issues = ws.issues.filter(
    (issue: Issue) => issue.projectId === projectId && issueCreatedDay(issue) <= reference,
  )
  if (!issues.length) return null

  let createdInWeek = 0
  let closedInWeek = 0
  let closed = 0
  let overdueOpen = 0
  let avgSum = 0
  let avgCount = 0
  for (const issue of issues) {
    const created = issueCreatedDay(issue)
    if (created >= range.start && created <= range.end) createdInWeek += 1
    const closedDay = issueClosedDayAsOf(issue, reference)
    const closedByRef = issueClosedAsOf(issue, reference)
    if (closedByRef) {
      closed += 1
      if (closedDay) {
        if (closedDay >= range.start && closedDay <= range.end) closedInWeek += 1
        const days = Math.max(0, diffDays(closedDay, created))
        avgSum += days
        avgCount += 1
      }
    } else if (issue.dueDate < reference) {
      overdueOpen += 1
    }
  }

  const total = issues.length
  return {
    total,
    closed,
    open: total - closed,
    overdueOpen,
    rate: total ? closed / total : 0,
    avgDays: avgCount ? Math.round(avgSum / avgCount) : 0,
    createdInWeek,
    closedInWeek,
  }
}

export function weeklyReport(ws: Workspace, range: WeekRange, today = todayISO()): WeeklyReport {
  const reference = reportReference(range, today)
  const tasks = tasksCompletedInRange(ws, range.start, range.end).sort((a, b) =>
    (a.completedAt ?? '').localeCompare(b.completedAt ?? ''),
  )

  const byProject = new Map<string, Task[]>()
  for (const task of tasks) {
    const bucket = byProject.get(task.projectId) ?? []
    bucket.push(task)
    byProject.set(task.projectId, bucket)
  }

  const milestoneRows = weekMilestones(ws, range, reference)
  const milestonesByProject = new Map<string, ReportMilestone[]>()
  for (const row of milestoneRows) {
    const bucket = milestonesByProject.get(row.milestone.projectId) ?? []
    bucket.push(row)
    milestonesByProject.set(row.milestone.projectId, bucket)
  }

  const groups: ReportGroup[] = []
  for (const project of sortByOrder(ws.projects)) {
    const projectTasks = byProject.get(project.id) ?? []
    const projectMilestones = milestonesByProject.get(project.id) ?? []
    const issues = issueSummaryForWeek(ws, project.id, range, reference)
    const issueActive = Boolean(
      issues && (issues.createdInWeek > 0 || issues.closedInWeek > 0 || issues.overdueOpen > 0),
    )
    if (!projectTasks.length && !projectMilestones.length && !issueActive) continue
    groups.push({
      project,
      tasks: projectTasks,
      milestones: projectMilestones,
      issues,
    })
  }

  const risks: ReportRisk[] = []
  for (const group of groups) {
    for (const row of group.milestones) {
      if (row.status.tone === 'late') risks.push({ project: group.project, row })
    }
  }

  return {
    range,
    groups,
    total: tasks.length,
    projectCount: groups.length,
    dailyAverage: tasks.length / 7,
    reference,
    lateMilestones: risks.length,
    closedIssues: groups.reduce((sum, group) => sum + (group.issues?.closedInWeek ?? 0), 0),
    risks,
  }
}

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function csvRow(cells: (string | number | null | undefined)[]): string {
  return cells.map(csvCell).join(',')
}

function deltaText(row: ReportMilestone): string {
  if (row.doneThisWeek) return '本周完成'
  if (row.delta !== 0) return `${row.progress - row.delta}% → ${row.progress}%`
  return row.updated ? '已更新' : '无变化'
}

/** 带 BOM 的 UTF-8 CSV，Excel 打开中文不乱码。 */
export function weeklyReportCSV(ws: Workspace, range: WeekRange): string {
  const report = weeklyReport(ws, range)
  const lines: string[] = []
  const now = new Date()
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`

  lines.push(csvRow(['周报', `${range.start} 至 ${range.end}`]))
  lines.push(csvRow(['生成时间', stamp]))
  lines.push(csvRow(['完成任务', report.total]))
  lines.push(csvRow(['延期节点', report.lateMilestones]))
  lines.push(csvRow(['本周闭环问题', report.closedIssues]))
  lines.push('')
  lines.push(csvRow(['项目', '任务', '成果', '状态列', '优先级', '标签', '完成时间', '截止日期']))

  for (const group of report.groups) {
    for (const task of group.tasks) {
      const column = ws.columns.find((c) => c.id === task.columnId)
      const tags = ws.tags
        .filter((tag) => task.tagIds.includes(tag.id))
        .map((tag) => tag.name)
        .join(' / ')
      const completed = task.completedAt ? new Date(task.completedAt) : null
      lines.push(
        csvRow([
          group.project.name,
          task.title,
          task.outcome,
          column?.name ?? '',
          PRIORITY_LABEL[task.priority],
          tags,
          completed
            ? `${toISODate(completed)} ${String(completed.getHours()).padStart(2, '0')}:${String(
                completed.getMinutes(),
              ).padStart(2, '0')}`
            : '',
          task.dueDate ? `${task.dueDate}${task.dueTime ? ` ${task.dueTime}` : ''}` : '',
        ]),
      )
    }
  }

  lines.push('')
  lines.push(csvRow(['关键节点进展']))
  lines.push(
    csvRow(['项目', '节点', '计划完成', '当前进度', '本周进展', '本周交付内容', '状态', '延期天数']),
  )
  for (const group of report.groups) {
    for (const row of group.milestones) {
      lines.push(
        csvRow([
          group.project.name,
          row.milestone.title,
          row.milestone.dueDate,
          `${row.progress}%`,
          deltaText(row),
          row.weekContent,
          row.status.label,
          row.status.tone === 'late' ? row.status.daysLate : '',
        ]),
      )
    }
  }

  lines.push('')
  lines.push(csvRow(['遗留问题闭环']))
  lines.push(
    csvRow([
      '项目',
      '问题总数',
      '已闭环',
      '本周新增',
      '本周闭环',
      '逾期未闭环',
      '闭环率',
      '平均闭环天数',
    ]),
  )
  for (const group of report.groups) {
    const issues = group.issues
    if (!issues) continue
    lines.push(
      csvRow([
        group.project.name,
        issues.total,
        issues.closed,
        issues.createdInWeek,
        issues.closedInWeek,
        issues.overdueOpen,
        `${Math.round(issues.rate * 100)}%`,
        issues.avgDays,
      ]),
    )
  }

  lines.push('')
  lines.push(csvRow(['项目', '完成数']))
  for (const group of report.groups) {
    lines.push(csvRow([group.project.name, group.tasks.length]))
  }
  lines.push(csvRow(['合计', report.total]))

  return `\ufeff${lines.join('\r\n')}\r\n`
}
