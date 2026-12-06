import type { Milestone, Task, ViewMode, Workspace } from '../types'
import { addDaysISO, diffDays, fromISODate, isOverdue, toISODate, todayISO } from './dates'
import { issueAchievement, ISSUE_STATUS_LABEL } from './issues'
import { milestoneStatus, projectMilestones, type MilestoneStatus } from './milestones'
import { projectOpenCount, sortedColumns, unscheduledCount } from './selectors'

export interface OverviewKpi {
  open: number
  total: number
  dueThisWeek: number
  dueToday: number
  overdue: number
  completedThisWeek: number
  completionRate: number
  unscheduled: number
}

export type FocusTone = 'late' | 'today' | 'week' | 'later' | 'undated'

export interface OverviewFocusTask {
  task: Task
  tone: FocusTone
}

export interface OverviewMilestone {
  milestone: Milestone
  status: MilestoneStatus
}

export interface OverviewRisk {
  key: 'overdueTasks' | 'lateMilestones' | 'overdueIssues' | 'unscheduled'
  count: number
  title: string
  detail: string
  view: ViewMode
}

export type ActivityKind = 'task' | 'milestone' | 'issue'

export interface OverviewActivity {
  id: string
  kind: ActivityKind
  at: string
  title: string
  detail: string
  taskId?: string
  view?: ViewMode
}

export interface OverviewWorkloadRow {
  columnId: string
  name: string
  count: number
  role: string
  width: number
}

export interface ProjectOverviewData {
  kpi: OverviewKpi
  weekStart: string
  weekEnd: string
  focusTasks: OverviewFocusTask[]
  milestones: OverviewMilestone[]
  risks: OverviewRisk[]
  activities: OverviewActivity[]
  workload: OverviewWorkloadRow[]
}

/** 本周一至周日（本地日期）。 */
export function currentWeekRange(today = todayISO()): { start: string; end: string } {
  const date = fromISODate(today)
  const weekday = (date.getDay() + 6) % 7
  const start = addDaysISO(today, -weekday)
  return { start, end: addDaysISO(start, 6) }
}

function activityInRange(at: string, start: string): boolean {
  const day = toISODate(new Date(at))
  return day >= start
}

function focusTone(task: Task, today: string, weekEnd: string): FocusTone {
  if (isOverdue(task)) return 'late'
  if (task.dueDate === today) return 'today'
  if (task.dueDate && task.dueDate <= weekEnd && task.dueDate > today) return 'week'
  if (!task.dueDate && !task.startDate) return 'undated'
  return 'later'
}

function focusRank(tone: FocusTone): number {
  switch (tone) {
    case 'late':
      return 0
    case 'today':
      return 1
    case 'week':
      return 2
    case 'later':
      return 3
    case 'undated':
      return 4
  }
}

function dueSort(task: Task): string {
  return `${task.dueDate ?? '9999-99-99'}T${task.dueTime ?? '99:99'}`
}

