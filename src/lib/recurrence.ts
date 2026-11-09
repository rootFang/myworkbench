import type { Task, Workspace } from '../types'
import { todayISO } from './dates'
import { uid } from './id'
import { nextOrder } from './order'
import { nextOccurrenceAfter } from './repeat'
import { sortedColumns } from './selectors'

/**
 * 为周期任务生成下一次任务：放进看板第一个未完成列，日期按规则前进。
 * 找不到可用列（看板只有完成列）时不生成。
 */
export function spawnNextTask(ws: Workspace, task: Task, nowISO: string): Task | null {
  if (!task.repeat) return null

  const target = sortedColumns(ws, task.projectId).find((column) => !column.isDone)
  if (!target) return null

  const base = task.dueDate ?? todayISO()
  const dueDate = nextOccurrenceAfter(task.repeat, base, todayISO())
  const order = nextOrder(ws.tasks.filter((t) => t.columnId === target.id))

  return {
    ...task,
    id: uid('t'),
    columnId: target.id,
    order,
    tagIds: [...task.tagIds],
    dueDate,
    completedAt: null,
    repeat: task.repeat,
    seriesId: task.seriesId ?? task.id,
    createdAt: nowISO,
    updatedAt: nowISO,
  }
}

export interface TaskPlacement {
  columnId: string
  order: number
}

/**
 * 标记完成，并把周期规则交给下一次任务。
 * `placement` 是完成时任务落在哪个完成列、什么顺序。
 */
export function completeTask(
  ws: Workspace,
  taskId: string,
  placement: TaskPlacement,
  nowISO: string,
): Workspace {
  const original = ws.tasks.find((task) => task.id === taskId)
  if (!original) return ws

  const placed: Task = { ...original, ...placement }
  const tasks = ws.tasks.map((task) =>
    task.id === taskId
      ? {
          ...task,
          ...placement,
          completedAt: nowISO,
          updatedAt: nowISO,
          repeat: null,
          seriesId: task.seriesId ?? task.id,
        }
      : task,
  )

  const spawned = spawnNextTask(ws, placed, nowISO)
  return { ...ws, tasks: spawned ? [...tasks, spawned] : tasks }
}
