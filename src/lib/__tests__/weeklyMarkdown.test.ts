import { describe, expect, it } from 'vitest'
import type { Issue, Milestone, Workspace } from '../../types'
import { makeWorkspace } from './fixtures'
import { weekRange } from '../report'
import { weeklyReportMarkdown } from '../weeklyMarkdown'

const localISO = (year: number, month: number, day: number, hour = 10): string =>
  new Date(year, month - 1, day, hour).toISOString()

function workspace(): Workspace {
  const ws = makeWorkspace()
  ws.tasks[0] = {
    ...ws.tasks[0],
    title: '权限接口联调',
    outcome: '3 个角色的权限校验全部通过',
    completedAt: localISO(2026, 11, 12),
  }
  const milestone: Milestone = {
    id: 'm1',
    projectId: 'p1',
    title: '接口联调完成',
    deliverable: '登录 / 权限 / 审批回调 3 个接口联调通过',
    dueDate: '2026-11-12',
    progress: 60,
    order: 1024,
    completedAt: null,
    createdAt: localISO(2026, 10, 20),
    updatedAt: localISO(2026, 11, 13),
    updates: [
      { id: 'u0', at: localISO(2026, 11, 8), progress: 45, content: '接口定义评审' },
      { id: 'u1', at: localISO(2026, 11, 11), progress: 45, content: '登录、权限接口联调通过' },
      { id: 'u2', at: localISO(2026, 11, 13), progress: 60, content: '审批回调联调通过|待支付回调' },
    ],
  }
  ws.milestones = [milestone]
  const issue = (patch: Partial<Issue>): Issue => ({
    id: 'i1',
    projectId: 'p1',
    description: '问题',
    module: '',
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
  })
  ws.issues = [
    issue({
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

describe('周报 Markdown', () => {
  const range = weekRange(0, new Date(2026, 10, 11, 12))
  const text = weeklyReportMarkdown(workspace(), range, '2026-11-14')

  it('四章都用标题和表格', () => {
    expect(text.startsWith('# 2026年11月9日 – 11月15日 周报')).toBe(true)
    expect(text).toContain('## 一、本周完成工作')
    expect(text).toContain('| 项目 | 完成时间 | 任务 | 成果 |')
    expect(text).toContain('## 二、关键进展')
    expect(text).toContain('| 项目 | 节点 | 交付物 | 当前进度 | 本周变化 | 计划完成 | 状态 |')
    expect(text).toContain('## 三、遗留问题')
    expect(text).toContain('| 问题总数 | 已闭环 | 未闭环 | 逾期未闭环 | 闭环率 | 平均闭环 |')
    expect(text).toContain('## 四、下一步计划')
    expect(text).not.toContain(':---:')
  })

  it('内容带成果、进度变化和状态', () => {
    expect(text).toContain('3 个角色的权限校验全部通过')
    expect(text).toContain('45% → 60%')
    expect(text).toContain('🔴 已延期 2 天')
    expect(text).toContain('🔵 处理中')
    expect(text).toContain('🔴 逾期')
  })

  it('表格单元格里的竖线被转义，换行变 br', () => {
    expect(text).toContain('审批回调联调通过\\|待支付回调')
    expect(text).not.toContain('审批回调联调通过|待支付回调')
  })

  it('下一步只列拖期或下周到期的节点', () => {
    expect(text).toContain('| 测试项目 | 接口联调完成 |')
    expect(text).toContain('| 40% |')
  })
})
