import { describe, expect, it } from 'vitest'
import {
  clampInterval,
  makeRepeatRule,
  nextOccurrenceAfter,
  nextRepeatDate,
  repeatEquals,
  repeatSummary,
  weekdayOf,
} from '../repeat'

describe('周期规则', () => {
  it('识别星期，周一为 1、周日为 7', () => {
    expect(weekdayOf('2026-11-09')).toBe(1)
    expect(weekdayOf('2026-11-15')).toBe(7)
  })

  it('每周默认取基准日期的星期', () => {
    const rule = makeRepeatRule('weekly', '2026-11-09')
    expect(rule.weekdays).toEqual([1])
    expect(nextRepeatDate(rule, '2026-11-09')).toBe('2026-11-16')
  })

  it('每周多选星期时取最近的一天', () => {
    const rule = { freq: 'weekly' as const, interval: 1, weekdays: [1, 4] }
    expect(nextRepeatDate(rule, '2026-11-09')).toBe('2026-11-12')
    expect(nextRepeatDate(rule, '2026-11-12')).toBe('2026-11-16')
  })

  it('双周规则会跳过中间一周', () => {
    const rule = { freq: 'weekly' as const, interval: 2, weekdays: [1] }
    expect(nextRepeatDate(rule, '2026-11-09')).toBe('2026-11-23')
    expect(nextRepeatDate(rule, '2026-11-23')).toBe('2026-12-07')
  })

  it('跨月与跨年', () => {
    const weekly = makeRepeatRule('weekly', '2026-12-28')
    expect(nextRepeatDate(weekly, '2026-12-28')).toBe('2027-01-04')

    const daily = { freq: 'daily' as const, interval: 3, weekdays: [] }
    expect(nextRepeatDate(daily, '2026-12-31')).toBe('2027-01-03')
  })

  it('每月按 addMonths 处理月末', () => {
    const monthly = { freq: 'monthly' as const, interval: 1, weekdays: [] }
    expect(nextRepeatDate(monthly, '2026-01-31')).toBe('2026-02-28')
  })

  it('补做旧任务时，下一次排到今天之后', () => {
    const rule = makeRepeatRule('weekly', '2026-11-02')
    expect(nextOccurrenceAfter(rule, '2026-11-02', '2026-11-09')).toBe('2026-11-16')
  })

  it('尚未到期的任务不会被跳过', () => {
    const rule = makeRepeatRule('weekly', '2026-11-16')
    expect(nextOccurrenceAfter(rule, '2026-11-16', '2026-11-09')).toBe('2026-11-23')
  })

  it('间隔会被限制在合理范围', () => {
    expect(clampInterval(0, 'daily')).toBe(1)
    expect(clampInterval(999, 'weekly')).toBe(52)
    expect(clampInterval(Number.NaN, 'monthly')).toBe(1)
  })

  it('生成可读描述', () => {
    expect(repeatSummary(null)).toBe('不重复')
    expect(repeatSummary(makeRepeatRule('weekly', '2026-11-09'))).toBe('每周一')
    expect(repeatSummary({ freq: 'weekly', interval: 2, weekdays: [1, 4] })).toBe(
      '每 2 周 · 周一、周四',
    )
    expect(repeatSummary({ freq: 'monthly', interval: 1, weekdays: [] })).toBe('每月')
  })

  it('比较规则时忽略星期的顺序', () => {
    expect(
      repeatEquals(
        { freq: 'weekly', interval: 1, weekdays: [4, 1] },
        { freq: 'weekly', interval: 1, weekdays: [1, 4] },
      ),
    ).toBe(true)
    expect(repeatEquals(null, { freq: 'daily', interval: 1, weekdays: [] })).toBe(false)
  })
})
