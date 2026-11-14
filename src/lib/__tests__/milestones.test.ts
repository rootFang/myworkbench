import { describe, expect, it } from 'vitest'
import type { Milestone, MilestoneUpdate } from '../../types'
import {
  milestoneStatus,
  milestoneStatusAt,
  milestoneSummary,
  progressAsOf,
} from '../milestones'

const localISO = (year: number, month: number, day: number, hour = 9): string =>
  new Date(year, month - 1, day, hour).toISOString()

function update(day: number, progress: number, content = ''): MilestoneUpdate {
  return {
    id: `u-${day}-${progress}`,
    at: localISO(2026, 11, day),
    progress,
    content,
  }
}

function milestone(patch: Partial<Milestone> = {}): Milestone {
  return {
    id: 'm1',
    projectId: 'p1',
    title: '节点',
    deliverable: '',
    dueDate: '2026-11-20',
    progress: 0,
    order: 1024,
    completedAt: null,
    createdAt: localISO(2026, 10, 1),
    updatedAt: localISO(2026, 10, 1),
    updates: [],
    ...patch,
  }
}

const TODAY = '2026-11-14'

describe('关键节点状态', () => {
  it('未完成且过了计划日就是延期', () => {
    const status = milestoneStatus(milestone({ dueDate: '2026-11-12', progress: 60 }), TODAY)
    expect(status.tone).toBe('late')
    expect(status.daysLate).toBe(2)
    expect(status.label).toBe('已延期 2 天')
  })

  it('7 天内到期算临期，当天到期也提示', () => {
    expect(milestoneStatus(milestone({ dueDate: '2026-11-20', progress: 40 }), TODAY).tone).toBe(
      'soon',
    )
    const today = milestoneStatus(milestone({ dueDate: '2026-11-14', progress: 40 }), TODAY)
    expect(today.tone).toBe('soon')
    expect(today.label).toBe('今天到期')
  })

  it('没进度且还早是未开始，有进度是进行中', () => {
    expect(milestoneStatus(milestone({ dueDate: '2026-12-05' }), TODAY).tone).toBe('idle')
    expect(milestoneStatus(milestone({ dueDate: '2026-12-05', progress: 30 }), TODAY).tone).toBe(
      'doing',
    )
  })

  it('完成后看闭环日判断是否逾期完成', () => {
    const late = milestoneStatus(
      milestone({
        dueDate: '2026-11-10',
        progress: 100,
        completedAt: localISO(2026, 11, 13),
      }),
      TODAY,
    )
    expect(late.tone).toBe('done')
    expect(late.lateCompleted).toBe(true)
    expect(late.daysLate).toBe(3)

    const normal = milestoneStatus(
      milestone({
        dueDate: '2026-11-20',
        progress: 100,
        completedAt: localISO(2026, 11, 13),
      }),
      TODAY,
    )
    expect(normal.tone).toBe('done')
    expect(normal.lateCompleted).toBe(false)
  })

  it('汇总只把未完成节点算进平均进度', () => {
    const list = [
      milestone({ id: 'a', progress: 100, completedAt: localISO(2026, 11, 1) }),
      milestone({ id: 'b', dueDate: '2026-11-12', progress: 50 }),
      milestone({ id: 'c', dueDate: '2026-11-16', progress: 30 }),
      milestone({ id: 'd', dueDate: '2026-12-05', progress: 0 }),
    ]
    const summary = milestoneSummary(list, TODAY)
    expect(summary.total).toBe(4)
    expect(summary.done).toBe(1)
    expect(summary.late).toBe(1)
    expect(summary.soon).toBe(1)
    expect(summary.avgProgress).toBe(27)
  })

  it('回看历史时按当天最后一条更新算进度和状态', () => {
    const m = milestone({
      dueDate: '2026-11-12',
      progress: 80,
      updates: [update(10, 30), update(13, 60), update(14, 80)],
    })
    expect(progressAsOf(m, '2026-11-11')).toBe(30)
    expect(progressAsOf(m, '2026-11-13')).toBe(60)
    const at12 = milestoneStatusAt(m, '2026-11-12')
    expect(at12.tone).toBe('soon')
    expect(at12.label).toBe('今天到期')
    expect(milestoneStatusAt(m, '2026-11-14').tone).toBe('late')
  })
})
