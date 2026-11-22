import { format } from 'date-fns'
import type { Task } from '../types'
import { DEFAULT_DUE_TIME } from './constants'
import { addDaysISO, toISODate, todayISO } from './dates'

/** 日历日视图只展示工作时段。 */
export const WORKDAY_START = '08:00'
export const WORKDAY_END = '18:00'
export const WORKDAY_START_MINUTES = 8 * 60
export const WORKDAY_END_MINUTES = 18 * 60

const MINUTE = 60_000

export interface StartDefault {
  date: string
  time: string
}

/**
 * 新建任务的默认开始时间：截止日当天 09:00；
 * 如果这个时间已经过去，就取当前时刻，保证新任务不会一创建就显示为「未开始」。
 */
export function defaultStart(dueDate: string, now = new Date()): StartDefault {
  const today = toISODate(now)
  const base = !dueDate || dueDate < today ? today : dueDate
  const [year, month, day] = base.split('-').map(Number)
  const nine = new Date(year, (month ?? 1) - 1, day ?? 1, 9, 0, 0, 0)
  if (nine.getTime() > now.getTime()) return { date: base, time: '09:00' }
  return { date: today, time: format(now, 'HH:mm') }
}

/** 新建任务的默认截止时间：今天 17:30；已经过了就顺延到明天。 */
export function defaultDue(now = new Date()): StartDefault {
  const today = toISODate(now)
  const [hour, minute] = DEFAULT_DUE_TIME.split(':').map(Number)
  const deadline = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute)
  if (now.getTime() > deadline.getTime()) {
    return { date: addDaysISO(today, 1), time: DEFAULT_DUE_TIME }
  }
  return { date: today, time: DEFAULT_DUE_TIME }
}

/** 新建任务的默认开始时间：当前日期和当前时刻。 */
export function startNow(now = new Date()): StartDefault {
  return { date: toISODate(now), time: format(now, 'HH:mm') }
}

/** 截止日期时间是否早于开始日期时间；缺少任一端时不做限制。 */
export function isDueBeforeStart(
  startDate: string | null,
  startTime: string | null,
  dueDate: string | null,
  dueTime: string | null,
): boolean {
  if (!startDate || !startTime || !dueDate || !dueTime) return false
  return at(dueDate, dueTime).getTime() < at(startDate, startTime).getTime()
}

function at(dateISO: string, time: string): Date {
  const [year, month, day] = dateISO.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  return new Date(year, (month ?? 1) - 1, day ?? 1, hour ?? 0, minute ?? 0, 0, 0)
}

function startOf(task: Task): Date | null {
  if (task.startDate) return at(task.startDate, task.startTime ?? '00:00')
  // 旧任务没有开始时间，按截止时刻前半小时展示一个短块
  if (task.dueDate) return at(task.dueDate, task.dueTime ?? '09:00')
  return null
}

function endOf(task: Task, start: Date | null): Date | null {
  if (task.startDate) {
    if (!task.dueDate) return new Date(start!.getTime() + 60 * MINUTE)
    const end = at(task.dueDate, task.dueTime ?? WORKDAY_END)
    // 同一天但截止时间早于开始时间，按跨到第二天处理
    if (end.getTime() <= start!.getTime()) return new Date(end.getTime() + 24 * 60 * MINUTE)
    return end
  }
  if (task.dueDate) {
    const due = at(task.dueDate, task.dueTime ?? '09:00')
    return new Date(due.getTime() + 30 * MINUTE)
  }
  return null
}

export interface TaskTimeRange {
  start: Date
  end: Date
  crossDay: boolean
}

/** 任务的完整起止区间；旧任务按截止时间折算一个短块。 */
export function taskTimeRange(task: Task): TaskTimeRange | null {
  const start = startOf(task)
  if (!start) return null
  const end = endOf(task, start)
  if (!end) return null
  return {
    start,
    end,
    crossDay: toISODate(start) !== toISODate(end),
  }
}

export interface DayBlock {
  task: Task
  /** 距 08:00 的分钟数，已裁剪到工作时段 */
  startMin: number
  endMin: number
  startsBefore: boolean
  endsAfter: boolean
  crossDay: boolean
  column: number
  columns: number
  startLabel: string
  endLabel: string
}

/**
 * 把任务切成某一天 08:00–18:00 内的块。
 * 跨天任务在中间的每一天都会占满 08:00–18:00，不显示夜间时段。
 */