export function buildProjectOverview(
  ws: Workspace,
  projectId: string,
  today = todayISO(),
): ProjectOverviewData {
  const { start: weekStart, end: weekEnd } = currentWeekRange(today)
  const activityStart = addDaysISO(today, -30)
  const tasks = ws.tasks.filter((task) => task.projectId === projectId)
  const openTasks = tasks.filter((task) => !task.completedAt)
  const completedTasks = tasks.filter((task) => Boolean(task.completedAt))
  const completedThisWeek = tasks.filter(
    (task) => task.completedAt && activityInRange(task.completedAt, weekStart),
  )
  const overdueTasks = openTasks.filter((task) => isOverdue(task))
  const dueThisWeek = openTasks.filter(
    (task) => task.dueDate && task.dueDate >= weekStart && task.dueDate <= weekEnd,
  )
  const dueToday = openTasks.filter((task) => task.dueDate === today).length
  const milestones = projectMilestones(ws, projectId)
  const lateMilestones = milestones.filter(
    (milestone) => milestoneStatus(milestone, today).tone === 'late',
  )
  const issues = ws.issues.filter((issue) => issue.projectId === projectId)
  const overdueIssues = issues.filter(
    (issue) => issue.status !== 'closed' && issueAchievement(issue, today) === 'late',
  )
  const unscheduled = unscheduledCount(ws, projectId)
  const total = tasks.length

  const focusTasks = openTasks
    .map((task) => ({ task, tone: focusTone(task, today, weekEnd) }))
    .sort((a, b) => {
      const rank = focusRank(a.tone) - focusRank(b.tone)
      if (rank !== 0) return rank
      const due = dueSort(a.task).localeCompare(dueSort(b.task))
      if (due !== 0) return due
      return b.task.priority - a.task.priority
    })
    .slice(0, 5)

  const risks: OverviewRisk[] = []
  if (overdueTasks.length > 0) {
    const earliest = [...overdueTasks].sort((a, b) => dueSort(a).localeCompare(dueSort(b)))[0]
    const days = Math.max(0, diffDays(today, earliest.dueDate as string))
    risks.push({
      key: 'overdueTasks',
      count: overdueTasks.length,
      title: `${overdueTasks.length} 条任务已逾期`,
      detail: days > 0 ? `最早一条已逾期 ${days} 天` : '需要尽快处理',
      view: 'list',
    })
  }
  if (lateMilestones.length > 0) {
    const first = lateMilestones[0]
    risks.push({
      key: 'lateMilestones',
      count: lateMilestones.length,
      title: `${lateMilestones.length} 个节点已延期`,
      detail: `${first.title} · 计划 ${first.dueDate.slice(5).replace('-', '/')}`,
      view: 'milestones',
    })
  }
  if (overdueIssues.length > 0) {
    const first = overdueIssues[0]
    risks.push({
      key: 'overdueIssues',
      count: overdueIssues.length,
      title: `${overdueIssues.length} 个问题未闭环`,
      detail: `${first.description} · ${ISSUE_STATUS_LABEL[first.status]}`,
      view: 'issues',
    })
  }
  if (unscheduled > 0) {
    risks.push({
      key: 'unscheduled',
      count: unscheduled,
      title: `${unscheduled} 条任务未排期`,
      detail: '没有开始/截止日期',
      view: 'list',
    })
  }

  const activities: OverviewActivity[] = []
  for (const task of tasks) {
    if (task.completedAt && activityInRange(task.completedAt, activityStart)) {
      activities.push({
        id: `task-done-${task.id}`,
        kind: 'task',
        at: task.completedAt,
        title: `完成「${task.title}」`,
        detail: '任务',
        taskId: task.id,
      })
    } else if (activityInRange(task.createdAt, activityStart)) {
      activities.push({
        id: `task-new-${task.id}`,
        kind: 'task',
        at: task.createdAt,
        title: `创建任务「${task.title}」`,
        detail: '任务',
        taskId: task.id,
      })
    }
  }
  for (const milestone of milestones) {
    for (const update of milestone.updates) {
      if (!activityInRange(update.at, activityStart)) continue
      activities.push({
        id: `ms-${milestone.id}-${update.id}`,
        kind: 'milestone',
        at: update.at,
        title: `节点「${milestone.title}」进度更新到 ${update.progress}%`,
        detail: update.content || milestone.deliverable || '关键节点',
        view: 'milestones',
      })
    }
  }
  for (const issue of issues) {
    for (const update of issue.updates) {
      if (!activityInRange(update.at, activityStart)) continue
      activities.push({
        id: `issue-${issue.id}-${update.id}`,
        kind: 'issue',
        at: update.at,
        title:
          update.status === 'closed'
            ? `问题「${issue.description}」已闭环`
            : `问题「${issue.description}」更新进展`,
        detail: update.note || issue.module || '遗留问题',
        view: 'issues',
      })
    }
  }
  activities.sort((a, b) => b.at.localeCompare(a.at))

  const columns = sortedColumns(ws, projectId)
  const counts = columns.map((column) =>
    tasks.filter((task) => task.columnId === column.id && !task.archivedAt).length,
  )
  const max = Math.max(1, ...counts)
  const workload = columns.map((column, index) => ({
    columnId: column.id,
    name: column.name,
    count: counts[index],
    role: column.isDone ? 'done' : (column.role ?? 'custom'),
    width: (counts[index] / max) * 100,
  }))

  return {
    kpi: {
      open: projectOpenCount(ws, projectId),
      total,
      dueThisWeek: dueThisWeek.length,
      dueToday,
      overdue: overdueTasks.length,
      completedThisWeek: completedThisWeek.length,
      completionRate: total > 0 ? Math.round((completedTasks.length / total) * 100) : 0,
      unscheduled,
    },
    weekStart,
    weekEnd,
    focusTasks,
    milestones: milestones
      .filter((milestone) => milestoneStatus(milestone, today).tone !== 'done')
      .map((milestone) => ({ milestone, status: milestoneStatus(milestone, today) }))
      .sort((a, b) => {
        const rank = (tone: MilestoneStatus['tone']) =>
          tone === 'late' ? 0 : tone === 'soon' ? 1 : tone === 'doing' ? 2 : 3
        return rank(a.status.tone) - rank(b.status.tone) || a.milestone.dueDate.localeCompare(b.milestone.dueDate)
      })
      .slice(0, 4),
    risks,
    activities: activities.slice(0, 3),
    workload,
  }
}
