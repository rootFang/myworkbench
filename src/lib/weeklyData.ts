import type { Issue, IssueStatus, Milestone, Project, Task, Workspace } from '../types'
import { addDaysISO, diffDays, toISODate, todayISO } from './dates'
import {
  issueClosedAsOf,
  issueClosedDayAsOf,
  issueCreatedDay,
  issueNoteAsOf,
  issueStatusAsOf,
} from './issues'
import { completedAsOf, createdDay, progressAsOf } from './milestones'
import { sortByOrder } from './order'
import { weeklyReport, type ReportMilestone, type WeekRange } from './report'

export interface WeeklyTaskRow {
  project: Project
  task: Task
}

export interface WeeklyMilestoneRow {
  project: Project
  row: ReportMilestone
}

export interface WeeklyClosedIssueRow {
  project: Project
  issue: Issue
  closedDay: string
  resolution: string
}

export interface WeeklyOpenIssueRow {
  project: Project
  issue: Issue
  status: IssueStatus
  note: string
  lateDays: number
}

export type NextTone = 'late' | 'soon' | 'doing' | 'idle'

export interface WeeklyNextRow {
  project: Project
  milestone: Milestone
  progress: number
  overdueDays: number
  daysLeft: number
  tone: NextTone
  statusLabel: string
}

export interface WeeklyReportData {
  range: WeekRange
  reference: string
  tasks: WeeklyTaskRow[]
  milestones: WeeklyMilestoneRow[]
  totalTasks: number
  projectCount: number
  lateMilestones: number
  closedIssuesThisWeek: number
  issues: {
    total: number
    closed: number
    open: number
    overdueOpen: number
    createdInWeek: number
    closedInWeek: number
    rate: number
    avgDays: number
    closedRows: WeeklyClosedIssueRow[]
    openRows: WeeklyOpenIssueRow[]
  }
  next: WeeklyNextRow[]
}

function projectMap(ws: Workspace): Map<string, Project> {
  return new Map(ws.projects.map((project) => [project.id, project]))
}

function planLabel(issue: Issue): string {
  return issue.dueDate.slice(5).replace('-', '/')
}

