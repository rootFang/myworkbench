import { addDays, addWeeks, startOfWeek } from 'date-fns'
import type { Project, Task, Workspace } from '../types'
import { PRIORITY_LABEL } from './constants'
import { toISODate } from './dates'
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

export interface ReportGroup {
  project: Project
  tasks: Task[]
}

export interface WeeklyReport {
  range: WeekRange
  groups: ReportGroup[]
  total: number
  /** 有完成任务的的项目数 */
  projectCount: number
  /** 平均每天完成数 */
  dailyAverage: number
}

/** 完成时间落在 [start, end]（本地日期，含端点）内的任务。 */
export function tasksCompletedInRange(ws: Workspace, start: string, end: string): Task[] {
  return ws.tasks.filter((task) => {
    if (!task.completedAt) return false
    const day = toISODate(new Date(task.completedAt))
    return day >= start && day <= end
  })
}

export function weeklyReport(ws: Workspace, range: WeekRange): WeeklyReport {
  const tasks = tasksCompletedInRange(ws, range.start, range.end).sort((a, b) =>
    (a.completedAt ?? '').localeCompare(b.completedAt ?? ''),
  )

  const byProject = new Map<string, Task[]>()
  for (const task of tasks) {
    const bucket = byProject.get(task.projectId) ?? []
    bucket.push(task)
    byProject.set(task.projectId, bucket)
  }

  const groups: ReportGroup[] = []
  for (const project of sortByOrder(ws.projects)) {
    const bucket = byProject.get(project.id)
    if (bucket?.length) groups.push({ project, tasks: bucket })
  }

  return {
    range,
    groups,
    total: tasks.length,
    projectCount: groups.length,
    dailyAverage: tasks.length / 7,
  }
}

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function csvRow(cells: (string | number | null | undefined)[]): string {
  return cells.map(csvCell).join(',')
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
  lines.push(csvRow(['项目', '完成数']))
  for (const group of report.groups) {
    lines.push(csvRow([group.project.name, group.tasks.length]))
  }
  lines.push(csvRow(['合计', report.total]))

  return `\ufeff${lines.join('\r\n')}\r\n`
}
