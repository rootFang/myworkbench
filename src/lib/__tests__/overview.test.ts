import { describe, expect, it } from 'vitest'
import type { Issue, Milestone, Task } from '../../types'
import { buildProjectOverview, currentWeekRange } from '../overview'
import { makeWorkspace } from './fixtures'

const base = makeWorkspace()
const baseTask = base.tasks[0]

function task(patch: Partial<Task> & { id: string }): Task {
  return { ...baseTask, ...patch }
}

function milestone(patch: Partial<Milestone> & { id: string }): Milestone {
  const { id, ...rest } = patch
  return {
    id,
    projectId: 'p1',
    title: '节点',
    deliverable: '',
    dueDate: '2026-12-10',
    progress: 0,
    order: 1024,
    completedAt: null,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    updates: [],
    ...rest,
  }
}

function issue(patch: Partial<Issue> & { id: string }): Issue {
  const { id, ...rest } = patch
  return {
    id,
    projectId: 'p1',
    description: '问题',
    module: '',
    reporter: '提出人',
    owner: '责任人',
    priority: 'mid',
    status: 'open',
    dueDate: '2026-12-10',
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    closedAt: null,
    resolution: '',
    updates: [],
    ...rest,
  }
}

describe('项目概览', () => {
  it('按周一到周日计算本周范围', () => {
    expect(currentWeekRange('2026-12-06')).toEqual({ start: '2026-11-30', end: '2026-12-06' })
  })

  it('汇总 KPI、重点任务、风险和动态', () => {
    const ws = {
      ...base,
      tasks: [
        task({ id: 't-late', title: '逾期任务', dueDate: '2026-11-30', priority: 3 }),
        task({ id: 't-today', title: '今天任务', dueDate: '2026-12-06', priority: 2 }),
        task({ id: 't-next', title: '下周任务', dueDate: '2026-12-08', priority: 1 }),
        task({ id: 't-undated', title: '未排期任务', dueDate: null, priority: 3 }),
        task({
          id: 't-done',
          title: '本周完成',
          dueDate: '2026-12-05',
          completedAt: '2026-12-05T10:00:00.000Z',
        }),
        task({
          id: 't-old',
          title: '上周完成',
          dueDate: '2026-11-20',
          completedAt: '2026-11-20T10:00:00.000Z',
        }),
      ],
      milestones: [
        milestone({
          id: 'm-late',
          title: '延期节点',
          dueDate: '2026-12-01',
          progress: 20,
          updates: [
            { id: 'mu1', at: '2026-12-02T09:00:00.000Z', progress: 20, content: '联调中' },
          ],
        }),
        milestone({ id: 'm-done', title: '完成节点', progress: 100, completedAt: '2026-12-02T00:00:00.000Z' }),
      ],
      issues: [
        issue({
          id: 'i-late',
          description: '逾期问题',
          dueDate: '2026-12-01',
          status: 'doing',
          updates: [{ id: 'iu1', at: '2026-12-03T09:00:00.000Z', note: '排查中', status: 'doing' }],
        }),
        issue({ id: 'i-closed', description: '已闭环', dueDate: '2026-12-01', status: 'closed', closedAt: '2026-12-02T00:00:00.000Z' }),
      ],
    }

    const data = buildProjectOverview(ws, 'p1', '2026-12-06')
    expect(data.kpi.open).toBe(4)
    expect(data.kpi.total).toBe(6)
    expect(data.kpi.completedThisWeek).toBe(1)
    expect(data.kpi.dueThisWeek).toBe(2)
    expect(data.kpi.dueToday).toBe(1)
    expect(data.kpi.overdue).toBe(1)
    expect(data.kpi.unscheduled).toBe(1)
    expect(data.kpi.completionRate).toBe(33)
    expect(data.focusTasks.map((item) => item.task.id)).toEqual([
      't-late',
      't-today',
      't-next',
      't-undated',
    ])
    expect(data.risks.map((risk) => risk.key)).toEqual([
      'overdueTasks',
      'lateMilestones',
      'overdueIssues',
      'unscheduled',
    ])
    expect(data.milestones.map((item) => item.milestone.id)).toEqual(['m-late'])
    expect(data.activities.length).toBeGreaterThan(0)
    expect(data.activities[0].at >= data.activities[1].at).toBe(true)
    expect(data.workload.reduce((sum, row) => sum + row.count, 0)).toBe(6)
  })

  it('没有任务时返回空状态而不是除零', () => {
    const ws = { ...base, tasks: [], milestones: [], issues: [] }
    const data = buildProjectOverview(ws, 'p1', '2026-12-06')
    expect(data.kpi.completionRate).toBe(0)
    expect(data.focusTasks).toEqual([])
    expect(data.workload).toHaveLength(3)
    expect(data.workload.every((row) => row.count === 0)).toBe(true)
  })
})
