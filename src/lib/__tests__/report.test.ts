import { describe, expect, it } from 'vitest'
import type { Issue, Milestone, Workspace } from '../../types'
import { makeWorkspace } from './fixtures'
import { tasksCompletedInRange, weekRange, weeklyFileName, weeklyReport } from '../report'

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

  it('导出文件名使用该周最后一天', () => {
    const range = weekRange(0, new Date(2026, 10, 11, 12))
    expect(weeklyFileName(range, 'xlsx')).toBe('workbench-weekly-2026-11-15.xlsx')
    expect(weeklyFileName(range, 'md')).toBe('workbench-weekly-2026-11-15.md')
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
})

function milestone(patch: Partial<Milestone> = {}): Milestone {
  return {
    id: 'm1',
    projectId: 'p1',
    title: '节点',
    deliverable: '',
    dueDate: '2026-11-12',
    progress: 0,
    order: 1024,
    completedAt: null,
    createdAt: localISO(2026, 10, 1),
    updatedAt: localISO(2026, 10, 1),
    updates: [],
    ...patch,
  }
}

function issue(patch: Partial<Issue> = {}): Issue {
  return {
    id: 'i1',
    projectId: 'p1',
    description: '问题',
    module: '',
    reporter: '张敏',
    owner: '刘庆国',
    priority: 'mid',
    status: 'open',
    dueDate: '2026-11-20',
    createdAt: localISO(2026, 10, 1),
    updatedAt: localISO(2026, 10, 1),
    closedAt: null,
    resolution: '',
    updates: [],
    ...patch,
  }
}

describe('周报里的节点与问题', () => {
  const range = weekRange(0, new Date(2026, 10, 11, 12))
  const today = '2026-11-14'

  function workspaceWithExtras(): Workspace {
    const ws = completedWorkspace()
    ws.milestones = [
      milestone({
        id: 'm1',
        title: '接口联调',
        progress: 60,
        updates: [
          { id: 'u0', at: localISO(2026, 11, 8), progress: 45, content: '接口定义评审' },
          { id: 'u1', at: localISO(2026, 11, 11), progress: 45, content: '登录权限通了' },
          { id: 'u2', at: localISO(2026, 11, 13), progress: 60, content: '审批回调通了' },
        ],
      }),
      milestone({
        id: 'm2',
        title: '灰度方案',
        dueDate: '2026-11-09',
        progress: 100,
        completedAt: localISO(2026, 11, 10),
        updates: [{ id: 'u3', at: localISO(2026, 11, 10), progress: 100, content: '评审通过' }],
      }),
      milestone({
        id: 'm3',
        projectId: 'p2',
        title: '视觉定稿',
        dueDate: '2026-11-15',
      }),
      milestone({
        id: 'm4',
        projectId: 'p2',
        title: '旧节点',
        dueDate: '2026-09-30',
        progress: 100,
        completedAt: localISO(2026, 10, 1),
      }),
    ]
    ws.issues = [
      issue({
        id: 'i1',
        description: '导出乱码',
        createdAt: localISO(2026, 11, 10),
        dueDate: '2026-11-12',
      }),
      issue({
        id: 'i2',
        description: '登录白屏',
        status: 'closed',
        createdAt: localISO(2026, 11, 1),
        dueDate: '2026-11-20',
        closedAt: localISO(2026, 11, 8),
      }),
      issue({
        id: 'i3',
        projectId: 'p2',
        description: '未来问题',
        createdAt: localISO(2026, 11, 16),
        dueDate: '2026-11-30',
      }),
    ]
    return ws
  }

  it('节点带上本周进度变化，并按项目分组', () => {
    const report = weeklyReport(workspaceWithExtras(), range, today)
    const p1 = report.groups.find((group) => group.project.id === 'p1')
    const p2 = report.groups.find((group) => group.project.id === 'p2')
    expect(p1?.milestones.map((row) => row.milestone.id)).toEqual(['m2', 'm1'])
    expect(p2?.milestones.map((row) => row.milestone.id)).toEqual(['m3'])

    const m1 = p1?.milestones[1]
    expect(m1?.progress).toBe(60)
    expect(m1?.delta).toBe(15)
    expect(m1?.weekContent).toBe('审批回调通了')
    expect(m1?.status.tone).toBe('late')

    const m2 = p1?.milestones[0]
    expect(m2?.doneThisWeek).toBe(true)
    expect(m2?.progress).toBe(100)
    expect(m2?.status.lateCompleted).toBe(true)
  })

  it('延期节点汇总成风险，问题统计按周计算', () => {
    const report = weeklyReport(workspaceWithExtras(), range, today)
    expect(report.lateMilestones).toBe(1)
    expect(report.risks[0].row.milestone.id).toBe('m1')

    const p1 = report.groups.find((group) => group.project.id === 'p1')
    expect(p1?.issues?.total).toBe(2)
    expect(p1?.issues?.closed).toBe(1)
    expect(p1?.issues?.rate).toBe(0.5)
    expect(p1?.issues?.createdInWeek).toBe(1)
    expect(p1?.issues?.closedInWeek).toBe(0)
    expect(p1?.issues?.overdueOpen).toBe(1)
    expect(p1?.issues?.avgDays).toBe(7)

    // p2 的问题都还没创建，所以不显示问题区
    const p2 = report.groups.find((group) => group.project.id === 'p2')
    expect(p2?.issues).toBeNull()
  })
})
