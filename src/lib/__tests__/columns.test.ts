import { describe, expect, it } from 'vitest'
import type { Column, Workspace } from '../../types'
import { addDaysISO, todayISO } from '../dates'
import { ensureColumns, overdueTasks, syncDueColumns, syncStartedColumns } from '../columns'
import { makeWorkspace } from './fixtures'

/** 3 列老数据：没有 role，也没有逾期列。 */
function legacyWorkspace(): Workspace {
  const ws = makeWorkspace()
  return {
    ...ws,
    columns: ws.columns.map(({ role: _role, ...rest }) => rest as Column),
  }
}

function withOverdueColumn(ws: Workspace): Workspace {
  const done = ws.columns.find((c) => c.isDone) as Column
  const overdue: Column = {
    id: 'c4',
    projectId: 'p1',
    name: '逾期任务',
    order: done.order,
    isDone: false,
    role: 'overdue',
  }
  return {
    ...ws,
    columns: [
      ...ws.columns.map((c) => (c.id === done.id ? { ...c, order: done.order + 1024 } : c)),
      overdue,
    ],
  }
}

describe('columns', () => {
  it('老数据补齐系统列：待办 / 进行中 / 逾期任务 / 已完成', () => {
    const next = ensureColumns(legacyWorkspace())
    expect(next.columns.map((c) => c.role)).toEqual(['todo', 'doing', 'overdue', 'done'])
    expect(next.columns.map((c) => c.name)).toEqual(['待办', '进行中', '逾期任务', '已完成'])
    expect(next.columns.find((c) => c.role === 'overdue')?.isDone).toBe(false)
  })

  it('已经完整时保持原引用，不触发写盘', () => {
    const once = ensureColumns(legacyWorkspace())
    expect(ensureColumns(once)).toBe(once)
  })

  it('项目没有列时会建出完整的一套', () => {
    const next = ensureColumns({ ...legacyWorkspace(), columns: [] })
    expect(next.columns.map((c) => c.role)).toEqual(['todo', 'doing', 'overdue', 'done'])
    expect(new Set(next.columns.map((c) => c.id)).size).toBe(4)
  })

  it('到期当天从待办进入进行中，逾期进入逾期列', () => {
    const ws = withOverdueColumn(makeWorkspace())
    const next = syncDueColumns(ws, todayISO())
    const byId = new Map(next.tasks.map((t) => [t.id, t]))

    expect(byId.get('t2')?.columnId).toBe('c2') // 今天到期
    expect(byId.get('t3')?.columnId).toBe('c4') // 昨天逾期
    expect(byId.get('t4')?.columnId).toBe('c2') // 三天后不动
    expect(byId.get('t6')?.columnId).toBe('c3') // 已完成不动
  })

  it('把逾期任务改到未来后回到待办', () => {
    const ws = withOverdueColumn(makeWorkspace())
    const moved = syncDueColumns(ws, todayISO())
    const postponed = {
      ...moved,
      tasks: moved.tasks.map((t) =>
        t.id === 't3' ? { ...t, dueDate: addDaysISO(todayISO(), 3) } : t,
      ),
    }
    const next = syncDueColumns(postponed, todayISO())
    expect(next.tasks.find((t) => t.id === 't3')?.columnId).toBe('c1')
  })

  it('清空日期后从逾期列回到待办', () => {
    const ws = withOverdueColumn(makeWorkspace())
    const moved = syncDueColumns(ws, todayISO())
    const cleared = {
      ...moved,
      tasks: moved.tasks.map((t) => (t.id === 't3' ? { ...t, dueDate: null } : t)),
    }
    const next = syncDueColumns(cleared, todayISO())
    expect(next.tasks.find((t) => t.id === 't3')?.columnId).toBe('c1')
  })

  it('列还没有系统角色时不做移动', () => {
    const ws = legacyWorkspace()
    expect(syncDueColumns(ws, todayISO())).toBe(ws)
  })

  it('逾期任务按截止日期排序', () => {
    const ws = withOverdueColumn(makeWorkspace())
    const list = overdueTasks(ws, todayISO())
    expect(list.map((t) => t.id)).toEqual(['t3'])
  })

  it('有开始时间的任务不会被截止日期提前推进进行中', () => {
    const ws = makeWorkspace()
    const scheduled = {
      ...ws,
      tasks: ws.tasks.map((t) =>
        t.id === 't2' ? { ...t, startDate: todayISO(), startTime: '23:00' } : t,
      ),
    }
    const next = syncDueColumns(scheduled, todayISO())
    expect(next.tasks.find((t) => t.id === 't2')?.columnId).toBe('c1')
  })

  it('到开始时间后从待办移到进行中，并记录 startedAt', () => {
    const ws = makeWorkspace()
    const now = new Date(2026, 10, 20, 10, 30)
    const scheduled = {
      ...ws,
      tasks: ws.tasks.map((t) =>
        t.id === 't2' ? { ...t, startDate: '2026-11-20', startTime: '10:00' } : t,
      ),
    }
    const result = syncStartedColumns(scheduled, now)
    expect(result.started.map((t) => t.id)).toEqual(['t2'])
    const moved = result.ws.tasks.find((t) => t.id === 't2')
    expect(moved?.columnId).toBe('c2')
    expect(moved?.startedAt).not.toBeNull()
  })

  it('没到开始时间或已经提醒过就不再移动', () => {
    const ws = makeWorkspace()
    const now = new Date(2026, 10, 20, 10, 30)
    const future = {
      ...ws,
      tasks: ws.tasks.map((t) =>
        t.id === 't2' ? { ...t, startDate: '2026-11-20', startTime: '11:00' } : t,
      ),
    }
    expect(syncStartedColumns(future, now).started).toHaveLength(0)

    const already = {
      ...future,
      tasks: future.tasks.map((t) =>
        t.id === 't2'
          ? { ...t, startTime: '10:00', startedAt: '2026-11-20T02:00:00.000Z' }
          : t,
      ),
    }
    expect(syncStartedColumns(already, now).started).toHaveLength(0)
  })
})
