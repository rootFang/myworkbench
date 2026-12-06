import { beforeEach, describe, expect, it, vi } from 'vitest'
import { makeWorkspace } from '../../lib/__tests__/fixtures'
import { todayISO, toISODate } from '../../lib/dates'
import { materializeRecurring, projectedOccurrences } from '../../lib/recurrence'
import { smartCount, smartTasks } from '../../lib/selectors'
import { useStore } from '../workspace'

vi.mock('../../lib/persistence', () => ({
  scheduleSave: vi.fn(),
  loadFromDisk: vi.fn(async () => ({ ws: null, note: null })),
  setSaveErrorHandler: vi.fn(),
  isTauri: false,
}))

const state = () => useStore.getState()
const task = (id: string) => state().ws.tasks.find((t) => t.id === id)
const columnTasks = (columnId: string) =>
  state()
    .ws.tasks.filter((t) => t.columnId === columnId)
    .sort((a, b) => a.order - b.order)
    .map((t) => t.id)

describe('workspace store', () => {
  beforeEach(() => {
    useStore.setState({ ws: makeWorkspace(), drawerTaskId: null, activeProjectId: 'p1' })
  })

  it('同列拖动按落点重排并重编号', () => {
    state().moveTask('t1', 'c1', 2)
    expect(columnTasks('c1')).toEqual(['t2', 't3', 't1'])
    expect(columnTasks('c1').map((id) => task(id)?.order)).toEqual([1024, 2048, 3072])
  })

  it('跨列拖动同步列 ID，拖入完成列即视为完成', () => {
    state().moveTask('t1', 'c3', 0)
    expect(task('t1')?.columnId).toBe('c3')
    expect(task('t1')?.completedAt).not.toBeNull()
    expect(columnTasks('c3')[0]).toBe('t1')
  })

  it('归档已完成任务后从完成列表隐藏，可恢复', () => {
    expect(smartTasks(state().ws, 'done').map((t) => t.id)).toContain('t6')
    expect(state().archiveTask('t6')).toBe(true)
    expect(task('t6')?.archivedAt).not.toBeNull()
    expect(smartTasks(state().ws, 'done').some((t) => t.id === 't6')).toBe(false)
    expect(smartTasks(state().ws, 'archived').map((t) => t.id)).toContain('t6')
    expect(smartCount(state().ws, 'archived')).toBe(1)
    expect(state().archiveTask('t1')).toBe(false)

    expect(state().unarchiveTask('t6')).toBe(true)
    expect(task('t6')?.archivedAt).toBeNull()
    expect(smartTasks(state().ws, 'done').map((t) => t.id)).toContain('t6')
  })

  it('取消完成会同时清除归档状态', () => {
    expect(state().archiveTask('t6')).toBe(true)
    state().toggleComplete('t6')
    expect(task('t6')?.completedAt).toBeNull()
    expect(task('t6')?.archivedAt).toBeNull()
    expect(task('t6')?.columnId).toBe('c1')
  })

  it('从完成列拖出会清除完成状态', () => {
    state().moveTask('t6', 'c1', 0)
    expect(task('t6')?.columnId).toBe('c1')
    expect(task('t6')?.completedAt).toBeNull()
    expect(columnTasks('c1')[0]).toBe('t6')
  })

  it('勾选完成移入完成列末尾', () => {
    state().toggleComplete('t1')
    expect(task('t1')?.columnId).toBe('c3')
    expect(task('t1')?.completedAt).not.toBeNull()
    expect(columnTasks('c3')).toEqual(['t6', 't1'])
  })

  it('取消完成回到第一列顶部', () => {
    state().toggleComplete('t1')
    state().toggleComplete('t1')
    expect(task('t1')?.columnId).toBe('c1')
    expect(task('t1')?.completedAt).toBeNull()
    expect(columnTasks('c1')[0]).toBe('t1')
  })

  it('删除列时任务移动到第一列末尾，不丢任务', () => {
    state().deleteColumn('c2')
    expect(state().ws.columns.some((c) => c.id === 'c2')).toBe(false)
    expect(columnTasks('c1')).toEqual(['t1', 't2', 't3', 't4', 't5'])
    expect(task('t4')?.columnId).toBe('c1')
  })

  it('设为完成列会补齐完成时间并取消旧完成列', () => {
    state().setDoneColumn('c2')
    expect(state().ws.columns.find((c) => c.id === 'c2')?.isDone).toBe(true)
    expect(state().ws.columns.find((c) => c.id === 'c3')?.isDone).toBe(false)
    expect(task('t4')?.completedAt).not.toBeNull()
    expect(task('t5')?.completedAt).not.toBeNull()
  })

  it('新增任务追加到列末尾', () => {
    const id = state().addTask('c1', '  新任务  ')
    expect(id).not.toBeNull()
    expect(task(id as string)?.title).toBe('新任务')
    expect(columnTasks('c1').at(-1)).toBe(id)
  })

  it('设置时间不会影响日期', () => {
    state().updateTask('t2', { dueTime: '09:30' })
    expect(task('t2')?.dueTime).toBe('09:30')
    expect(task('t2')?.dueDate).toBeTruthy()
  })

  it('清空日期时一并清空时间', () => {
    state().updateTask('t2', { dueTime: '09:30' })
    state().updateTask('t2', { dueDate: null })
    expect(task('t2')?.dueDate).toBeNull()
    expect(task('t2')?.dueTime).toBeNull()
  })

  it('新增任务可带日期与时间', () => {
    const id = state().addTask('c1', '定时任务', '2026-11-09', '14:00')
    expect(task(id as string)?.dueDate).toBe('2026-11-09')
    expect(task(id as string)?.dueTime).toBe('14:00')
  })

  it('新增任务可带优先级和备注', () => {
    const id = state().addTask('c1', '带备注任务', null, null, {
      priority: 3,
      notes: '  先确认统计口径  ',
    }) as string
    expect(task(id)?.priority).toBe(3)
    expect(task(id)?.notes).toBe('先确认统计口径')
  })

  it('新增任务会保存开始时间，到点后立即进入进行中', () => {
    const id = state().addTask('c1', '立刻开始', todayISO(), '23:00', {
      startDate: todayISO(),
      startTime: '00:01',
    }) as string
    const created = task(id)
    expect(created?.startDate).toBe(todayISO())
    expect(created?.startTime).toBe('00:01')
    expect(created?.columnId).toBe('c2')
    expect(created?.startedAt).not.toBeNull()
  })

  it('开始时间没到时仍留在待办', () => {
    const id = state().addTask('c1', '晚点开始', '2099-01-05', '23:00', {
      startDate: '2099-01-05',
      startTime: '09:00',
    }) as string
    expect(task(id)?.columnId).toBe('c1')
    expect(task(id)?.startedAt).toBeNull()
  })

  it('新建任务抽屉先建草稿，保存后才写入看板', () => {
    const before = state().ws.tasks.length
    state().openComposer('c1', '2099-01-05')
    const draft = state().newTaskDraft
    expect(draft).not.toBeNull()
    expect(draft?.startDate).toBe(todayISO())
    expect(draft?.startTime).toMatch(/^\d{2}:\d{2}$/)
    expect(state().drawerTaskId).toBe(draft?.id)
    expect(state().ws.tasks).toHaveLength(before)

    const ok = state().createTaskFromDraft({
      ...(draft as NonNullable<typeof draft>),
      title: '抽屉任务',
      notes: '备注',
    })
    expect(ok).toBe(true)
    expect(state().ws.tasks).toHaveLength(before + 1)
    const created = state().ws.tasks.at(-1)
    expect(created?.title).toBe('抽屉任务')
    expect(created?.notes).toBe('备注')
    expect(created?.columnId).toBe('c2')
    expect(created?.startedAt).not.toBeNull()
    expect(state().drawerTaskId).toBeNull()
    expect(state().newTaskDraft).toBeNull()
  })

  it('截止时间早于开始时间时拒绝创建', () => {
    const before = state().ws.tasks.length
    state().openComposer('c1', '2099-01-05')
    const draft = state().newTaskDraft!
    const ok = state().createTaskFromDraft({
      ...draft,
      title: '时间反了',
      startDate: '2099-01-05',
      startTime: '10:00',
      dueDate: '2099-01-05',
      dueTime: '09:00',
    })
    expect(ok).toBe(false)
    expect(state().ws.tasks).toHaveLength(before)
    state().closeDrawer()
  })

  it('关闭新建任务抽屉不会留下草稿', () => {
    const before = state().ws.tasks.length
    state().openComposer('c1')
    state().closeDrawer()
    expect(state().ws.tasks).toHaveLength(before)
    expect(state().newTaskDraft).toBeNull()
    expect(state().drawerTaskId).toBeNull()
  })

  it('空标题不创建任务', () => {
    expect(state().addTask('c1', '   ')).toBeNull()
  })

  it('新增任务可带周期，缺日期时以今天为锚点', () => {
    const id = state().addTask('c1', '周会', null, null, {
      repeat: { freq: 'weekly', interval: 1, weekdays: [] },
    })
    const created = task(id as string)
    expect(created?.dueDate).toBeTruthy()
    expect(created?.repeat?.freq).toBe('weekly')
    expect(created?.repeat?.weekdays).toHaveLength(1)
  })

  it('完成周期任务后保留规则，不会立刻复制下一条', () => {
    const id = state().addTask('c1', '每周同步', '2099-01-05', '10:00', {
      repeat: { freq: 'weekly', interval: 1, weekdays: [1] },
    }) as string

    state().toggleComplete(id)

    const done = task(id)
    expect(done?.completedAt).not.toBeNull()
    expect(done?.repeat?.freq).toBe('weekly')
    expect(done?.seriesId).toBe(id)
    expect(state().ws.tasks.filter((item) => item.seriesId === id)).toHaveLength(1)
  })

  it('到了下一周会补出当周任务，且不重复生成', () => {
    const id = state().addTask('c1', '周会', '2026-11-02', null, {
      repeat: { freq: 'weekly', interval: 1, weekdays: [1] },
    }) as string

    const ws = state().ws
    const synced = materializeRecurring(ws, '2026-11-09')
    const current = synced.tasks.find(
      (item) => item.seriesId === id && item.dueDate === '2026-11-09',
    )
    expect(current).toBeTruthy()
    expect(current?.id).not.toBe(id)

    const again = materializeRecurring(synced, '2026-11-09')
    expect(again).toBe(synced)
    expect(again.tasks.filter((item) => item.seriesId === id)).toHaveLength(2)
  })

  it('日历会展开未来每一次，已到期的不会再重复显示', () => {
    const id = state().addTask('c1', '每周例会', '2026-11-02', null, {
      repeat: { freq: 'weekly', interval: 1, weekdays: [1] },
    }) as string
    const synced = materializeRecurring(state().ws, '2026-11-09')
    const projected = projectedOccurrences(
      synced,
      'p1',
      '2026-11-09',
      '2026-12-07',
      '2026-11-09',
    )
    expect(projected.map((item) => item.date)).toEqual([
      '2026-11-16',
      '2026-11-23',
      '2026-11-30',
      '2026-12-07',
    ])
    expect(projected.every((item) => item.task.seriesId === id)).toBe(true)
  })

  it('拖进完成列只改完成状态，周期规则保留', () => {
    const id = state().addTask('c1', '双周会', '2099-01-05', null, {
      repeat: { freq: 'weekly', interval: 2, weekdays: [1] },
    }) as string

    state().moveTask(id, 'c3', 0)

    expect(task(id)?.completedAt).not.toBeNull()
    expect(task(id)?.repeat?.freq).toBe('weekly')
    expect(state().ws.tasks.filter((item) => item.seriesId === id)).toHaveLength(1)
  })

  it('直接添加到完成列的任务不会保留周期', () => {
    const id = state().addTask('c3', '已完成任务', '2099-01-05', null, {
      repeat: { freq: 'weekly', interval: 1, weekdays: [1] },
    }) as string
    expect(task(id)?.repeat).toBeNull()
  })

  it('当天到期的新任务自动进入进行中', () => {
    const id = state().addTask('c1', '今天要做', todayISO()) as string
    expect(task(id)?.columnId).toBe('c2')
  })

  it('设置默认导出位置', () => {
    state().setExportDir('D:\\Workbench\\导出')
    expect(state().ws.settings.exportDir).toBe('D:\\Workbench\\导出')
    state().setExportDir(null)
    expect(state().ws.settings.exportDir).toBeNull()
  })

  it('新增节点并记录进展，100% 自动完成，降进度可重新打开', () => {
    const id = state().addMilestone('p1', {
      title: '  接口联调 ',
      deliverable: '3 个接口',
      dueDate: '2026-11-20',
    }) as string
    const created = state().ws.milestones.find((m) => m.id === id)
    expect(created?.title).toBe('接口联调')
    expect(created?.progress).toBe(0)

    state().logMilestoneProgress(id, '开始联调', 40)
    expect(state().ws.milestones.find((m) => m.id === id)?.progress).toBe(40)

    state().logMilestoneProgress(id, '联调完成', 100)
    let milestone = state().ws.milestones.find((m) => m.id === id)
    expect(milestone?.completedAt).not.toBeNull()
    expect(milestone?.updates).toHaveLength(2)

    state().logMilestoneProgress(id, '发现遗留问题，重新打开', 50)
    milestone = state().ws.milestones.find((m) => m.id === id)
    expect(milestone?.completedAt).toBeNull()
    expect(milestone?.progress).toBe(50)
  })

  it('可以修改节点已有的进展记录，当前进度跟随最后一条', () => {
    const id = state().addMilestone('p1', {
      title: '节点',
      deliverable: '',
      dueDate: '2026-11-20',
    }) as string
    state().logMilestoneProgress(id, '初稿', 40)
    state().logMilestoneProgress(id, '联调', 60)
    const target = state()
      .ws.milestones.find((m) => m.id === id)
      ?.updates.find((update) => update.content === '初稿')
    expect(target).toBeTruthy()

    const ok = state().updateMilestoneUpdate(id, target!.id, {
      content: '  初稿完成  ',
      progress: 70,
      date: '2026-11-18',
    })
    expect(ok).toBe(true)
    const milestone = state().ws.milestones.find((m) => m.id === id)
    const edited = milestone?.updates.find((update) => update.id === target!.id)
    expect(edited?.content).toBe('初稿完成')
    expect(edited?.progress).toBe(70)
    expect(edited?.at.slice(0, 10)).toBe('2026-11-18')
    // 最后一条是 60%，改历史记录不会把当前进度改成 70%
    expect(milestone?.progress).toBe(60)
    expect(milestone?.updates).toHaveLength(2)
  })

  it('把最后一条节点进展改到 100% 会标记完成', () => {
    const id = state().addMilestone('p1', {
      title: '节点',
      deliverable: '',
      dueDate: '2026-11-20',
    }) as string
    state().logMilestoneProgress(id, '完成', 60)
    const updateId = state().ws.milestones.find((m) => m.id === id)!.updates[0].id
    state().updateMilestoneUpdate(id, updateId, { progress: 100 })
    const milestone = state().ws.milestones.find((m) => m.id === id)
    expect(milestone?.progress).toBe(100)
    expect(milestone?.completedAt).not.toBeNull()
    expect(toISODate(new Date(milestone!.completedAt!))).toBe(todayISO())
  })

  it('删除节点进展后按剩下的最后一条重算进度', () => {
    const id = state().addMilestone('p1', {
      title: '节点',
      deliverable: '',
      dueDate: '2026-11-20',
    }) as string
    state().logMilestoneProgress(id, '初稿', 40)
    state().logMilestoneProgress(id, '联调完成', 100)
    const updates = state().ws.milestones.find((m) => m.id === id)!.updates
    const lastId = updates.at(-1)!.id

    expect(state().deleteMilestoneUpdate(id, lastId)).toBe(true)
    let milestone = state().ws.milestones.find((m) => m.id === id)
    expect(milestone?.updates).toHaveLength(1)
    expect(milestone?.progress).toBe(40)
    expect(milestone?.completedAt).toBeNull()

    expect(state().deleteMilestoneUpdate(id, updates[0].id)).toBe(true)
    milestone = state().ws.milestones.find((m) => m.id === id)
    expect(milestone?.updates).toHaveLength(0)
    expect(milestone?.progress).toBe(0)
  })

  it('记录问题与闭环，闭环时写入处理结果和时间', () => {
    const id = state().addIssue('p1', {
      description: '导出乱码',
      module: '导出',
      reporter: '张敏',
      owner: '刘庆国',
      priority: 'high',
      dueDate: todayISO(),
      note: '已复现',
    }) as string
    let issue = state().ws.issues.find((item) => item.id === id)
    expect(issue?.status).toBe('open')
    expect(issue?.module).toBe('导出')
    expect(issue?.updates).toHaveLength(1)

    expect(state().logIssueProgress(id, { note: '已修复并验证', status: 'closed' })).toBe(true)
    issue = state().ws.issues.find((item) => item.id === id)
    expect(issue?.status).toBe('closed')
    expect(issue?.resolution).toBe('已修复并验证')
    expect(issue?.closedAt).not.toBeNull()
    expect(issue?.updates).toHaveLength(2)

    state().logIssueProgress(id, { note: '又出现问题，重新打开', status: 'doing' })
    issue = state().ws.issues.find((item) => item.id === id)
    expect(issue?.status).toBe('doing')
    expect(issue?.closedAt).toBeNull()
  })

  it('可以修改问题已有的进展记录，状态按最后一条刷新', () => {
    const id = state().addIssue('p1', {
      description: '登录白屏',
      module: '登录',
      reporter: '张敏',
      owner: '陈晨',
      priority: 'mid',
      dueDate: '2026-11-20',
      note: '已复现',
    }) as string
    const updateId = state().ws.issues.find((item) => item.id === id)!.updates[0].id

    expect(
      state().updateIssueUpdate(id, updateId, {
        note: '  已复现并定位到缓存  ',
        status: 'doing',
        date: '2026-11-18',
      }),
    ).toBe(true)
    let issue = state().ws.issues.find((item) => item.id === id)
    expect(issue?.updates[0].note).toBe('已复现并定位到缓存')
    expect(issue?.updates[0].status).toBe('doing')
    expect(issue?.updates[0].at.slice(0, 10)).toBe('2026-11-18')
    expect(issue?.status).toBe('doing')
    expect(issue?.closedAt).toBeNull()

    state().logIssueProgress(id, { note: '修复完成', status: 'closed' })
    issue = state().ws.issues.find((item) => item.id === id)
    const closedUpdate = issue!.updates.at(-1)!
    state().updateIssueUpdate(id, closedUpdate.id, {
      note: '缓存清理后恢复',
      status: 'closed',
      date: '2026-11-19',
    })
    issue = state().ws.issues.find((item) => item.id === id)
    expect(issue?.status).toBe('closed')
    expect(issue?.resolution).toBe('缓存清理后恢复')
    expect(issue?.closedAt?.slice(0, 10)).toBe('2026-11-19')
  })

  it('修改问题所属模块', () => {
    const id = state().addIssue('p1', {
      description: '问题',
      module: '登录',
      reporter: '张敏',
      owner: '刘庆国',
      priority: 'low',
      dueDate: '2026-11-20',
    }) as string
    state().updateIssue(id, { module: '  支付  ' })
    expect(state().ws.issues.find((item) => item.id === id)?.module).toBe('支付')
  })

  it('删除问题进展后按剩下的记录重算状态和闭环时间', () => {
    const id = state().addIssue('p1', {
      description: '登录白屏',
      module: '登录',
      reporter: '张敏',
      owner: '陈晨',
      priority: 'mid',
      dueDate: '2026-11-20',
      note: '已复现',
    }) as string
    state().logIssueProgress(id, { note: '修复完成', status: 'closed' })
    let issue = state().ws.issues.find((item) => item.id === id)!
    const closedUpdate = issue.updates.at(-1)!
    expect(issue.status).toBe('closed')

    expect(state().deleteIssueUpdate(id, closedUpdate.id)).toBe(true)
    issue = state().ws.issues.find((item) => item.id === id)!
    expect(issue.updates).toHaveLength(1)
    expect(issue.status).toBe('open')
    expect(issue.closedAt).toBeNull()
    expect(issue.resolution).toBe('')

    expect(state().deleteIssueUpdate(id, issue.updates[0].id)).toBe(true)
    issue = state().ws.issues.find((item) => item.id === id)!
    expect(issue.updates).toHaveLength(0)
    expect(issue.status).toBe('open')
    expect(issue.closedAt).toBeNull()
  })

  it('删除项目会级联删除节点和遗留问题', () => {
    state().addMilestone('p1', { title: '节点', deliverable: '', dueDate: '2026-11-20' })
    state().addIssue('p1', {
      description: '问题',
      reporter: '张敏',
      owner: '刘庆国',
      priority: 'mid',
      dueDate: '2026-11-20',
    })
    expect(state().ws.milestones).toHaveLength(1)
    expect(state().ws.issues).toHaveLength(1)
    state().deleteProject('p1')
    expect(state().ws.milestones).toHaveLength(0)
    expect(state().ws.issues).toHaveLength(0)
  })
})
