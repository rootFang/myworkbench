import type { Column, Project, Tag, Task, Workspace } from '../types'
import { addDaysISO, todayISO } from './dates'
import { uid } from './id'
import { ORDER_STEP } from './order'
import { makeRepeatRule } from './repeat'
import { emptyTimesheet } from './worktime'

export function emptyWorkspace(): Workspace {
  return {
    version: 2,
    projects: [],
    columns: [],
    tasks: [],
    tags: [],
    settings: {
      theme: 'system',
      lastProjectId: null,
      lastSmartView: null,
      sidebarCollapsed: false,
    },
    timesheet: emptyTimesheet(),
  }
}

/** 首次启动的示例数据，帮助用户立刻看懂「项目 / 列 / 任务」的关系。 */
export function createSeedWorkspace(): Workspace {
  const now = new Date().toISOString()
  const projectId = uid('p')

  const columns: Column[] = ['待办', '进行中', '已完成'].map((name, index) => ({
    id: uid('c'),
    projectId,
    name,
    order: ORDER_STEP * (index + 1),
    isDone: index === 2,
  }))
  const [todoCol, doingCol, doneCol] = columns

  const project: Project = {
    id: projectId,
    name: '工作',
    color: '#4C6FFF',
    order: ORDER_STEP,
    view: 'board',
  }

  const meetingTag: Tag = { id: uid('tag'), name: '会议', color: '#8B5CF6' }
  const readingTag: Tag = { id: uid('tag'), name: '阅读', color: '#10B981' }

  const today = todayISO()
  const base = {
    projectId,
    notes: '',
    outcome: '',
    tagIds: [] as string[],
    dueDate: null as string | null,
    dueTime: null as string | null,
    createdAt: now,
    updatedAt: now,
    completedAt: null as string | null,
    repeat: null as Task['repeat'],
    seriesId: null as string | null,
  }

  const tasks: Task[] = [
    {
      ...base,
      id: uid('t'),
      columnId: todoCol.id,
      title: '整理本周周会纪要',
      order: ORDER_STEP,
      priority: 2,
      tagIds: [meetingTag.id],
      dueDate: today,
      dueTime: '10:00',
      repeat: makeRepeatRule('weekly', today),
    },
    {
      ...base,
      id: uid('t'),
      columnId: todoCol.id,
      title: '报销上月差旅',
      order: ORDER_STEP * 2,
      priority: 3,
      dueDate: addDaysISO(today, -2),
    },
    {
      ...base,
      id: uid('t'),
      columnId: todoCol.id,
      title: '读完《深度工作》第 3 章',
      order: ORDER_STEP * 3,
      priority: 0,
      tagIds: [readingTag.id],
      dueDate: null,
    },
    {
      ...base,
      id: uid('t'),
      columnId: doingCol.id,
      title: '给登录页补上空状态',
      order: ORDER_STEP,
      priority: 1,
      dueDate: addDaysISO(today, 1),
    },
    {
      ...base,
      id: uid('t'),
      columnId: doneCol.id,
      title: '确定本周迭代范围',
      order: ORDER_STEP,
      priority: 1,
      completedAt: now,
    },
  ]

  return {
    version: 2,
    projects: [project],
    columns,
    tasks,
    tags: [meetingTag, readingTag],
    settings: {
      theme: 'system',
      lastProjectId: projectId,
      lastSmartView: null,
      sidebarCollapsed: false,
    },
    timesheet: emptyTimesheet(),
  }
}
