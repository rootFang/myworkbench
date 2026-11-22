import { describe, expect, it } from 'vitest'
import type { Task, Workspace } from '../../types'
import { projectedOccurrences } from '../recurrence'
import { calendarPlacements } from '../schedule'
import { makeWorkspace } from './fixtures'

function recurringTask(patch: Partial<Task> = {}): Task {
  const ws = makeWorkspace()
  return {
    ...ws.tasks[0],
    id: 'r1',
    title: '例会',
    seriesId: 'r1',
    repeat: { freq: 'weekly', interval: 1, weekdays: [7] },
    startDate: '2026-11-22',
    startTime: '11:22',
    dueDate: '2026-12-06',
    dueTime: '12:30',
    ...patch,
  }
}

function workspaceWith(...tasks: Task[]): Workspace {
  return { ...makeWorkspace(), tasks }
}

describe('日历周期预告', () => {
  it('从开始日展开每一周，开始日和截止日不重复预告', () => {
    const occurrences = projectedOccurrences(
      workspaceWith(recurringTask()),
      'p1',
      '2026-10-26',
      '2026-12-31',
      '2026-11-22',
    )
    expect(occurrences.map((item) => item.date)).toEqual([
      '2026-11-29',
      '2026-12-13',
      '2026-12-20',
      '2026-12-27',
    ])
  })

  it('截止日前的周期日过了仍保留，截止日后的只预告未来', () => {
    const occurrences = projectedOccurrences(
      workspaceWith(recurringTask()),
      'p1',
      '2026-11-01',
      '2026-12-31',
      '2026-12-01',
    )
    expect(occurrences.map((item) => item.date)).toEqual([
      '2026-11-29',
      '2026-12-13',
      '2026-12-20',
      '2026-12-27',
    ])
  })

  it('11月22日创建、12月6日截止的每周任务会显示 11/22、11/29、12/6', () => {
    const task = recurringTask()
    const ws = workspaceWith(task)
    const dates = [
      ...calendarPlacements(task).map((item) => item.date),
      ...projectedOccurrences(ws, 'p1', '2026-10-26', '2026-12-06', '2026-11-22').map(
        (item) => item.date,
      ),
    ].sort()
    expect(dates).toEqual(['2026-11-22', '2026-11-29', '2026-12-06'])
  })

  it('同系列已落成任务的日期不会再次预告', () => {
    const first = recurringTask()
    const next = recurringTask({
      id: 'r2',
      startDate: '2026-11-29',
      dueDate: '2026-12-13',
    })
    const occurrences = projectedOccurrences(
      workspaceWith(first, next),
      'p1',
      '2026-11-01',
      '2026-12-31',
      '2026-11-22',
    )
    expect(occurrences.map((item) => item.date)).toEqual(['2026-12-20', '2026-12-27'])
  })
})
