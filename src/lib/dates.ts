import { addDays, differenceInCalendarDays, format } from 'date-fns'

/** 本地日期字符串 YYYY-MM-DD，避免 toISOString 的时区偏移。 */
export function toISODate(d: Date): string {
  return format(d, 'yyyy-MM-dd')
}

export function todayISO(): string {
  return toISODate(new Date())
}

export function fromISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, (m ?? 1) - 1, d ?? 1)
}

export function addDaysISO(iso: string, days: number): string {
  return toISODate(addDays(fromISODate(iso), days))
}

export function diffDays(a: string, b: string): number {
  return differenceInCalendarDays(fromISODate(a), fromISODate(b))
}

export type DueTone = 'overdue' | 'today' | 'soon' | 'normal'

export interface DueInfo {
  text: string
  tone: DueTone
}

export interface DueFields {
  dueDate: string | null
  dueTime: string | null
  completedAt: string | null
}

/** 该时间点是否已经过去；time 为空时，当天结束前都算未过期。 */
export function isPastDateTime(dateISO: string, time: string | null, now: Date = new Date()): boolean {
  const nowDate = toISODate(now)
  if (dateISO < nowDate) return true
  if (dateISO > nowDate) return false
  if (!time) return false

  const [hour, minute] = time.split(':').map(Number)
  const due = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour ?? 0, minute ?? 0)
  return due.getTime() < now.getTime()
}

export function isOverdue(task: DueFields): boolean {
  if (!task.dueDate || task.completedAt) return false
  return isPastDateTime(task.dueDate, task.dueTime)
}

export function dueInfo(task: DueFields): DueInfo | null {
  const { dueDate, dueTime, completedAt } = task
  if (!dueDate) return null

  const date = fromISODate(dueDate)
  const suffix = dueTime ? ` ${dueTime}` : ''

  if (completedAt) return { text: format(date, 'M月d日') + suffix, tone: 'normal' }

  const delta = diffDays(dueDate, todayISO())
  if (delta < 0) {
    return { text: delta === -1 ? `昨天${suffix}` : `逾期 ${-delta} 天`, tone: 'overdue' }
  }
  if (delta === 0) {
    return {
      text: `今天${suffix}`,
      tone: isPastDateTime(dueDate, dueTime) ? 'overdue' : 'today',
    }
  }
  if (delta === 1) return { text: `明天${suffix}`, tone: 'soon' }
  return { text: format(date, 'M月d日') + suffix, tone: 'normal' }
}

/** 完整日期时间，用于悬停提示。 */
export function formatDueFull(task: DueFields): string {
  if (!task.dueDate) return ''
  return task.dueTime ? `${task.dueDate} ${task.dueTime}` : task.dueDate
}

/** 月视图的 42 个日期格子，周一开头。 */
export function monthGrid(year: number, month: number): Date[] {
  const first = new Date(year, month, 1)
  const weekday = (first.getDay() + 6) % 7 // 周一 = 0
  const start = addDays(first, -weekday)
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}

export function formatMonthTitle(d: Date): string {
  return format(d, 'yyyy年M月')
}

export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

/** 下周一（若今天是周一，则取 7 天后）。 */
export function nextMondayISO(): string {
  const today = new Date()
  const weekday = (today.getDay() + 6) % 7
  const delta = weekday === 0 ? 7 : 7 - weekday
  return toISODate(addDays(today, delta))
}
