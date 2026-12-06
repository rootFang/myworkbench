import { describe, expect, it } from 'vitest'
import type { Issue, Milestone } from '../../types'
import { searchWorkspace } from '../search'
import { makeWorkspace } from './fixtures'

const base = makeWorkspace()
const baseTask = base.tasks[0]

function workspace() {
  const milestone: Milestone = {
    id: 'm1',
    projectId: 'p1',
    title: '灰度发布',
    deliverable: 'ABCD 验收',
    dueDate: '2026-12-10',
    progress: 15,
    order: 1024,
    completedAt: null,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    updates: [],
  }
  const issue: Issue = {
    id: 'i1',
    projectId: 'p1',
    description: '电机坏了',
    module: '硬件',
    reporter: '小刘',
    owner: '小田',
    priority: 'high',
    status: 'doing',
    dueDate: '2026-12-08',
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    closedAt: null,
    resolution: '',
    updates: [],
  }
  return {
    ...base,
    tasks: [
      {
        ...baseTask,
        id: 't1',
        title: '整理周会纪要',
        notes: '包含报销材料',
        updatedAt: '2026-12-05T00:00:00.000Z',
      },
    ],
    milestones: [milestone],
    issues: [issue],
  }
}

describe('全局搜索', () => {
  it('按标题、备注、节点交付物、问题模块搜索', () => {
    const ws = workspace()
    expect(searchWorkspace(ws, '周会').tasks.map((hit) => hit.id)).toEqual(['t1'])
    expect(searchWorkspace(ws, '报销').tasks.map((hit) => hit.id)).toEqual(['t1'])
    expect(searchWorkspace(ws, '发布').milestones.map((hit) => hit.id)).toEqual(['m1'])
    expect(searchWorkspace(ws, '硬件').issues.map((hit) => hit.id)).toEqual(['i1'])
  })

  it('空关键词不返回结果，未知关键词返回空分组', () => {
    const ws = workspace()
    expect(searchWorkspace(ws, '  ').counts).toEqual({ task: 0, milestone: 0, issue: 0 })
    const none = searchWorkspace(ws, '不存在')
    expect(none.tasks).toEqual([])
    expect(none.milestones).toEqual([])
    expect(none.issues).toEqual([])
  })

  it('结果带项目、状态和上限', () => {
    const ws = workspace()
    const result = searchWorkspace(ws, '发布', 5)
    expect(result.milestones[0].meta).toContain('测试项目')
    expect(result.milestones[0].meta).toContain('15%')
    expect(result.milestones[0].detail).toContain('ABCD')
    expect(result.counts.milestone).toBe(1)
  })
})
