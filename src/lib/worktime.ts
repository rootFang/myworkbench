import type { DayKind, Timesheet, WorkEntry, WorkRules } from '../types'
import { fromISODate } from './dates'

/** 默认规则：8:00 起算，午休 12:30–14:00，晚饭 17:30–18:00（周五至周日不扣）。 */
export const DEFAULT_RULES: WorkRules = {
  startFrom: '08:00',
  lunch: { from: '12:30', to: '14:00' },
  dinner: { from: '17:30', to: '18:00' },
  dinnerExemptWeekdays: [5, 6, 7],
  dailyHours: 8,
}

export function emptyTimesheet(): Timesheet {
  return { entries: [], overrides: {}, rules: { ...DEFAULT_RULES } }
}

export function parseClock(value: string): number {
  const [hour, minute] = value.split(':').map(Number)
  return (hour ?? 0) * 60 + (minute ?? 0)
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

export function formatClock(minutes: number): string {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
}

/** 480 → "8h"；470 → "7h50m"；0 → "—"。 */
export function formatDuration(minutes: number): string {
  if (minutes <= 0) return '—'
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest}m`
  return rest === 0 ? `${hours}h` : `${hours}h${pad(rest)}m`
}

/** 1=周一 … 7=周日 */
export function weekdayOf(dateISO: string): number {
  return ((fromISODate(dateISO).getDay() + 6) % 7) + 1
}

export function entryFor(timesheet: Timesheet, dateISO: string): WorkEntry | undefined {
  return timesheet.entries.find((entry) => entry.date === dateISO)
}

/** 某天算工作日还是休息日：手动覆盖优先，否则周一到周五为工作日。 */
export function dayKind(timesheet: Timesheet, dateISO: string): DayKind {
  const override = timesheet.overrides[dateISO]
  if (override) return override
  return weekdayOf(dateISO) >= 6 ? 'rest' : 'workday'
}

/** 从一个区间里挖掉一段（可能部分重叠或完全不重叠）。 */
function subtract(
  segments: Array<[number, number]>,
  cutStart: number,
  cutEnd: number,
): Array<[number, number]> {
  const result: Array<[number, number]> = []
  for (const [start, end] of segments) {
    if (cutEnd <= start || cutStart >= end) {
      result.push([start, end])
      continue
    }
    if (cutStart > start) result.push([start, Math.min(cutStart, end)])
    if (cutEnd < end) result.push([Math.max(cutEnd, start), end])
  }
  return result
}

/**
 * 计算一条打卡记录的分钟数。
 * 规则：8:00 之前不计；扣午休；非豁免日再扣晚饭。
 */
export function entryMinutes(
  entry: Pick<WorkEntry, 'start' | 'end'>,
  rules: WorkRules,
  weekday: number,
): number {
  if (!entry.start || !entry.end) return 0

  const rawStart = parseClock(entry.start)
  const end = parseClock(entry.end)
  if (end <= rawStart) return 0

  const begin = Math.max(rawStart, parseClock(rules.startFrom))
  if (end <= begin) return 0

  let segments: Array<[number, number]> = [[begin, end]]
  segments = subtract(segments, parseClock(rules.lunch.from), parseClock(rules.lunch.to))
  if (!rules.dinnerExemptWeekdays.includes(weekday)) {
    segments = subtract(segments, parseClock(rules.dinner.from), parseClock(rules.dinner.to))
  }

  return segments.reduce((total, [start, stop]) => total + Math.max(0, stop - start), 0)
}

export interface DayResult {
  kind: DayKind
  minutes: number
}

export function dayResult(timesheet: Timesheet, dateISO: string): DayResult {
  const entry = entryFor(timesheet, dateISO)
  const kind = dayKind(timesheet, dateISO)
  const minutes = entry ? entryMinutes(entry, timesheet.rules, weekdayOf(dateISO)) : 0
  return { kind, minutes }
}

export interface MonthStats {
  workMinutes: number
  overtimeMinutes: number
  workDays: number
  overtimeDays: number
  /** 截至今天应出勤的工作日数 */
  elapsedWorkdays: number
  /** 当月工作日总数 */
  monthWorkdays: number
  /** 截至今天的达标分钟数 */
  targetMinutes: number
  /** 达标线 - 实际工时，正数为缺口，负数为超出 */
  gapMinutes: number
}

export function monthStats(
  timesheet: Timesheet,
  year: number,
  month: number,
  todayISO: string,
): MonthStats {
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  let workMinutes = 0
  let overtimeMinutes = 0
  let workDays = 0
  let overtimeDays = 0
  let elapsedWorkdays = 0
  let monthWorkdays = 0
  let targetMinutes = 0

  for (let day = 1; day <= daysInMonth; day += 1) {
    const iso = `${year}-${pad(month + 1)}-${pad(day)}`
    const kind = dayKind(timesheet, iso)
    const entry = entryFor(timesheet, iso)
    const minutes = entry ? entryMinutes(entry, timesheet.rules, weekdayOf(iso)) : 0

    if (kind === 'rest') {
      if (minutes > 0) {
        overtimeMinutes += minutes
        overtimeDays += 1
      }
      continue
    }

    monthWorkdays += 1
    if (minutes > 0) {
      workMinutes += minutes
      workDays += 1
    }
    if (iso <= todayISO) {
      elapsedWorkdays += 1
      targetMinutes += timesheet.rules.dailyHours * 60
    }
  }

  return {
    workMinutes,
    overtimeMinutes,
    workDays,
    overtimeDays,
    elapsedWorkdays,
    monthWorkdays,
    targetMinutes,
    gapMinutes: targetMinutes - workMinutes,
  }
}
