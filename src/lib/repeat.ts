import { addDays, addMonths, startOfWeek } from 'date-fns'
import type { RepeatFreq, RepeatRule } from '../types'
import { WEEKDAYS } from './constants'
import { addDaysISO, fromISODate, toISODate } from './dates'

export const REPEAT_FREQ_LABEL: Record<RepeatFreq, string> = {
  daily: '每天',
  weekly: '每周',
  monthly: '每月',
}

export const REPEAT_FREQ_UNIT: Record<RepeatFreq, string> = {
  daily: '天',
  weekly: '周',
  monthly: '个月',
}

/** 1=周一 … 7=周日 */
export function weekdayOf(iso: string): number {
  const day = fromISODate(iso).getDay()
  return day === 0 ? 7 : day
}

export function weekdayLabel(day: number): string {
  return `周${WEEKDAYS[((day - 1) % 7 + 7) % 7]}`
}

export function clampInterval(value: number, freq: RepeatFreq): number {
  const max = freq === 'daily' ? 365 : freq === 'weekly' ? 52 : 24
  if (!Number.isFinite(value)) return 1
  return Math.min(max, Math.max(1, Math.round(value)))
}

/** 给 UI 用的一句话描述，例如「每周一」「每 2 周 · 周一、周四」。 */
export function repeatSummary(rule: RepeatRule | null): string {
  if (!rule) return '不重复'
  const interval = clampInterval(rule.interval, rule.freq)
  const base =
    interval === 1
      ? REPEAT_FREQ_LABEL[rule.freq]
      : `每 ${interval} ${REPEAT_FREQ_UNIT[rule.freq]}`

  if (rule.freq !== 'weekly') return base

  const days = normalizeWeekdays(rule.weekdays)
  if (days.length === 0) return base
  if (interval === 1 && days.length === 1) return `${base}${WEEKDAYS[days[0] - 1]}`
  return `${base} · ${days.map(weekdayLabel).join('、')}`
}

export function normalizeWeekdays(days: number[]): number[] {
  return [...new Set(days.filter((day) => day >= 1 && day <= 7))].sort((a, b) => a - b)
}

/** 以 anchor（YYYY-MM-DD）所在星期为默认值创建规则。 */
export function makeRepeatRule(freq: RepeatFreq, anchorISO: string, interval = 1): RepeatRule {
  return {
    freq,
    interval: clampInterval(interval, freq),
    weekdays: freq === 'weekly' ? [weekdayOf(anchorISO)] : [],
  }
}

/** 下一次的日期，不做「跳过已逾期」处理。 */
export function nextRepeatDate(rule: RepeatRule, baseISO: string): string {
  const interval = clampInterval(rule.interval, rule.freq)

  if (rule.freq === 'daily') return addDaysISO(baseISO, interval)
  if (rule.freq === 'monthly') return toISODate(addMonths(fromISODate(baseISO), interval))

  const weekdays = normalizeWeekdays(rule.weekdays)
  const days = weekdays.length > 0 ? weekdays : [weekdayOf(baseISO)]
  const base = fromISODate(baseISO)
  const weekStart = startOfWeek(base, { weekStartsOn: 1 })

  // 找到下一个满足「星期几 + 间隔周数」的日期；最多看 interval + 1 周
  const limit = 7 * interval + 7
  for (let offset = 1; offset <= limit; offset += 1) {
    const candidate = addDays(weekStart, offset)
    if (candidate.getTime() <= base.getTime()) continue
    const weekIndex = Math.floor(offset / 7)
    if (weekIndex % interval !== 0) continue
    const iso = toISODate(candidate)
    if (days.includes(weekdayOf(iso))) return iso
  }

  // 理论上不会到这里；兜底为一天后，避免死循环
  return addDaysISO(baseISO, 1)
}

/**
 * 完成一次后应该排到哪一天。
 * 如果原截止日期已经过去，会连续前进到「今天之后」的第一天，
 * 这样补做一次旧任务时不会马上又得到一个逾期任务。
 */
export function nextOccurrenceAfter(
  rule: RepeatRule,
  baseISO: string,
  todayISOValue: string,
): string {
  let next = nextRepeatDate(rule, baseISO)
  let guard = 0
  while (next <= todayISOValue && guard < 500) {
    const after = nextRepeatDate(rule, next)
    if (after <= next) break
    next = after
    guard += 1
  }
  return next
}

export function repeatEquals(a: RepeatRule | null, b: RepeatRule | null): boolean {
  if (!a || !b) return a === b
  return (
    a.freq === b.freq &&
    clampInterval(a.interval, a.freq) === clampInterval(b.interval, b.freq) &&
    JSON.stringify(normalizeWeekdays(a.weekdays)) === JSON.stringify(normalizeWeekdays(b.weekdays))
  )
}
