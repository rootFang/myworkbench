import { describe, expect, it } from 'vitest'
import type { Workspace } from '../../types'
import { makeWorkspace } from './fixtures'
import { tasksCompletedInRange, weekRange, weeklyReport, weeklyReportCSV } from '../report'

const localISO = (year: number, month: number, day: number, hour = 10): string =>
  new Date(year, month - 1, day, hour, 0, 0).toISOString()

function patchTask(ws: Workspace, id: string, patch: Partial<Workspace['tasks'][number]>): void {
  const index = ws.tasks.findIndex((task) => task.id === id)
  ws.tasks[index] = { ...ws.tasks[index], ...patch }
}

function completedWorkspace(): Workspace {
  const ws = makeWorkspace()
  ws.projects.push({ id: 'p2', name: '项目二', color: '#10B981', order: 2048, view: 'board' })
  ws.columns.push(
    { id: 'c4', projectId: 'p2', name: '待办', order: 1024, isDone: false },
    { id: 'c5', projectId: 'p2', name: '进行中', order: 2048, isDone: false },
    { id: 'c6', projectId: 'p2', name: '已完成', order: 3072, isDone: true },
  )
  patchTask(ws, 't1', {
    title: '首页视觉稿',
    outcome: '交付 3 版方案，确定蓝色主视觉',
    completedAt: localISO(2026, 11, 10),
  })
  patchTask(ws, 't2', {
    title: '报告,含逗号',
    projectId: 'p2',
    columnId: 'c6',
    completedAt: localISO(2026, 11, 11),
  })
  patchTask(ws, 't3', {
    title: '临时帮忙',
    completedAt: localISO(2026, 11, 12),
  })
  patchTask(ws, 't4', {
    completedAt: localISO(2026, 10, 8),
  })
  patchTask(ws, 't5', {
    projectId: 'p2',
    columnId: 'c6',
    completedAt: localISO(2026, 11, 16),
  })
  return ws
}

describe('周报', () => {
  it('按周一到周日计算区间', () => {
    const range = weekRange(0, new Date(2026, 10, 11, 12))
    expect(range.start).toBe('2026-11-09')
    expect(range.end).toBe('2026-11-15')
    expect(range.label).toContain('2026年11月9日')

    const previous = weekRange(-1, new Date(2026, 10, 11, 12))
    expect(previous.start).toBe('2026-11-02')
    expect(previous.end).toBe('2026-11-08')
  })

  it('只统计本周完成的任务', () => {
    const ws = completedWorkspace()
    const tasks = tasksCompletedInRange(ws, '2026-11-09', '2026-11-15')
    expect(tasks.map((task) => task.id).sort()).toEqual(['t1', 't2', 't3'])
  })

  it('按项目分组', () => {
    const ws = completedWorkspace()
    const report = weeklyReport(ws, weekRange(0, new Date(2026, 10, 11, 12)))
    expect(report.total).toBe(3)
    expect(report.projectCount).toBe(2)
    expect(report.groups.map((group) => group.project.name)).toEqual(['测试项目', '项目二'])
    expect(report.groups[0].tasks.map((task) => task.title)).toEqual(['首页视觉稿', '临时帮忙'])
  })

  it('导出 CSV 带 BOM、转义逗号并附项目汇总', () => {
    const ws = completedWorkspace()
    const csv = weeklyReportCSV(ws, weekRange(0, new Date(2026, 10, 11, 12)))
    expect(csv.startsWith('\ufeff')).toBe(true)
    expect(csv).toContain('"报告,含逗号"')
    expect(csv).toContain('交付 3 版方案，确定蓝色主视觉')
    expect(csv).toContain('周报,2026-11-09 至 2026-11-15')
    expect(csv).toContain('测试项目,2')
    expect(csv).toContain('项目二,1')
    expect(csv).toContain('合计,3')
  })
})
