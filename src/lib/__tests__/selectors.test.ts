import { describe, expect, it } from 'vitest'
import { todayISO } from '../dates'
import {
  groupTasks,
  projectOpenCount,
  smartCount,
  smartTasks,
  sortedColumns,
  startedTodayTasks,
} from '../selectors'
import { makeWorkspace } from './fixtures'

describe('selectors', () => {
  const ws = makeWorkspace()

  it('列按 order 排序', () => {
    expect(sortedColumns(ws, 'p1').map((c) => c.id)).toEqual(['c1', 'c2', 'c3'])
  })

  it('分组按列归位并保持列内顺序', () => {
    const groups = groupTasks(ws, 'p1')
    expect(groups.c1.map((t) => t.id)).toEqual(['t1', 't2', 't3'])
    expect(groups.c2.map((t) => t.id)).toEqual(['t4', 't5'])
    expect(groups.c3.map((t) => t.id)).toEqual(['t6'])
  })

  it('收件箱 = 未完成且无截止日期', () => {
    expect(smartTasks(ws, 'inbox').map((t) => t.id)).toEqual(['t1'])
  })

  it('今天包含逾期，按日期升序', () => {
    expect(smartTasks(ws, 'today').map((t) => t.id)).toEqual(['t3', 't2'])
  })

  it('最近 7 天只含未来 7 天内', () => {
    expect(smartTasks(ws, 'upcoming').map((t) => t.id)).toEqual(['t4'])
  })

  it('已完成按完成时间倒序', () => {
    expect(smartTasks(ws, 'done').map((t) => t.id)).toEqual(['t6'])
  })

  it('同一天内按时间排序，定时任务排在无时间之前', () => {
    const withTimed = {
      ...ws,
      tasks: [
        ...ws.tasks,
        {
          ...ws.tasks[0],
          id: 't7',
          title: '早上九点',
          order: 4096,
          dueDate: todayISO(),
          dueTime: '09:00',
        },
      ],
    }
    const ids = smartTasks(withTimed, 'today').map((t) => t.id)
    // 昨天逾期 → 今天 09:00 → 今天（未设时间）
    expect(ids).toEqual(['t3', 't7', 't2'])
  })

  it('计数与列表一致', () => {
    expect(smartCount(ws, 'inbox')).toBe(1)
    expect(smartCount(ws, 'today')).toBe(2)
    expect(smartCount(ws, 'upcoming')).toBe(1)
    expect(smartCount(ws, 'done')).toBe(1)
    expect(projectOpenCount(ws, 'p1')).toBe(5)
  })

  it('今天清单包含今天开始的任务，收件箱展示已开始提醒', () => {
    const today = todayISO()
    const scheduled = {
      ...ws,
      tasks: [
        ...ws.tasks,
        {
          ...ws.tasks[0],
          id: 't8',
          title: '下午开始',
          startDate: today,
          startTime: '15:00',
          dueDate: today,
        },
      ],
    }
    expect(smartTasks(scheduled, 'today').map((t) => t.id)).toContain('t8')
    expect(smartCount(scheduled, 'today')).toBe(3)

    const started = {
      ...scheduled,
      tasks: scheduled.tasks.map((t) =>
        t.id === 't8' ? { ...t, startedAt: new Date(`${today}T12:00:00`).toISOString() } : t,
      ),
    }
    expect(startedTodayTasks(started).map((t) => t.id)).toEqual(['t8'])
    expect(smartCount(started, 'inbox')).toBe(2)
  })
})
