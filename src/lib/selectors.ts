import type { Column, Project, SmartView, Task, Workspace } from '../types'
import { addDaysISO, toISODate, todayISO } from './dates'
import { issueAchievement } from './issues'
import { milestoneStatus } from './milestones'
import { sortByOrder } from './order'
import { isTaskActiveOn } from './schedule'

export function sortedProjects(ws: Workspace): Project[] {
  return sortByOrder(ws.projects)
}

export function sortedColumns(ws: Workspace, projectId: string): Column[] {
  return sortByOrder(ws.columns.filter((c) => c.projectId === projectId))
}

export function tasksOfColumn(ws: Workspace, columnId: string): Task[] {
  return sortByOrder(ws.tasks.filter((t) => t.columnId === columnId && !t.archivedAt))
}

/** 项目下按列分组的任务，列顺序与列内顺序都已排好。 */
export function groupTasks(ws: Workspace, projectId: string): Record<string, Task[]> {
  const groups: Record<string, Task[]> = {}
  for (const column of sortedColumns(ws, projectId)) groups[column.id] = []
  for (const task of ws.tasks) {
    if (task.projectId !== projectId || task.archivedAt) continue
    const bucket = groups[task.columnId]
    if (bucket) bucket.push(task)
  }
  for (const key of Object.keys(groups)) groups[key] = sortByOrder(groups[key])
  return groups
}

export function findProject(ws: Workspace, projectId: string | null): Project | null {
  if (!projectId) return null
  return ws.projects.find((p) => p.id === projectId) ?? null
}

export function findColumn(ws: Workspace, columnId: string): Column | null {
  return ws.columns.find((c) => c.id === columnId) ?? null
}

function byDueThenPriority(a: Task, b: Task): number {
  const ad = `${a.dueDate ?? '9999-99-99'}T${a.dueTime ?? '99:99'}`
  const bd = `${b.dueDate ?? '9999-99-99'}T${b.dueTime ?? '99:99'}`
  if (ad !== bd) return ad < bd ? -1 : 1
  return b.priority - a.priority
}

export function smartTasks(ws: Workspace, view: SmartView): Task[] {
  const today = todayISO()
  const horizon = addDaysISO(today, 7)
  switch (view) {
    case 'inbox':
      return ws.tasks
        .filter((t) => !t.completedAt && !t.dueDate && !t.startDate)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    case 'today':
      return ws.tasks
        .filter((t) => isTaskActiveOn(t, today))
        .sort(byDueThenPriority)
    case 'upcoming':
      return ws.tasks
        .filter(
          (t) =>
            !t.completedAt &&
            Boolean(t.dueDate) &&
            (t.dueDate as string) > today &&
            (t.dueDate as string) <= horizon,
        )
        .sort(byDueThenPriority)
    case 'done':
      return ws.tasks
        .filter((t) => Boolean(t.completedAt) && !t.archivedAt)
        .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
        .slice(0, 300)
    case 'archived':
      return ws.tasks
        .filter((t) => Boolean(t.completedAt) && Boolean(t.archivedAt))
        .sort((a, b) => (b.archivedAt ?? '').localeCompare(a.archivedAt ?? ''))
        .slice(0, 300)
  }
}

/** 今天自动开始、还没完成的任务，用于收件箱提醒条。 */
export function startedTodayTasks(ws: Workspace, today = todayISO()): Task[] {
  return ws.tasks
    .filter(
      (task) =>
        !task.completedAt &&
        Boolean(task.startedAt) &&
        toISODate(new Date(task.startedAt as string)) === today,
    )
    .sort((a, b) => (b.startedAt ?? '').localeCompare(a.startedAt ?? ''))
}

export function smartCount(ws: Workspace, view: SmartView): number {
  const today = todayISO()
  const horizon = addDaysISO(today, 7)
  switch (view) {
    case 'inbox': {
      const undated = new Set(
        ws.tasks
          .filter((t) => !t.completedAt && !t.dueDate && !t.startDate)
          .map((t) => t.id),
      )
      for (const task of startedTodayTasks(ws)) undated.add(task.id)
      return undated.size
    }
    case 'today':
      return ws.tasks.filter((t) => isTaskActiveOn(t, today)).length
    case 'upcoming':
      return ws.tasks.filter(
        (t) =>
          !t.completedAt &&
          Boolean(t.dueDate) &&
          (t.dueDate as string) > today &&
          (t.dueDate as string) <= horizon,
      ).length
    case 'done':
      return ws.tasks.filter((t) => Boolean(t.completedAt) && !t.archivedAt).length
    case 'archived':
      return ws.tasks.filter((t) => Boolean(t.completedAt) && Boolean(t.archivedAt)).length
  }
}

export function projectOpenCount(ws: Workspace, projectId: string): number {
  return ws.tasks.filter((t) => t.projectId === projectId && !t.completedAt).length
}

export function projectTotalCount(ws: Workspace, projectId: string): number {
  return ws.tasks.filter((t) => t.projectId === projectId).length
}

/** 未排期（无截止日期、也无开始日期且未完成）的任务数，用于日历视图提示。 */
export function unscheduledCount(ws: Workspace, projectId: string): number {
  return ws.tasks.filter(
    (t) => t.projectId === projectId && !t.completedAt && !t.dueDate && !t.startDate,
  ).length
}

/** 侧栏红点：延期节点 + 逾期未闭环问题。 */
export function projectRiskCount(ws: Workspace, projectId: string): number {
  const today = todayISO()
  const lateMilestones = ws.milestones.filter(
    (m) => m.projectId === projectId && milestoneStatus(m, today).tone === 'late',
  ).length
  const overdueIssues = ws.issues.filter(
    (issue) =>
      issue.projectId === projectId &&
      issue.status !== 'closed' &&
      issueAchievement(issue, today) === 'late',
  ).length
  return lateMilestones + overdueIssues
}
