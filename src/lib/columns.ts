import type { Column, ColumnRole, Task, Workspace } from '../types'
import { isPastDateTime, todayISO } from './dates'
import { uid } from './id'
import { ORDER_STEP, sortByOrder } from './order'

type SystemRole = 'todo' | 'doing' | 'overdue'

export const SYSTEM_COLUMN_NAME: Record<SystemRole, string> = {
  todo: '待办',
  doing: '进行中',
  overdue: '逾期任务',
}

const SYSTEM_ROLES: SystemRole[] = ['todo', 'doing', 'overdue']

/** 该列是否参与自动流转（待办 / 进行中 / 逾期）。 */
export function isSystemColumn(column: Column): boolean {
  return SYSTEM_ROLES.includes(column.role as SystemRole)
}

export function roleOf(ws: Workspace, columnId: string): ColumnRole | null {
  return ws.columns.find((c) => c.id === columnId)?.role ?? null
}

function systemColumns(ws: Workspace, projectId: string): Partial<Record<SystemRole, Column>> {
  const result: Partial<Record<SystemRole, Column>> = {}
  for (const column of sortByOrder(ws.columns.filter((c) => c.projectId === projectId))) {
    if (column.role === 'todo' || column.role === 'doing' || column.role === 'overdue') {
      result[column.role] = column
    }
  }
  return result
}

interface ProjectColumns {
  columns: Column[]
  changed: boolean
}

/**
 * 给一个项目补齐系统列：待办 / 进行中 / 逾期任务 / 已完成。
 * 老数据按原顺序认领角色，缺少的列插到合理位置，其余列保持 custom。
 */
function buildProjectColumns(projectId: string, source: Column[]): ProjectColumns {
  const cols = sortByOrder(source)
  if (cols.length === 0) {
    const created = (['todo', 'doing', 'overdue', 'done'] as const).map((role, index) => ({
      id: uid('c'),
      projectId,
      name: role === 'done' ? '已完成' : SYSTEM_COLUMN_NAME[role],
      order: ORDER_STEP * (index + 1),
      isDone: role === 'done',
      role,
    }))
    return { columns: created, changed: true }
  }

  const done =
    cols.find((c) => c.role === 'done') ?? cols.find((c) => c.isDone) ?? cols[cols.length - 1]
  const rest = cols.filter((c) => c.id !== done.id)

  const roleById = new Map<string, ColumnRole>()
  const found: Partial<Record<SystemRole, Column>> = {}
  for (const column of rest) {
    if (column.role === 'todo' || column.role === 'doing' || column.role === 'overdue') {
      if (!found[column.role]) {
        found[column.role] = column
        roleById.set(column.id, column.role)
      }
    } else if (column.role === 'custom') {
      roleById.set(column.id, 'custom')
    }
  }

  for (const column of rest) {
    if (roleById.has(column.id)) continue
    const free = SYSTEM_ROLES.find((role) => !found[role])
    if (free) {
      found[free] = column
      roleById.set(column.id, free)
    } else {
      roleById.set(column.id, 'custom')
    }
  }

  roleById.set(done.id, 'done')

  const ordered: Column[] = [...cols]
  if (!found.todo) {
    const created: Column = {
      id: uid('c'),
      projectId,
      name: SYSTEM_COLUMN_NAME.todo,
      order: 0,
      isDone: false,
      role: 'todo',
    }
    ordered.unshift(created)
  }
  if (!found.doing) {
    const created: Column = {
      id: uid('c'),
      projectId,
      name: SYSTEM_COLUMN_NAME.doing,
      order: 0,
      isDone: false,
      role: 'doing',
    }
    const todoIndex = ordered.findIndex((c) => c.id === found.todo?.id || c.role === 'todo')
    ordered.splice(todoIndex + 1, 0, created)
  }
  if (!found.overdue) {
    const created: Column = {
      id: uid('c'),
      projectId,
      name: SYSTEM_COLUMN_NAME.overdue,
      order: 0,
      isDone: false,
      role: 'overdue',
    }
    const doneIndex = ordered.findIndex((c) => c.id === done.id)
    ordered.splice(doneIndex, 0, created)
  }

  let changed = ordered.length !== cols.length
  const next = ordered.map((column, index) => {
    const role =
      column.id === done.id
        ? 'done'
        : column.role === 'custom'
          ? 'custom'
          : roleById.get(column.id) ?? column.role ?? 'custom'
    const isDone = role === 'done'
    const order = ORDER_STEP * (index + 1)
    if (column.role !== role || column.isDone !== isDone) changed = true
    return { ...column, role, isDone, order }
  })

  return { columns: next, changed }
}

/**
 * 保证每个项目都有完整的系统列。已完整时原样返回，避免无意义的写盘。
 */
