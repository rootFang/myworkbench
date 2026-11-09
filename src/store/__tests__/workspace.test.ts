import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeWorkspace } from '../../lib/__tests__/fixtures'
import { useStore } from '../workspace'

vi.mock('../../lib/persistence', () => ({
  scheduleSave: vi.fn(),
  loadFromDisk: vi.fn(async () => ({ ws: null, note: null })),
  setSaveErrorHandler: vi.fn(),
  isTauri: false,
}))

const state = () => useStore.getState()
const task = (id: string) => state().ws.tasks.find((t) => t.id === id)
const columnTasks = (columnId: string) =>
  state()
    .ws.tasks.filter((t) => t.columnId === columnId)
    .sort((a, b) => a.order - b.order)
    .map((t) => t.id)

describe('workspace store', () => {
  beforeEach(() => {
    useStore.setState({ ws: makeWorkspace(), drawerTaskId: null, activeProjectId: 'p1' })
  })

  it('同列拖动按落点重排并重编号', () => {
    state().moveTask('t1', 'c1', 2)
    expect(columnTasks('c1')).toEqual(['t2', 't3', 't1'])
    expect(columnTasks('c1').map((id) => task(id)?.order)).toEqual([1024, 2048, 3072])
  })

  it('跨列拖动同步列 ID，拖入完成列即视为完成', () => {
    state().moveTask('t1', 'c3', 0)
    expect(task('t1')?.columnId).toBe('c3')
    expect(task('t1')?.completedAt).not.toBeNull()
    expect(columnTasks('c3')[0]).toBe('t1')
  })

  it('从完成列拖出会清除完成状态', () => {
    state().moveTask('t6', 'c1', 0)
    expect(task('t6')?.columnId).toBe('c1')
    expect(task('t6')?.completedAt).toBeNull()
    expect(columnTasks('c1')[0]).toBe('t6')
  })

  it('勾选完成移入完成列末尾', () => {
    state().toggleComplete('t1')
    expect(task('t1')?.columnId).toBe('c3')
    expect(task('t1')?.completedAt).not.toBeNull()
    expect(columnTasks('c3')).toEqual(['t6', 't1'])
  })

  it('取消完成回到第一列顶部', () => {
    state().toggleComplete('t1')
    state().toggleComplete('t1')
    expect(task('t1')?.columnId).toBe('c1')
    expect(task('t1')?.completedAt).toBeNull()
    expect(columnTasks('c1')[0]).toBe('t1')
  })

  it('删除列时任务移动到第一列末尾，不丢任务', () => {
    state().deleteColumn('c2')
    expect(state().ws.columns.some((c) => c.id === 'c2')).toBe(false)
    expect(columnTasks('c1')).toEqual(['t1', 't2', 't3', 't4', 't5'])
    expect(task('t4')?.columnId).toBe('c1')
  })

  it('设为完成列会补齐完成时间并取消旧完成列', () => {
    state().setDoneColumn('c2')
    expect(state().ws.columns.find((c) => c.id === 'c2')?.isDone).toBe(true)
    expect(state().ws.columns.find((c) => c.id === 'c3')?.isDone).toBe(false)
    expect(task('t4')?.completedAt).not.toBeNull()
    expect(task('t5')?.completedAt).not.toBeNull()
  })

  it('新增任务追加到列末尾', () => {
    const id = state().addTask('c1', '  新任务  ')
    expect(id).not.toBeNull()
    expect(task(id as string)?.title).toBe('新任务')
    expect(columnTasks('c1').at(-1)).toBe(id)
  })

  it('设置时间不会影响日期', () => {
    state().updateTask('t2', { dueTime: '09:30' })
    expect(task('t2')?.dueTime).toBe('09:30')
    expect(task('t2')?.dueDate).toBeTruthy()
  })

  it('清空日期时一并清空时间', () => {
    state().updateTask('t2', { dueTime: '09:30' })
    state().updateTask('t2', { dueDate: null })
    expect(task('t2')?.dueDate).toBeNull()
    expect(task('t2')?.dueTime).toBeNull()
  })

  it('新增任务可带日期与时间', () => {
    const id = state().addTask('c1', '定时任务', '2026-11-09', '14:00')
    expect(task(id as string)?.dueDate).toBe('2026-11-09')
    expect(task(id as string)?.dueTime).toBe('14:00')
  })

  it('空标题不创建任务', () => {
    expect(state().addTask('c1', '   ')).toBeNull()
  })

  it('新增任务可带周期，缺日期时以今天为锚点', () => {
    const id = state().addTask('c1', '周会', null, null, {
      repeat: { freq: 'weekly', interval: 1, weekdays: [] },
    })
    const created = task(id as string)
    expect(created?.dueDate).toBeTruthy()
    expect(created?.repeat?.freq).toBe('weekly')
    expect(created?.repeat?.weekdays).toHaveLength(1)
  })

  it('完成周期任务后自动生成下一次，并移走重复规则', () => {
    const id = state().addTask('c1', '每周同步', '2099-01-05', '10:00', {
      repeat: { freq: 'weekly', interval: 1, weekdays: [1] },
    }) as string

    state().toggleComplete(id)

    const done = task(id)
    expect(done?.completedAt).not.toBeNull()
    expect(done?.repeat).toBeNull()
    expect(done?.seriesId).toBe(id)

    const next = state().ws.tasks.find((item) => item.id !== id && item.seriesId === id)
    expect(next).toBeTruthy()
    expect(next?.dueDate).toBe('2099-01-12')
    expect(next?.columnId).toBe('c1')
    expect(next?.repeat?.freq).toBe('weekly')
  })

  it('拖进完成列同样会生成下一次', () => {
    const id = state().addTask('c1', '双周会', '2099-01-05', null, {
      repeat: { freq: 'weekly', interval: 2, weekdays: [1] },
    }) as string

    state().moveTask(id, 'c3', 0)

    const next = state().ws.tasks.find((item) => item.id !== id && item.seriesId === id)
    expect(next?.dueDate).toBe('2099-01-19')
  })

  it('直接添加到完成列的任务不会保留周期', () => {
    const id = state().addTask('c3', '已完成任务', '2099-01-05', null, {
      repeat: { freq: 'weekly', interval: 1, weekdays: [1] },
    }) as string
    expect(task(id)?.repeat).toBeNull()
  })
})
