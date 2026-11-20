import { describe, expect, it } from 'vitest'
import type { Issue } from '../../types'
import {
  EMPTY_ISSUE_FILTERS,
  ISSUE_MODULE_NONE,
  ISSUE_MODULE_NONE_LABEL,
  distinctPeople,
  filterIssues,
  groupIssues,
  issueAchievement,
  issueStats,
  sortIssues,
} from '../issues'

const localISO = (year: number, month: number, day: number, hour = 9): string =>
  new Date(year, month - 1, day, hour).toISOString()

const TODAY = '2026-11-14'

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

describe('遗留问题', () => {
  it('达成状况：未闭环看今天，已闭环看闭环日', () => {
    expect(issueAchievement(issue({ dueDate: '2026-11-15' }), TODAY)).toBe('normal')
    expect(issueAchievement(issue({ dueDate: '2026-11-12' }), TODAY)).toBe('late')
    expect(
      issueAchievement(
        issue({
          status: 'closed',
          dueDate: '2026-11-12',
          closedAt: localISO(2026, 11, 10),
        }),
        TODAY,
      ),
    ).toBe('normal')
    expect(
      issueAchievement(
        issue({
          status: 'closed',
          dueDate: '2026-11-12',
          closedAt: localISO(2026, 11, 15),
        }),
        TODAY,
      ),
    ).toBe('late')
  })

  it('统计闭环率、逾期未闭环和平均闭环天数', () => {
    const list = [
      issue({
        id: 'a',
        status: 'closed',
        createdAt: localISO(2026, 10, 1),
        closedAt: localISO(2026, 10, 10),
      }),
      issue({
        id: 'b',
        status: 'closed',
        createdAt: localISO(2026, 10, 1),
        closedAt: localISO(2026, 10, 5),
      }),
      issue({ id: 'c', dueDate: '2026-11-12' }),
      issue({ id: 'd', dueDate: '2026-11-20' }),
    ]
    const stats = issueStats(list, TODAY)
    expect(stats.total).toBe(4)
    expect(stats.closed).toBe(2)
    expect(stats.open).toBe(2)
    expect(stats.overdueOpen).toBe(1)
    expect(stats.rate).toBe(0.5)
    expect(stats.avgDays).toBe(7)
  })

  it('筛选可以按责任人、达成状况和搜索组合', () => {
    const list = [
      issue({ id: 'a', owner: '刘庆国', dueDate: '2026-11-12', description: '导出乱码' }),
      issue({ id: 'b', owner: '陈晨', dueDate: '2026-11-20', description: '日历重复' }),
      issue({ id: 'c', owner: '刘庆国', dueDate: '2026-11-20', description: '设置文案' }),
    ]
    expect(
      filterIssues(list, { ...EMPTY_ISSUE_FILTERS, owner: '刘庆国' }, TODAY).map((i) => i.id),
    ).toEqual(['a', 'c'])
    expect(
      filterIssues(list, { ...EMPTY_ISSUE_FILTERS, achievement: 'late' }, TODAY).map((i) => i.id),
    ).toEqual(['a'])
    expect(
      filterIssues(list, { ...EMPTY_ISSUE_FILTERS, search: '日历' }, TODAY).map((i) => i.id),
    ).toEqual(['b'])
  })

  it('按优先级分组会列出全部三档，0 也保留', () => {
    const list = [
      issue({ id: 'a', priority: 'high' }),
      issue({ id: 'b', priority: 'mid' }),
      issue({ id: 'c', priority: 'mid', status: 'closed', closedAt: localISO(2026, 11, 1) }),
    ]
    const rows = groupIssues(list, 'priority', TODAY)
    expect(rows.map((row) => row.label)).toEqual(['高', '中', '低'])
    expect(rows.map((row) => row.total)).toEqual([1, 2, 0])
    expect(rows[1].closed).toBe(1)
  })

  it('模块可以筛选、分组和搜索，空模块归入未指定', () => {
    const list = [
      issue({ id: 'a', module: '登录', description: '验证码' }),
      issue({ id: 'b', module: '支付', description: '回调' }),
      issue({ id: 'c', module: '', description: '导出' }),
    ]
    expect(
      filterIssues(list, { ...EMPTY_ISSUE_FILTERS, module: '登录' }, TODAY).map((i) => i.id),
    ).toEqual(['a'])
    expect(
      filterIssues(list, { ...EMPTY_ISSUE_FILTERS, module: ISSUE_MODULE_NONE }, TODAY).map(
        (i) => i.id,
      ),
    ).toEqual(['c'])
    expect(
      filterIssues(list, { ...EMPTY_ISSUE_FILTERS, search: '支付' }, TODAY).map((i) => i.id),
    ).toEqual(['b'])
    const rows = groupIssues(list, 'module', TODAY)
    expect(rows.map((row) => row.label)).toEqual(
      expect.arrayContaining(['登录', '支付', ISSUE_MODULE_NONE_LABEL]),
    )
  })

  it('默认排序：逾期未闭环在前，已闭环在后', () => {
    const list = [
      issue({ id: 'done', status: 'closed', closedAt: localISO(2026, 11, 1), dueDate: '2026-11-01' }),
      issue({ id: 'normal', dueDate: '2026-11-20' }),
      issue({ id: 'late', dueDate: '2026-11-12' }),
    ]
    expect(sortIssues(list, TODAY).map((i) => i.id)).toEqual(['late', 'normal', 'done'])
  })

  it('责任人/提出人选项去重并排序', () => {
    const list = [
      issue({ id: 'a', owner: '刘庆国', reporter: '张敏' }),
      issue({ id: 'b', owner: '陈晨', reporter: '张敏' }),
      issue({ id: 'c', owner: '', reporter: '李强' }),
    ]
    expect(distinctPeople(list, 'owner')).toHaveLength(2)
    expect(distinctPeople(list, 'owner')).toEqual(expect.arrayContaining(['刘庆国', '陈晨']))
    expect(distinctPeople(list, 'reporter')).toHaveLength(2)
    expect(distinctPeople(list, 'reporter')).toEqual(expect.arrayContaining(['张敏', '李强']))
  })
})
