import { describe, expect, it } from 'vitest'
import {
  addDaysISO,
  diffDays,
  dueInfo,
  formatDueFull,
  fromISODate,
  isOverdue,
  isPastDateTime,
  monthGrid,
  nextMondayISO,
  toISODate,
  todayISO,
} from '../dates'

describe('dates', () => {
  it('ISO 日期按本地时间解析，不发生时区偏移', () => {
    const date = fromISODate('2026-11-08')
    expect(date.getFullYear()).toBe(2026)
    expect(date.getMonth()).toBe(10)
    expect(date.getDate()).toBe(8)
    expect(toISODate(date)).toBe('2026-11-08')
  })

  it('跨月加减天数', () => {
    expect(addDaysISO('2026-01-31', 1)).toBe('2026-02-01')
    expect(addDaysISO('2026-03-01', -1)).toBe('2026-02-28')
    expect(addDaysISO('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('diffDays 只比较日历日', () => {
    expect(diffDays('2026-11-08', '2026-11-07')).toBe(1)
    expect(diffDays('2026-11-06', '2026-11-07')).toBe(-1)
  })

  it('逾期判定忽略已完成任务', () => {
    const yesterday = addDaysISO(todayISO(), -1)
    expect(isOverdue({ dueDate: yesterday, dueTime: null, completedAt: null })).toBe(true)
    expect(
      isOverdue({ dueDate: yesterday, dueTime: null, completedAt: '2026-11-07T10:00:00.000Z' }),
    ).toBe(false)
    expect(isOverdue({ dueDate: null, dueTime: null, completedAt: null })).toBe(false)
  })

  it('时间点是否已过', () => {
    const now = new Date(2026, 10, 7, 12, 0)
    expect(isPastDateTime('2026-11-07', '11:59', now)).toBe(true)
    expect(isPastDateTime('2026-11-07', '12:00', now)).toBe(false)
    expect(isPastDateTime('2026-11-07', '12:01', now)).toBe(false)
    expect(isPastDateTime('2026-11-07', null, now)).toBe(false)
    expect(isPastDateTime('2026-11-06', '23:59', now)).toBe(true)
    expect(isPastDateTime('2026-11-08', '00:00', now)).toBe(false)
  })

  it('截止文案：今天 / 明天 / 逾期 N 天', () => {
    const today = todayISO()
    expect(dueInfo({ dueDate: today, dueTime: null, completedAt: null })).toEqual({
      text: '今天',
      tone: 'today',
    })
    expect(dueInfo({ dueDate: addDaysISO(today, 1), dueTime: null, completedAt: null })).toEqual({
      text: '明天',
      tone: 'soon',
    })
    expect(dueInfo({ dueDate: addDaysISO(today, -1), dueTime: null, completedAt: null })).toEqual({
      text: '昨天',
      tone: 'overdue',
    })
    expect(dueInfo({ dueDate: addDaysISO(today, -3), dueTime: null, completedAt: null })).toEqual({
      text: '逾期 3 天',
      tone: 'overdue',
    })
    expect(dueInfo({ dueDate: null, dueTime: null, completedAt: null })).toBeNull()
  })

  it('截止文案带上具体时间', () => {
    const today = todayISO()
    expect(
      dueInfo({ dueDate: addDaysISO(today, 1), dueTime: '14:30', completedAt: null }),
    ).toEqual({ text: '明天 14:30', tone: 'soon' })
    expect(dueInfo({ dueDate: addDaysISO(today, -1), dueTime: '09:00', completedAt: null })).toEqual(
      { text: '昨天 09:00', tone: 'overdue' },
    )
    expect(dueInfo({ dueDate: today, dueTime: '18:00', completedAt: null })?.text).toBe('今天 18:00')
  })

  it('今天已过时间点的任务判为逾期', () => {
    // 00:00 除非现在正好是零点，否则必然已过
    expect(dueInfo({ dueDate: todayISO(), dueTime: '00:00', completedAt: null })?.tone).toBe(
      'overdue',
    )
  })

  it('完整时间戳用于悬停提示', () => {
    expect(formatDueFull({ dueDate: '2026-11-07', dueTime: '10:30', completedAt: null })).toBe(
      '2026-11-07 10:30',
    )
    expect(formatDueFull({ dueDate: '2026-11-07', dueTime: null, completedAt: null })).toBe(
      '2026-11-07',
    )
    expect(formatDueFull({ dueDate: null, dueTime: null, completedAt: null })).toBe('')
  })

  it('月视图固定 42 格且从周一开始', () => {
    const cells = monthGrid(2026, 10) // 2026 年 11 月
    expect(cells).toHaveLength(42)
    expect(cells[0].getDay()).toBe(1)
    expect(cells[0].getDate()).toBe(26) // 10 月 26 日，周一
    expect(cells[41].getDay()).toBe(0)
  })

  it('下周一总是未来日期', () => {
    const next = nextMondayISO()
    const diff = diffDays(next, todayISO())
    expect(diff).toBeGreaterThanOrEqual(1)
    expect(diff).toBeLessThanOrEqual(7)
    expect(fromISODate(next).getDay()).toBe(1)
  })
})
