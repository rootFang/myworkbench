import type { Priority, SmartView, ViewMode } from '../types'

export const PRIORITY_LABEL: Record<Priority, string> = {
  0: '无',
  1: '低',
  2: '中',
  3: '高',
}

export const PRIORITY_COLOR: Record<Priority, string> = {
  0: 'transparent',
  1: '#6B8AFD',
  2: '#E8A33D',
  3: '#E5484D',
}

export const SMART_LABEL: Record<SmartView, string> = {
  inbox: '收件箱',
  today: '今天',
  upcoming: '最近 7 天',
  done: '已完成',
  archived: '已归档',
}

export const SMART_ICON: Record<SmartView, string> = {
  inbox: '📥',
  today: '📅',
  upcoming: '🗓️',
  done: '✅',
  archived: '📦',
}

export const VIEW_LABEL: Record<ViewMode, string> = {
  overview: '概览',
  board: '看板',
  list: '列表',
  calendar: '日历',
  milestones: '节点',
  issues: '问题',
}

export const PROJECT_COLORS = [
  '#4C6FFF',
  '#8B5CF6',
  '#10B981',
  '#E8A33D',
  '#E5484D',
  '#0EA5E9',
  '#EC4899',
  '#64748B',
]

export const TAG_COLORS = [
  '#8B5CF6',
  '#0EA5E9',
  '#10B981',
  '#E8A33D',
  '#EC4899',
  '#64748B',
  '#E5484D',
  '#14B8A6',
]

export const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']

/** 新建任务默认截止时间：下班前 */
export const DEFAULT_DUE_TIME = '17:30'
