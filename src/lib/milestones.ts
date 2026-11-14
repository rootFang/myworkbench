import type { Milestone } from '../types'
import { diffDays, fromISODate, toISODate, todayISO } from './dates'

export type MilestoneTone = 'done' | 'late' | 'soon' | 'doing' | 'idle'

export interface MilestoneStatus {
  tone: MilestoneTone
  /** 展示用的短标签，如「已延期 2 天」「还剩 3 天」 */
  label: string
  /** 已延期天数；只有 late 有意义 */
  daysLate: number
  /** 距离计划完成日还有几天；只有 soon 有意义 */
  daysLeft: number
  /** 完成时间是否晚于计划日 */
  lateCompleted: boolean
}

/** 节点状态全部由「进度 + 计划完成日」推导，不单独存。 */
export function milestoneStatus(m: Milestone, today = todayISO()): MilestoneStatus {
  const doneAt = m.completedAt ? toISODate(new Date(m.completedAt)) : m.progress >= 100 ? today : null
  if (doneAt) {
    const lateDays = Math.max(0, diffDays(doneAt, m.dueDate))
    return {
      tone: 'done',
      label: lateDays > 0 ? `逾期 ${lateDays} 天完成` : '已完成',
      daysLate: lateDays,
      daysLeft: 0,
      lateCompleted: lateDays > 0,
    }
  }

  const delta = diffDays(m.dueDate, today) // 正数 = 还没到期
  if (delta < 0) {
    return {
      tone: 'late',
      label: `已延期 ${-delta} 天`,
      daysLate: -delta,
      daysLeft: 0,
      lateCompleted: false,
    }
  }
  if (delta <= 7) {
    return {
      tone: 'soon',
      label: delta === 0 ? '今天到期' : `还剩 ${delta} 天`,
      daysLate: 0,
      daysLeft: delta,
      lateCompleted: false,
    }
  }
  if (m.progress <= 0) {
    return { tone: 'idle', label: '未开始', daysLate: 0, daysLeft: delta, lateCompleted: false }
  }
  return { tone: 'doing', label: '进行中', daysLate: 0, daysLeft: delta, lateCompleted: false }
}

export function sortMilestones(list: Milestone[]): Milestone[] {
  return [...list].sort((a, b) => {
    if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1
    return a.order - b.order
  })
}

export function projectMilestones(ws: { milestones: Milestone[] }, projectId: string): Milestone[] {
  return sortMilestones(ws.milestones.filter((m) => m.projectId === projectId))
}

export interface MilestoneSummary {
  total: number
  done: number
  late: number
  soon: number
  /** 未完成节点的平均进度；没有未完成节点时为 0 */
  avgProgress: number
}

export function milestoneSummary(list: Milestone[], today = todayISO()): MilestoneSummary {
  let done = 0
  let late = 0
  let soon = 0
  let progressSum = 0
  let active = 0
  for (const m of list) {
    const status = milestoneStatus(m, today)
    if (status.tone === 'done') done += 1
    else {
      progressSum += Math.max(0, Math.min(100, m.progress))
      active += 1
      if (status.tone === 'late') late += 1
      if (status.tone === 'soon') soon += 1
    }
  }
  return {
    total: list.length,
    done,
    late,
    soon,
    avgProgress: active ? Math.round(progressSum / active) : 0,
  }
}

/** 节点在某个日期（含）之前的进度：取当天及之前最后一次更新。 */
export function progressAsOf(m: Milestone, dateISO: string): number {
  let progress = 0
  let latest = ''
  for (const update of m.updates) {
    const day = toISODate(new Date(update.at))
    if (day > dateISO) continue
    if (!latest || update.at >= latest) {
      latest = update.at
      progress = update.progress
    }
  }
  return progress
}

export function completedAsOf(m: Milestone, dateISO: string): boolean {
  if (!m.completedAt) return false
  return toISODate(new Date(m.completedAt)) <= dateISO
}

/** 节点在指定日期的状态，用于周报回看历史周。 */
export function milestoneStatusAt(m: Milestone, dateISO: string): MilestoneStatus {
  const completed = completedAsOf(m, dateISO)
  const progress = completed ? 100 : progressAsOf(m, dateISO)
  const completionUpdate = [...m.updates]
    .reverse()
    .find((update) => update.progress >= 100 && toISODate(new Date(update.at)) <= dateISO)
  const completedAt = completed
    ? m.completedAt
    : progress >= 100
      ? (completionUpdate?.at ?? null)
      : null
  return milestoneStatus({ ...m, progress, completedAt }, dateISO)
}

/** 周报里展示的一行节点进展。 */
export interface MilestoneWeekRow {
  milestone: Milestone
  /** 截至参考日的进度 */
  progress: number
  /** 本周内进度变化 */
  delta: number
  status: MilestoneStatus
  /** 本周最近一条进展内容 */
  weekContent: string
  /** 本周是否有进度更新 */
  updated: boolean
  /** 是否本周完成 */
  doneThisWeek: boolean
}

export function createdDay(m: Milestone): string {
  return toISODate(new Date(m.createdAt))
}

export function updateDay(at: string): string {
  return toISODate(new Date(at))
}

/** 给 UI 用的「本周」判断，避免组件里重复处理时区。 */
export function isWithin(dateISO: string, start: string, end: string): boolean {
  return dateISO >= start && dateISO <= end
}

export function milestoneDueLabel(dueDate: string): string {
  return `${fromISODate(dueDate).getMonth() + 1}/${fromISODate(dueDate).getDate()}`
}
