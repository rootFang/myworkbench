import { describe, expect, it } from 'vitest'
import type { Milestone, Workspace } from '../../types'
import { makeWorkspace } from './fixtures'
import { weekRange } from '../report'
import { buildWeeklyWorkbook } from '../weeklyXlsx'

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
      { id: 'u1', at: localISO(2026, 11, 13), progress: 60, content: '审批回调联调通过' },
    ],
  }
  ws.milestones = [milestone]
  ws.issues = []
  return ws
}

const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes)

describe('周报单 Sheet Excel', () => {
  it('生成只有一个工作表的 xlsx，带合并单元格和章节', () => {
    const bytes = buildWeeklyWorkbook(
      workspace(),
      weekRange(0, new Date(2026, 10, 11, 12)),
      '2026-11-14',
    )
    expect(bytes[0]).toBe(0x50)
    expect(bytes[1]).toBe(0x4b)
    const text = decode(bytes)
    expect(text).toContain('周报')
    expect(text).toContain('一、本周完成工作')
    expect(text).toContain('二、关键进展')
    expect(text).toContain('三、遗留问题')
    expect(text).toContain('四、下一步计划')
    expect(text).toContain('<mergeCells')
    expect(text).toContain('接口联调完成')
    expect(text).toContain('🔴 已延期 2 天')
    expect((text.match(/<sheet /g) ?? []).length).toBe(1)
  })
})