export function ensureColumns(ws: Workspace): Workspace {
  let changed = false
  const rebuilt: Column[] = []
  for (const project of ws.projects) {
    const source = ws.columns.filter((c) => c.projectId === project.id)
    const result = buildProjectColumns(project.id, source)
    if (result.changed) changed = true
    rebuilt.push(...result.columns)
  }

  if (!changed) return ws

  const projectIds = new Set(ws.projects.map((p) => p.id))
  const orphans = ws.columns.filter((c) => !projectIds.has(c.projectId))
  return { ...ws, columns: [...rebuilt, ...orphans] }
}

/** 未完成且截止日期早于今天的任务。 */
export function overdueTasks(ws: Workspace, today: string = todayISO()): Task[] {
  return ws.tasks
    .filter((t) => !t.completedAt && Boolean(t.dueDate) && (t.dueDate as string) < today)
    .sort((a, b) => {
      const ad = `${a.dueDate ?? ''}T${a.dueTime ?? '99:99'}`
      const bd = `${b.dueDate ?? ''}T${b.dueTime ?? '99:99'}`
      return ad === bd ? a.order - b.order : ad < bd ? -1 : 1
    })
}

/**
 * 按截止日期自动流转列：
 * - 到期当天在「待办」→ 移到「进行中」
 * - 已过期 → 移到「逾期任务」
 * - 改到未来（或清空日期）→ 从「逾期任务」回到「待办」
 */
export function syncDueColumns(ws: Workspace, today: string = todayISO()): Workspace {
  const columnById = new Map(ws.columns.map((c) => [c.id, c]))
  const systems = new Map<string, Partial<Record<SystemRole, Column>>>()
  for (const project of ws.projects) systems.set(project.id, systemColumns(ws, project.id))

  const maxOrder = new Map<string, number>()
  for (const task of ws.tasks) {
    maxOrder.set(task.columnId, Math.max(maxOrder.get(task.columnId) ?? 0, task.order))
  }

  let moved = 0
  const tasks = ws.tasks.map((task) => {
    if (task.completedAt) return task
    const system = systems.get(task.projectId)
    if (!system) return task

    const role = columnById.get(task.columnId)?.role ?? null
    let target: Column | null = null

    if (!task.dueDate) {
      if (role === 'overdue' && system.todo) target = system.todo
    } else if (task.dueDate < today) {
      if (role !== 'overdue' && system.overdue) target = system.overdue
    } else if (task.dueDate === today) {
      // 有开始时间的任务由「到点开始」逻辑负责，避免早上就被截止日期提前推进进行中
      const hasStart = Boolean(task.startDate && task.startTime)
      if (!hasStart && role === 'todo' && system.doing) target = system.doing
    } else if (role === 'overdue' && system.todo) {
      target = system.todo
    }

    if (!target || target.id === task.columnId) return task
    const order = (maxOrder.get(target.id) ?? 0) + ORDER_STEP
    maxOrder.set(target.id, order)
    moved += 1
    return { ...task, columnId: target.id, order }
  })

  return moved === 0 ? ws : { ...ws, tasks }
}

export interface StartedSyncResult {
  ws: Workspace
  started: Task[]
}

/**
 * 到点自动开始：待办列里已经到开始时间的任务移到进行中，并记录 startedAt。
 * 只处理待办 → 进行中；已在自定义列、完成列或逾期列的任务不抢。
 */
export function syncStartedColumns(ws: Workspace, now = new Date()): StartedSyncResult {
  const columnById = new Map(ws.columns.map((c) => [c.id, c]))
  const systems = new Map<string, Partial<Record<SystemRole, Column>>>()
  for (const project of ws.projects) systems.set(project.id, systemColumns(ws, project.id))

  const maxOrder = new Map<string, number>()
  for (const task of ws.tasks) {
    maxOrder.set(task.columnId, Math.max(maxOrder.get(task.columnId) ?? 0, task.order))
  }

  const started: Task[] = []
  const tasks = ws.tasks.map((task) => {
    if (task.completedAt || task.startedAt) return task
    if (!task.startDate || !task.startTime) return task
    if (!isPastDateTime(task.startDate, task.startTime, now)) return task
    if ((columnById.get(task.columnId)?.role ?? null) !== 'todo') return task
    const doing = systems.get(task.projectId)?.doing
    if (!doing) return task

    const order = (maxOrder.get(doing.id) ?? 0) + ORDER_STEP
    maxOrder.set(doing.id, order)
    const timestamp = now.toISOString()
    const next: Task = {
      ...task,
      columnId: doing.id,
      order,
      startedAt: timestamp,
      updatedAt: timestamp,
    }
    started.push(next)
    return next
  })

  return started.length ? { ws: { ...ws, tasks }, started } : { ws, started: [] }
}