export function buildWeeklyReportData(
  ws: Workspace,
  range: WeekRange,
  today = todayISO(),
): WeeklyReportData {
  const report = weeklyReport(ws, range, today)
  const reference = report.reference
  const projects = sortByOrder(ws.projects)
  const projectById = projectMap(ws)

  const tasks: WeeklyTaskRow[] = []
  const milestones: WeeklyMilestoneRow[] = []
  for (const group of report.groups) {
    for (const task of group.tasks) tasks.push({ project: group.project, task })
    for (const row of group.milestones) milestones.push({ project: group.project, row })
  }

  const issues = ws.issues.filter((issue) => issueCreatedDay(issue) <= reference)
  const closedIssues = issues.filter((issue) => issueClosedAsOf(issue, reference))
  const openIssues = issues.filter((issue) => !issueClosedAsOf(issue, reference))
  const createdInWeek = issues.filter((issue) => {
    const day = issueCreatedDay(issue)
    return day >= range.start && day <= range.end
  })
  const closedInWeek = issues.filter((issue) => {
    if (!issueClosedAsOf(issue, reference)) return false
    const day = issueClosedDayAsOf(issue, reference)
    return Boolean(day && day >= range.start && day <= range.end)
  })
  const overdueOpen = openIssues.filter((issue) => issue.dueDate < reference)
  const rate = issues.length ? Math.round((closedIssues.length / issues.length) * 100) : 0
  const avgDays = closedIssues.length
    ? Math.round(
        closedIssues.reduce((sum, issue) => {
          const day = issueClosedDayAsOf(issue, reference)
          return sum + (day ? Math.max(0, diffDays(day, issueCreatedDay(issue))) : 0)
        }, 0) / closedIssues.length,
      )
    : 0

  const closedRows: WeeklyClosedIssueRow[] = closedInWeek
    .map((issue) => {
      const closedDay = issueClosedDayAsOf(issue, reference)
      const project = projectById.get(issue.projectId)
      if (!closedDay || !project) return null
      return { project, issue, closedDay, resolution: issue.resolution }
    })
    .filter((row): row is WeeklyClosedIssueRow => Boolean(row))
    .sort((a, b) => a.closedDay.localeCompare(b.closedDay))

  const projectOrder = new Map(projects.map((project, index) => [project.id, index]))
  const openRows: WeeklyOpenIssueRow[] = openIssues
    .map((issue) => {
      const project = projectById.get(issue.projectId)
      if (!project) return null
      return {
        project,
        issue,
        status: issueStatusAsOf(issue, reference),
        note: issueNoteAsOf(issue, reference),
        lateDays:
          issue.dueDate < reference ? Math.max(0, diffDays(reference, issue.dueDate)) : 0,
      }
    })
    .filter((row): row is WeeklyOpenIssueRow => Boolean(row))
    .sort((a, b) => {
      const pa = projectOrder.get(a.project.id) ?? 0
      const pb = projectOrder.get(b.project.id) ?? 0
      if (pa !== pb) return pa - pb
      return a.issue.dueDate.localeCompare(b.issue.dueDate)
    })

  const nextStart = addDaysISO(range.end, 1)
  const nextEnd = addDaysISO(range.end, 7)
  const next: WeeklyNextRow[] = []
  for (const project of projects) {
    for (const milestone of ws.milestones) {
      if (milestone.projectId !== project.id) continue
      if (createdDay(milestone) > reference) continue
      if (completedAsOf(milestone, reference)) continue
      const progress = progressAsOf(milestone, reference)
      if (progress >= 100) continue
      const overdue = milestone.dueDate < reference
      const dueNextWeek = milestone.dueDate >= nextStart && milestone.dueDate <= nextEnd
      if (!overdue && !dueNextWeek) continue
      const overdueDays = overdue ? Math.max(0, diffDays(reference, milestone.dueDate)) : 0
      const daysLeft = overdue ? 0 : diffDays(milestone.dueDate, reference)
      const tone: NextTone = overdue
        ? 'late'
        : progress <= 0
          ? 'idle'
          : daysLeft <= 7
            ? 'soon'
            : 'doing'
      const statusLabel =
        tone === 'late'
          ? `已延期 ${overdueDays} 天`
          : tone === 'soon'
            ? `还剩 ${daysLeft} 天`
            : tone === 'doing'
              ? '进行中'
              : '未开始'
      next.push({
        project,
        milestone,
        progress,
        overdueDays,
        daysLeft,
        tone,
        statusLabel,
      })
    }
  }
  next.sort((a, b) => a.milestone.dueDate.localeCompare(b.milestone.dueDate))

  return {
    range,
    reference,
    tasks,
    milestones,
    totalTasks: report.total,
    projectCount: report.projectCount,
    lateMilestones: report.lateMilestones,
    closedIssuesThisWeek: closedInWeek.length,
    issues: {
      total: issues.length,
      closed: closedIssues.length,
      open: openIssues.length,
      overdueOpen: overdueOpen.length,
      createdInWeek: createdInWeek.length,
      closedInWeek: closedInWeek.length,
      rate,
      avgDays,
      closedRows,
      openRows,
    },
    next,
  }
}

export function issuePlanText(issue: Issue, reference: string): string {
  if (issue.dueDate < reference) {
    return `计划 ${planLabel(issue)}（已逾期 ${Math.max(
      0,
      diffDays(reference, issue.dueDate),
    )} 天）`
  }
  return `计划 ${planLabel(issue)}（还剩 ${Math.max(
    0,
    diffDays(issue.dueDate, reference),
  )} 天）`
}

export function dateLabel(iso: string): string {
  return iso.slice(5).replace('-', '/')
}

/** 周报里的问标题：有模块时带上模块前缀，保持表格列数不变。 */
export function issueReportTitle(issue: Issue): string {
  const module = issue.module.trim()
  return module ? `【${module}】${issue.description}` : issue.description
}

export function todayLabel(): string {
  return toISODate(new Date())
}
