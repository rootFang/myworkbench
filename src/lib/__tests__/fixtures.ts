import type { Workspace } from '../../types'
import { addDaysISO, todayISO } from '../dates'
import { emptyTimesheet } from '../worktime'

/** 固定夹具：3 列、6 条任务，覆盖收件箱/今天/逾期/将来/已完成。 */
export function makeWorkspace(): Workspace {
  const now = '2026-11-01T00:00:00.000Z'
  const projectId = 'p1'
  const today = todayISO()

  const columns = [
    { id: 'c1', projectId, name: '待办', order: 1024, isDone: false, role: 'todo' as const },
    { id: 'c2', projectId, name: '进行中', order: 2048, isDone: false, role: 'doing' as const },
    { id: 'c3', projectId, name: '已完成', order: 3072, isDone: true, role: 'done' as const },
  ]

  const base = {
    projectId,
    notes: '',
    outcome: '',
    tagIds: [] as string[],
    startDate: null as string | null,
    startTime: null as string | null,
    startedAt: null as string | null,
    dueDate: null as string | null,
    dueTime: null as string | null,
    createdAt: now,
    updatedAt: now,
    completedAt: null as string | null,
    archivedAt: null as string | null,
    repeat: null as Workspace['tasks'][number]['repeat'],
    seriesId: null as string | null,
  }

  const tasks = [
    { ...base, id: 't1', columnId: 'c1', title: '收件箱任务', order: 1024, priority: 0 as const },
    {
      ...base,
      id: 't2',
      columnId: 'c1',
      title: '今天到期',
      order: 2048,
      priority: 1 as const,
      dueDate: today,
    },
    {
      ...base,
      id: 't3',
      columnId: 'c1',
      title: '昨天逾期',
      order: 3072,
      priority: 3 as const,
      dueDate: addDaysISO(today, -1),
    },
    {
      ...base,
      id: 't4',
      columnId: 'c2',
      title: '三天后',
      order: 1024,
      priority: 2 as const,
      dueDate: addDaysISO(today, 3),
    },
    {
      ...base,
      id: 't5',
      columnId: 'c2',
      title: '十天后',
      order: 2048,
      priority: 0 as const,
      dueDate: addDaysISO(today, 10),
    },
    {
      ...base,
      id: 't6',
      columnId: 'c3',
      title: '已完成',
      order: 1024,
      priority: 1 as const,
      dueDate: addDaysISO(today, 1),
      completedAt: now,
    },
  ]

  return {
    version: 3,
    projects: [{ id: projectId, name: '测试项目', color: '#4C6FFF', order: 1024, view: 'board' }],
    columns,
    tasks,
    tags: [],
    milestones: [],
    issues: [],
    settings: {
      theme: 'system',
      lastProjectId: projectId,
      lastSmartView: null,
      sidebarCollapsed: false,
      exportDir: null,
    },
    timesheet: emptyTimesheet(),
  }
}
