import { describe, expect, it } from 'vitest'
import type { Issue, Milestone, Workspace } from '../../types'
import { makeWorkspace } from './fixtures'
import { weekRange } from '../report'
import { weeklyReportText } from '../weeklyText'

const localISO = (year: number, month: number, day: number, hour = 10): string =>
  new Date(year, month - 1, day, hour).toISOString()

function milestone(patch: Partial<Milestone>): Milestone {
  return {
    id: 'm1',
    projectId: 'p1',
    title: '接口联调',
    deliverable: '登录 / 权限 / 审批回调联调通过',
    dueDate: '2026-11-12',
    progress: 60,
    order: 1024,
    completedAt: null,
    createdAt: localISO(2026, 10, 20),
    updatedAt: localISO(2026, 11, 13),
    updates: [],
    ...patch,
  }
}

function issue(patch: Partial<Issue>): Issue {
  return {
    id: 'i1',
    projectId: 'p1',
    description: '导出 CSV 乱码',
    reporter: '张敏',
    owner: '刘庆国',
    priority: 'high',
    status: 'open',
    dueDate: '2026-11-12',
    createdAt: localISO(2026, 11, 10),
    updatedAt: localISO(2026, 11, 13),
    closedAt: null,
    resolution: '',
    updates: [],
    ...patch,
  }
}

function workspace(): Workspace {
  const ws = makeWorkspace()
  ws.tasks[0] = {
    ...ws.tasks[0],
    title: '权限接口联调',
    outcome: '3 个角色的权限校验全部通过',
    completedAt: localISO(2026, 11, 12),
  }
  ws.milestones = [
    milestone({
      updates: [
        { id: 'u0', at: localISO(2026, 11, 8), progress: 45, content: '接口定义评审' },
        { id: 'u1', at: localISO(2026, 11, 11), progress: 45, content: '登录、权限接口联调通过' },
        { id: 'u2', at: localISO(2026, 11, 13), progress: 60, content: '审批回调联调通过' },
      ],
    }),
    milestone({
      id: 'm2',
      title: '上线验收',
      deliverable: '验收环境就绪',
      dueDate: '2026-11-18',
      progress: 90,
      updates: [{ id: 'u3', at: localISO(2026, 11, 14), progress: 90, content: '业务方开始走查' }],
    }),
    milestone({
      id: 'm3',
      title: '数据迁移',
      dueDate: '2026-12-05',
      progress: 0,
      updates: [],
    }),
  ]
  ws.issues = [
    issue({
      id: 'i1',
      updates: [{ id: 'iu1', at: localISO(2026, 11, 13), note: '等对方排期', status: 'doing' }],
    }),
    issue({
      id: 'i2',
      description: '登录白屏',
      status: 'closed',
      dueDate: '2026-11-20',
      createdAt: localISO(2026, 11, 1),
      closedAt: localISO(2026, 11, 13),
      resolution: '已修复',
      updates: [{ id: 'iu2', at: localISO(2026, 11, 13), note: '已修复', status: 'closed' }],
    }),
  ]
  return ws
}

describe('周报文本', () => {
  const range = weekRange(0, new Date(2026, 10, 11, 12))
  const text = weeklyReportText(workspace(), range, '2026-11-14')

  it('按四章排版', () => {
    const indexes = ['一、本周完成工作', '二、关键进展', '三、遗留问题', '四、下一步计划'].map(
      (title) => text.indexOf(title),
    )
    expect(indexes.every((index) => index >= 0)).toBe(true)
    expect([...indexes].sort((a, b) => a - b)).toEqual(indexes)
    expect(text.startsWith('2026年11月9日 – 11月15日 周报')).toBe(true)
  })

  it('本周完成工作包含任务和成果', () => {
    expect(text).toContain('· 权限接口联调')
    expect(text).toContain('成果：3 个角色的权限校验全部通过')
  })

  it('关键进展包含进度变化和逐条进展', () => {
    expect(text).toContain('进度：45% → 60%（本周 +15%）')
    expect(text).toContain('11/11 45% 登录、权限接口联调通过')
    expect(text).toContain('11/13 60% 审批回调联调通过')
  })

  it('遗留问题先总结再列未闭环', () => {
    expect(text).toContain('进展总结：共 2 个，已闭环 1 个（50%）')
    expect(text).toContain('本周闭环：')
    expect(text).toContain('登录白屏（11/13）')
    expect(text).toContain('未闭环问题：')
    expect(text).toContain('责任人：刘庆国 · 优先级：高 · 处理中 · 计划 11/12（已逾期 2 天）')
    expect(text).toContain('最新进展：等对方排期')
  })

  it('下一步只列下周到期和已拖期的节点', () => {
    expect(text).toContain('接口联调')
    expect(text).toContain('计划 11/12（已延期 2 天），当前 60%，还差 40%')
    expect(text).toContain('上线验收')
    expect(text).toContain('计划 11/18（还剩 4 天），当前 90%，还差 10%')
    expect(text).not.toContain('数据迁移')
  })

  it('没有内容时也有可读的占位', () => {
    const empty = makeWorkspace()
    const out = weeklyReportText(empty, range, '2026-11-14')
    expect(out).toContain('本周没有已完成的任务。')
    expect(out).toContain('本周没有关键节点进展。')
    expect(out).toContain('本周没有遗留问题记录。')
    expect(out).toContain('下周没有计划到期的未完成节点。')
  })
})
