import type { Task, Workspace } from '../types'
import { addDaysISO, diffDays, todayISO } from './dates'
import { uid } from './id'
import { nextOrder } from './order'
import { nextRepeatDate, repeatSummary } from './repeat'
import { sortedColumns } from './selectors'

/**
 * 标记完成。周期规则保留在任务上，供日历展开后续安排；
 * 下一次任务由 materializeRecurring 在日期到达时生成。
 */
export interface TaskPlacement {
  columnId: string
  order: number
}

export function completeTask(
  ws: Workspace,
  taskId: string,
  placement: TaskPlacement,
  nowISO: string,
): Workspace {
  return {
    ...ws,
    tasks: ws.tasks.map((task) =>
      task.id === taskId
        ? {
            ...task,
            ...placement,
            completedAt: nowISO,
            updatedAt: nowISO,
            seriesId: task.seriesId ?? (task.repeat ? task.id : null),
          }
        : task,
    ),
  }
}

/**
 * 到了新的一周（或新的一月/一天），把每个周期系列里「当前这一次」变成真实任务。
 * 只补最近一次，不把过去错过的每次全部铺出来，避免一次生成几十条逾期任务。
 */
export function materializeRecurring(ws: Workspace, today = todayISO()): Workspace {
  const series = new Map<string, Task[]>()
  for (const task of ws.tasks) {
    if (!task.repeat || !task.dueDate) continue
    const key = task.seriesId ?? task.id
    const list = series.get(key) ?? []
    list.push(task)
    series.set(key, list)
  }
  if (series.size === 0) return ws

  const tasks = [...ws.tasks]
  const now = new Date().toISOString()
  let changed = false

  for (const [key, list] of series) {
    list.sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''))
    const latest = list[list.length - 1]
    if (!latest.repeat || !latest.dueDate) continue

    // 找到今天之前（含今天）的最后一个周期日
    let next = nextRepeatDate(latest.repeat, latest.dueDate)
    let current = latest.dueDate
    let guard = 0
    while (next <= today && guard < 500) {
      current = next
      next = nextRepeatDate(latest.repeat, next)
      guard += 1
    }
    if (current <= latest.dueDate) continue
    if (tasks.some((task) => (task.seriesId ?? task.id) === key && task.dueDate === current)) {
      continue
    }

    const target = sortedColumns(ws, latest.projectId).find((column) => !column.isDone)
    if (!target) continue

    // 开始日相对截止日的偏移跟着周期一起移动
    const startOffset =
      latest.startDate && latest.dueDate ? diffDays(latest.startDate, latest.dueDate) : 0

    tasks.push({
      ...latest,
      id: uid('t'),
      columnId: target.id,
      order: nextOrder(tasks.filter((task) => task.columnId === target.id)),
      tagIds: [...latest.tagIds],
      startDate: latest.startDate ? addDaysISO(current, startOffset) : null,
      startTime: latest.startTime,
      startedAt: null,
      dueDate: current,
      completedAt: null,
      repeat: latest.repeat,
      seriesId: key,
      createdAt: now,
      updatedAt: now,
    })
    changed = true
  }

  return changed ? { ...ws, tasks } : ws
}

export interface ProjectedOccurrence {
  date: string
  task: Task
  summary: string
}

/**
 * 日历用的「未来周期预告」：从每个系列最近一条任务往后展开到 rangeEnd。
 * 只返回今天之后的日期，已经到期的由 materializeRecurring 变成真实任务。
 */
export function projectedOccurrences(
  ws: Workspace,
  projectId: string,
  rangeStart: string,
  rangeEnd: string,
  today = todayISO(),
): ProjectedOccurrence[] {
  const latestBySeries = new Map<string, Task>()
  for (const task of ws.tasks) {
    if (task.projectId !== projectId || !task.repeat || !task.dueDate) continue
    const key = task.seriesId ?? task.id
    const current = latestBySeries.get(key)
    if (!current || (task.dueDate ?? '') > (current.dueDate ?? '')) {
      latestBySeries.set(key, task)
    }
  }

  const occurrences: ProjectedOccurrence[] = []
  for (const [key, task] of latestBySeries) {
    if (!task.repeat || !task.dueDate) continue
    let date = nextRepeatDate(task.repeat, task.dueDate)
    let guard = 0
    while (date <= rangeEnd && guard < 400) {
      if (date >= rangeStart && date > today) {
        const exists = ws.tasks.some(
          (item) => (item.seriesId ?? item.id) === key && item.dueDate === date,
        )
        if (!exists) {
          occurrences.push({ date, task, summary: repeatSummary(task.repeat) })
        }
      }
      const following = nextRepeatDate(task.repeat, date)
      if (following <= date) break
      date = following
      guard += 1
    }
  }

  return occurrences.sort((a, b) => a.date.localeCompare(b.date))
}