export function buildDayBlocks(tasks: Task[], dateISO: string): DayBlock[] {
  const dayStart = at(dateISO, WORKDAY_START).getTime()
  const dayEnd = at(dateISO, WORKDAY_END).getTime()
  const blocks: DayBlock[] = []

  for (const task of tasks) {
    const range = taskTimeRange(task)
    if (!range) continue
    const from = Math.max(range.start.getTime(), dayStart)
    const to = Math.min(range.end.getTime(), dayEnd)
    if (to <= from) continue
    blocks.push({
      task,
      startMin: (from - dayStart) / MINUTE,
      endMin: (to - dayStart) / MINUTE,
      startsBefore: range.start.getTime() < dayStart,
      endsAfter: range.end.getTime() > dayEnd,
      crossDay: range.crossDay,
      column: 0,
      columns: 1,
      startLabel: range.start.getTime() < dayStart ? WORKDAY_START : format(range.start, 'HH:mm'),
      endLabel: range.end.getTime() > dayEnd ? WORKDAY_END : format(range.end, 'HH:mm'),
    })
  }

  blocks.sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin)
  const columnEnds: number[] = []
  for (const block of blocks) {
    let column = columnEnds.findIndex((end) => end <= block.startMin)
    if (column < 0) {
      column = columnEnds.length
      columnEnds.push(block.endMin)
    } else {
      columnEnds[column] = block.endMin
    }
    block.column = column
  }
  const columns = Math.max(1, columnEnds.length)
  for (const block of blocks) block.columns = columns
  return blocks
}

/** 卡片/列表上的简短开始时间。 */
export function startText(task: Task, today = todayISO()): string {
  if (!task.startDate) return ''
  const time = task.startTime ? ` ${task.startTime}` : ''
  if (task.startDate === today) return `开始${time}`
  return `开始 ${task.startDate.slice(5).replace('-', '/')}${time}`
}

export function formatStartFull(task: Task): string {
  if (!task.startDate) return ''
  return task.startTime ? `${task.startDate} ${task.startTime}` : task.startDate
}

export type CalendarMarker = 'start' | 'end' | null

export interface CalendarPlacement {
  date: string
  marker: CalendarMarker
}

/**
 * 月历里一条任务要出现在哪些格子：
 * 周期任务落在开始日和截止日（不带开始/结束标签）；
 * 不重复任务跨多天时分别落到开始日和结束日，并带开始/结束标记；同一天只出现一次。
 */
export function calendarPlacements(task: Task): CalendarPlacement[] {
  if (!task.startDate && !task.dueDate) return []
  // 周期任务从开始日铺到截止日：开始日和截止日各显示一次，但不带开始/结束标签；
  // 中间漏掉的周期日由 projectedOccurrences 以虚线预告补齐。
  if (task.repeat) {
    const dates = new Set<string>()
    if (task.startDate) dates.add(task.startDate)
    if (task.dueDate) dates.add(task.dueDate)
    return [...dates].sort().map((date) => ({ date, marker: null }))
  }
  if (!task.startDate) return [{ date: task.dueDate as string, marker: null }]
  if (!task.dueDate) return [{ date: task.startDate, marker: 'start' }]
  if (task.startDate === task.dueDate) return [{ date: task.startDate, marker: null }]
  return [
    { date: task.startDate, marker: 'start' },
    { date: task.dueDate, marker: 'end' },
  ]
}

/** 某一天格子里这条任务用来排序的时间。 */
export function calendarSortTime(task: Task, marker: CalendarMarker): string {
  if (marker === 'start') return task.startTime ?? '99:99'
  // 非跨天任务和周期任务都显示截止时间，排序也用截止时间
  return task.dueTime ?? '99:99'
}

/** 某一天格子里显示的时间标签。 */
export function calendarTimeLabel(task: Task, marker: CalendarMarker): string | null {
  if (marker === 'start') return task.startTime
  return task.dueTime
}

/** 今天/某天是否会进行这个任务：已开始且未结束的任务会在每一天出现。 */
export function isTaskActiveOn(task: Task, dateISO: string): boolean {
  if (task.completedAt) return false
  // 已到期/逾期的任务始终出现在当天清单里
  if (task.dueDate && task.dueDate <= dateISO) return true
  if (task.startDate) return task.startDate <= dateISO
  return false
}
