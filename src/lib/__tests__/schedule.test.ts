import { describe, expect, it } from 'vitest'
import type { Task } from '../../types'
import {
  buildDayBlocks,
  calendarPlacements,
  calendarSortTime,
  defaultStart,
  isDueBeforeStart,
  isTaskActiveOn,
  startNow,
  taskTimeRange,
} from '../schedule'
import { makeWorkspace } from './fixtures'

const base = makeWorkspace().tasks[0]

function task(patch: Partial<Task>): Task {
  return { ...base, id: 'x', ...patch }
}

const NOW = new Date(2026, 10, 20, 10, 30)

describe('任务开始时间', () => {
  it('默认开始取截止日 09:00；已过则取当前时间', () => {
    expect(defaultStart('2026-11-21', NOW)).toEqual({ date: '2026-11-21', time: '09:00' })
    expect(defaultStart('2026-11-20', NOW)).toEqual({ date: '2026-11-20', time: '10:30' })
  })

  it('默认开始取当前日期时间，截止不能早于开始', () => {
    expect(startNow(NOW)).toEqual({ date: '2026-11-20', time: '10:30' })
    expect(isDueBeforeStart('2026-11-20', '10:30', '2026-11-20', '10:00')).toBe(true)
    expect(isDueBeforeStart('2026-11-20', '10:30', '2026-11-20', '10:30')).toBe(false)
    expect(isDueBeforeStart('2026-11-20', '10:30', '2026-11-21', '09:00')).toBe(false)
  })

  it('跨天任务的起止区间会跨到第二天', () => {
    const range = taskTimeRange(
      task({ startDate: '2026-11-20', startTime: '17:00', dueDate: '2026-11-21', dueTime: '10:00' }),
    )
    expect(range?.crossDay).toBe(true)
    expect(range?.end.getDate()).toBe(21)
  })

  it('日视图把跨天任务裁到 08:00–18:00', () => {
    const multi = task({
      startDate: '2026-11-19',
      startTime: '14:00',
      dueDate: '2026-11-21',
      dueTime: '16:00',
    })
    const blocks = buildDayBlocks([multi], '2026-11-20')
    expect(blocks).toHaveLength(1)
    expect(blocks[0].startMin).toBe(0)
    expect(blocks[0].endMin).toBe(600)
    expect(blocks[0].startsBefore).toBe(true)
    expect(blocks[0].endsAfter).toBe(true)
    expect(blocks[0].startLabel).toBe('08:00')
    expect(blocks[0].endLabel).toBe('18:00')
  })

  it('当天开始和结束的任务只显示实际时段', () => {
    const blocks = buildDayBlocks(
      [
        task({
          id: 'a',
          startDate: '2026-11-20',
          startTime: '09:00',
          dueDate: '2026-11-20',
          dueTime: '11:00',
        }),
        task({
          id: 'b',
          startDate: '2026-11-20',
          startTime: '10:00',
          dueDate: '2026-11-20',
          dueTime: '12:00',
        }),
      ],
      '2026-11-20',
    )
    expect(blocks.map((block) => [block.startLabel, block.endLabel])).toEqual([
      ['09:00', '11:00'],
      ['10:00', '12:00'],
    ])
    // 两段重叠时并排显示
    expect(blocks.every((block) => block.columns === 2)).toBe(true)
  })

  it('今天清单包含今天开始和跨天进行中的任务', () => {
    expect(
      isTaskActiveOn(
        task({ startDate: '2026-11-20', startTime: '15:00', dueDate: '2026-11-22' }),
        '2026-11-20',
      ),
    ).toBe(true)
    expect(
      isTaskActiveOn(
        task({ startDate: '2026-11-19', startTime: '15:00', dueDate: '2026-11-21' }),
        '2026-11-20',
      ),
    ).toBe(true)
    expect(
      isTaskActiveOn(
        task({ startDate: '2026-11-21', startTime: '09:00', dueDate: '2026-11-22' }),
        '2026-11-20',
      ),
    ).toBe(false)
  })

  it('跨天任务在开始日和结束日各出现一次，并带标记', () => {
    const multi = task({
      startDate: '2026-11-20',
      startTime: '15:00',
      dueDate: '2026-11-22',
      dueTime: '11:00',
    })
    expect(calendarPlacements(multi)).toEqual([
      { date: '2026-11-20', marker: 'start' },
      { date: '2026-11-22', marker: 'end' },
    ])
    expect(calendarSortTime(multi, 'start')).toBe('15:00')
    expect(calendarSortTime(multi, 'end')).toBe('11:00')

    const sameDay = task({
      startDate: '2026-11-20',
      startTime: '09:00',
      dueDate: '2026-11-20',
      dueTime: '17:30',
    })
    expect(calendarPlacements(sameDay)).toEqual([{ date: '2026-11-20', marker: null }])
    expect(calendarSortTime(sameDay, null)).toBe('17:30')
  })

  it('周期任务从开始日铺到截止日，不带开始/结束标记', () => {
    const recurring = task({
      startDate: '2026-11-22',
      startTime: '11:22',
      dueDate: '2026-12-06',
      dueTime: '12:30',
      repeat: { freq: 'weekly', interval: 1, weekdays: [7] },
    })
    expect(calendarPlacements(recurring)).toEqual([
      { date: '2026-11-22', marker: null },
      { date: '2026-12-06', marker: null },
    ])
    expect(calendarSortTime(recurring, null)).toBe('12:30')
  })
})
