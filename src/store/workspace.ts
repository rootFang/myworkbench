import { create } from 'zustand'
import { PROJECT_COLORS, TAG_COLORS, DEFAULT_DUE_TIME } from '../lib/constants'
import { ensureColumns, syncDueColumns, syncStartedColumns } from '../lib/columns'
import { todayISO, toISODate } from '../lib/dates'
import { uid } from '../lib/id'
import { ORDER_STEP, nextOrder, sortByOrder, topOrder } from '../lib/order'
import { loadFromDisk, scheduleSave, setSaveErrorHandler } from '../lib/persistence'
import { completeTask, materializeRecurring } from '../lib/recurrence'
import {
  clampInterval,
  normalizeWeekdays,
  weekdayOf,
} from '../lib/repeat'
import { createSeedWorkspace, emptyWorkspace } from '../lib/seed'
import { defaultDue, isDueBeforeStart, startNow } from '../lib/schedule'
import type {
  DayKind,
  Issue,
  IssuePriority,
  IssueStatus,
  Milestone,
  Priority,
  Project,
  RepeatRule,
  SmartView,
  Task,
  Theme,
  ViewMode,
  WorkEntry,
  Workspace,
} from '../types'

export interface ToastAction {
  label: string
  onClick: () => void
}

export interface ToastState {
  id: number
  message: string
  tone: 'info' | 'success' | 'error'
  action?: ToastAction
}

export interface ConfirmState {
  title: string
  message: string
  confirmText?: string
  danger?: boolean
  /** 需要用户原样输入的确认词，用于「清空」这类高风险操作 */
  requireText?: string
  onConfirm: () => void
}

const nowISO = () => new Date().toISOString()
let hydrationPromise: Promise<void> | null = null

export interface MilestoneInput {
  title: string
  deliverable: string
  dueDate: string
  progress?: number
}

export interface IssueInput {
  description: string
  reporter: string
  owner: string
  priority: IssuePriority
  dueDate: string
  /** 所属模块，选填 */
  module?: string
  /** 初始进展，选填 */
  note?: string
  status?: IssueStatus
}

export interface IssueProgressInput {
  note: string
  status: IssueStatus
  dueDate?: string
  /** 闭环日期 YYYY-MM-DD；不传用今天 */
  closedDate?: string
}

/** 修改已有的节点进展记录。 */
export interface MilestoneUpdatePatch {
  content?: string
  progress?: number
  /** YYYY-MM-DD */
  date?: string
}

/** 修改已有的问题进展记录。 */
export interface IssueUpdatePatch {
  note?: string
  status?: IssueStatus
  /** YYYY-MM-DD */
  date?: string
}

const clampProgress = (value: number): number =>
  Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : 0)))

/** 把 YYYY-MM-DD 变成当天中午的 ISO，避免时区把日期推到前一天。 */
function localISOFromDate(dateISO: string): string {
  return new Date(`${dateISO}T12:00:00`).toISOString()
}

/** 补齐周期规则：无星期时沿用基准日期的星期，避免规则无法计算。 */
function normalizeRepeatRule(rule: RepeatRule, anchorISO: string): RepeatRule {
  const interval = clampInterval(rule.interval, rule.freq)
  const weekdays =
    rule.freq === 'weekly'
      ? normalizeWeekdays(rule.weekdays.length ? rule.weekdays : [weekdayOf(anchorISO)])
      : []
  return { freq: rule.freq, interval, weekdays }
}

interface WorkspaceStore {
  ws: Workspace
  hydrated: boolean
  activeProjectId: string | null
  activeSmart: SmartView | null
  activeModule: 'timesheet' | 'report' | null
  drawerTaskId: string | null
  /** 新建任务时，右侧任务抽屉里的临时草稿；保存后才写入 tasks */
  newTaskDraft: Task | null
  /** 新建任务抽屉的目标列 */
  composerColumnId: string | null
  /** 正在哪个项目里新建关键节点 */
  milestoneComposerProjectId: string | null
  /** 正在哪个项目里记录遗留问题 */
  issueComposerProjectId: string | null
  settingsOpen: boolean
  /** 全局搜索/命令面板 */
  searchOpen: boolean
  confirm: ConfirmState | null
  toast: ToastState | null
  folderView: { path: string; note?: string } | null

  hydrate: () => Promise<void>
  notify: (message: string, tone?: ToastState['tone'], action?: ToastAction) => void
  askConfirm: (state: ConfirmState) => void
  closeConfirm: () => void

  setActiveProject: (projectId: string) => void
  setSmartView: (view: SmartView) => void
  openTimesheet: () => void
  openReport: () => void
  syncRecurrence: () => void
  syncStartedTasks: (silent?: boolean) => void
  setProjectView: (projectId: string, view: ViewMode) => void

  upsertWorkEntry: (
    date: string,
    patch: Partial<Pick<WorkEntry, 'start' | 'end' | 'note'>>,
  ) => void
  deleteWorkEntry: (date: string) => void
  setDayOverride: (date: string, kind: DayKind | 'auto') => void

  addProject: () => void
  renameProject: (projectId: string, name: string) => void
  setProjectColor: (projectId: string, color: string) => void
  deleteProject: (projectId: string) => void

  addColumn: (projectId: string) => void
  renameColumn: (columnId: string, name: string) => void
  deleteColumn: (columnId: string) => void
  setDoneColumn: (columnId: string) => void
  moveColumn: (columnId: string, targetIndex: number) => void

  addMilestone: (projectId: string, input: MilestoneInput) => string | null
  updateMilestone: (
    milestoneId: string,
    patch: Partial<Pick<Milestone, 'title' | 'deliverable' | 'dueDate'>>,
  ) => void
  logMilestoneProgress: (milestoneId: string, content: string, progress: number) => void
  updateMilestoneUpdate: (
    milestoneId: string,
    updateId: string,
    patch: MilestoneUpdatePatch,
  ) => boolean
  deleteMilestoneUpdate: (milestoneId: string, updateId: string) => boolean
  deleteMilestone: (milestoneId: string) => void

  addIssue: (projectId: string, input: IssueInput) => string | null
  updateIssue: (
    issueId: string,
    patch: Partial<
      Pick<Issue, 'description' | 'module' | 'reporter' | 'owner' | 'priority' | 'dueDate'>
    >,
  ) => void
  logIssueProgress: (issueId: string, input: IssueProgressInput) => boolean
  updateIssueUpdate: (issueId: string, updateId: string, patch: IssueUpdatePatch) => boolean
  deleteIssueUpdate: (issueId: string, updateId: string) => boolean
  deleteIssue: (issueId: string) => void

  addTask: (
    columnId: string,
    title: string,
    dueDate?: string | null,
    dueTime?: string | null,
    extra?: {
      repeat?: RepeatRule | null
      priority?: Priority
      notes?: string
      startDate?: string | null
      startTime?: string | null
    },
  ) => string | null
  updateTask: (taskId: string, patch: Partial<Omit<Task, 'id' | 'createdAt'>>) => void
  deleteTask: (taskId: string) => void
  archiveTask: (taskId: string) => boolean
  unarchiveTask: (taskId: string) => boolean
  toggleComplete: (taskId: string) => void
  moveTask: (taskId: string, columnId: string, index: number) => void

  ensureTag: (name: string) => string | null
  deleteTag: (tagId: string) => void
  toggleTaskTag: (taskId: string, tagId: string) => void

  openDrawer: (taskId: string) => void
  closeDrawer: () => void
  openComposer: (columnId: string, dueDate?: string | null) => void
  closeComposer: () => void
  /** 把新建任务抽屉里的草稿正式写入看板 */
  createTaskFromDraft: (draft: Task) => boolean
  openMilestoneComposer: (projectId: string) => void
  closeMilestoneComposer: () => void
  openIssueComposer: (projectId: string) => void
  closeIssueComposer: () => void
  openSettings: () => void
  closeSettings: () => void
  openSearch: () => void
  closeSearch: () => void
  toggleSearch: () => void
  openFolderView: (path: string, note?: string) => void
  closeFolderView: () => void
  setTheme: (theme: Theme) => void
  setExportDir: (dir: string | null) => void
  toggleSidebar: () => void

  applyImport: (ws: Workspace) => void
  clearAll: () => void
}

export const useStore = create<WorkspaceStore>()((set, get) => {
  const commit = (next: Workspace) => {
    set({ ws: next })
    scheduleSave(next)
  }

  return {
    ws: emptyWorkspace(),
    hydrated: false,
    activeProjectId: null,
    activeSmart: null,
    activeModule: null,
    drawerTaskId: null,
    newTaskDraft: null,
    composerColumnId: null,
    milestoneComposerProjectId: null,
    issueComposerProjectId: null,
    settingsOpen: false,
    searchOpen: false,
    confirm: null,
    toast: null,
    folderView: null,

    notify: (message, tone = 'info', action) => {
      const id = Date.now() + Math.floor(Math.random() * 1000)
      set({ toast: { id, message, tone, action } })
      globalThis.setTimeout(() => {
        if (get().toast?.id === id) set({ toast: null })
      }, 3800)
    },

    askConfirm: (state) => set({ confirm: state }),
    closeConfirm: () => set({ confirm: null }),

    hydrate: () => {
      // StrictMode 在开发环境会重复调用 effect，这里保证只加载一次
      if (hydrationPromise) return hydrationPromise
      hydrationPromise = (async () => {
        setSaveErrorHandler((message) => get().notify(`保存失败：${message}`, 'error'))
        let ws: Workspace | null = null
        let note: string | null = null
        try {
          const result = await loadFromDisk()
          ws = result.ws
          note = result.note
        } catch (error) {
          note = `读取本地数据失败：${String(error)}`
        }

        const seeded = !ws
        if (!ws) ws = createSeedWorkspace()

        // 补齐系统列（待办/进行中/逾期任务/已完成），再补周期任务，最后按截止日期归位
        const beforeSync = ws
        ws = syncDueColumns(materializeRecurring(ensureColumns(ws)))
        const synced = ws !== beforeSync

        const settings = ws.settings
        const lastProject =
          ws.projects.find((p) => p.id === settings.lastProjectId) ?? ws.projects[0] ?? null
        const lastSmart = settings.lastSmartView ?? null

        set({
          ws,
          hydrated: true,
          activeProjectId: lastProject?.id ?? null,
          activeSmart: lastSmart,
        })

        if (seeded || synced) scheduleSave(ws)
        if (note) get().notify(note, 'info')
        // 应用关闭期间到点的任务，启动后补一次自动开始和提醒
        get().syncStartedTasks()
      })()
      return hydrationPromise
    },

    setActiveProject: (projectId) => {
      const ws = get().ws
      if (!ws.projects.some((p) => p.id === projectId)) return
      set({
        activeProjectId: projectId,
        activeSmart: null,
        activeModule: null,
        composerColumnId: null,
        milestoneComposerProjectId: null,
        issueComposerProjectId: null,
      })
      commit({
        ...ws,
        settings: { ...ws.settings, lastProjectId: projectId, lastSmartView: null },
      })
    },

    setSmartView: (view) => {
      set({
        activeSmart: view,
        activeModule: null,
        composerColumnId: null,
        milestoneComposerProjectId: null,
        issueComposerProjectId: null,
      })
      const ws = get().ws
      commit({ ...ws, settings: { ...ws.settings, lastSmartView: view } })
    },

    setProjectView: (projectId, view) => {
      const ws = get().ws
      set({
        composerColumnId: null,
        milestoneComposerProjectId: null,
        issueComposerProjectId: null,
      })
      commit({
        ...ws,
        projects: ws.projects.map((p) => (p.id === projectId ? { ...p, view } : p)),
        settings: { ...ws.settings, lastProjectId: projectId },
      })
    },

    openTimesheet: () =>
      set({
        activeModule: 'timesheet',
        activeSmart: null,
        composerColumnId: null,
        milestoneComposerProjectId: null,
        issueComposerProjectId: null,
      }),

    openReport: () =>
      set({
        activeModule: 'report',
        activeSmart: null,
        composerColumnId: null,
        milestoneComposerProjectId: null,
        issueComposerProjectId: null,
      }),

    syncRecurrence: () => {
      const ws = get().ws
      const countOverdue = (workspace: Workspace) => {
        const roles = new Map(workspace.columns.map((c) => [c.id, c.role]))
        return workspace.tasks.filter(
          (t) => !t.completedAt && roles.get(t.columnId) === 'overdue',
        ).length
      }
      const before = countOverdue(ws)
      const next = syncDueColumns(materializeRecurring(ensureColumns(ws)))
      if (next !== ws) commit(next)
      const added = countOverdue(next) - before
      if (added > 0) {
        get().notify(`${added} 个任务已逾期，已移到「逾期任务」列`, 'info')
      }
    },

    syncStartedTasks: (silent = false) => {
      const result = syncStartedColumns(get().ws)
      if (result.started.length === 0) return
      commit(result.ws)
      if (silent) return
      const names = result.started.slice(0, 3).map((task) => `「${task.title}」`).join('、')
      const extra = result.started.length > 3 ? ` 等 ${result.started.length} 个任务` : ''
      get().notify(`${names}${extra} 已到开始时间，移到进行中`, 'info')
    },

    upsertWorkEntry: (date, patch) => {
      const ws = get().ws
      const timesheet = ws.timesheet
      const existing = timesheet.entries.find((entry) => entry.date === date)
      const next: WorkEntry = {
        id: existing?.id ?? uid('w'),
        date,
        start: patch.start !== undefined ? patch.start : (existing?.start ?? null),
        end: patch.end !== undefined ? patch.end : (existing?.end ?? null),
        note: patch.note !== undefined ? patch.note : (existing?.note ?? ''),
      }
      const empty = !next.start && !next.end && !next.note.trim()

      let entries: WorkEntry[]
      if (existing) {
        entries = empty
          ? timesheet.entries.filter((entry) => entry.date !== date)
          : timesheet.entries.map((entry) => (entry.date === date ? next : entry))
      } else {
        entries = empty ? timesheet.entries : [...timesheet.entries, next]
      }

      commit({ ...ws, timesheet: { ...timesheet, entries } })
    },

    deleteWorkEntry: (date) => {
      const ws = get().ws
      const timesheet = ws.timesheet
      commit({
        ...ws,
        timesheet: {
          ...timesheet,
          entries: timesheet.entries.filter((entry) => entry.date !== date),
        },
      })
    },

    setDayOverride: (date, kind) => {
      const ws = get().ws
      const timesheet = ws.timesheet
      const overrides = { ...timesheet.overrides }
      if (kind === 'auto') delete overrides[date]
      else overrides[date] = kind
      commit({ ...ws, timesheet: { ...timesheet, overrides } })
    },

    addProject: () => {
      const ws = get().ws
      const id = uid('p')
      const project: Project = {
        id,
        name: '未命名项目',
        color: PROJECT_COLORS[ws.projects.length % PROJECT_COLORS.length],
        order: nextOrder(ws.projects),
        view: 'board',
      }
      const columns = [
        { name: '待办', role: 'todo' as const },
        { name: '进行中', role: 'doing' as const },
        { name: '逾期任务', role: 'overdue' as const },
        { name: '已完成', role: 'done' as const },
      ].map((item, index) => ({
        id: uid('c'),
        projectId: id,
        name: item.name,
        order: ORDER_STEP * (index + 1),
        isDone: item.role === 'done',
        role: item.role,
      }))
      commit({
        ...ws,
        projects: [...ws.projects, project],
        columns: [...ws.columns, ...columns],
        settings: { ...ws.settings, lastProjectId: id, lastSmartView: null },
      })
      set({ activeProjectId: id, activeSmart: null, activeModule: null })
    },

    renameProject: (projectId, name) => {
      const trimmed = name.trim()
      if (!trimmed) return
      const ws = get().ws
      commit({ ...ws, projects: ws.projects.map((p) => (p.id === projectId ? { ...p, name: trimmed } : p)) })
    },

    setProjectColor: (projectId, color) => {
      const ws = get().ws
      commit({ ...ws, projects: ws.projects.map((p) => (p.id === projectId ? { ...p, color } : p)) })
    },

    deleteProject: (projectId) => {
      const ws = get().ws
      const remaining = ws.projects.filter((p) => p.id !== projectId)
      const nextActive = get().activeProjectId === projectId ? (remaining[0]?.id ?? null) : get().activeProjectId
      const removedTaskIds = new Set(ws.tasks.filter((t) => t.projectId === projectId).map((t) => t.id))
      commit({
        ...ws,
        projects: remaining,
        columns: ws.columns.filter((c) => c.projectId !== projectId),
        tasks: ws.tasks.filter((t) => t.projectId !== projectId),
        milestones: ws.milestones.filter((m) => m.projectId !== projectId),
        issues: ws.issues.filter((issue) => issue.projectId !== projectId),
        settings: { ...ws.settings, lastProjectId: nextActive },
      })
      const drawer = get().drawerTaskId
      const removedColumnIds = new Set(
        ws.columns.filter((c) => c.projectId === projectId).map((c) => c.id),
      )
      const composer = get().composerColumnId
      set({
        activeProjectId: nextActive,
        activeSmart: nextActive ? get().activeSmart : null,
        drawerTaskId: drawer && removedTaskIds.has(drawer) ? null : drawer,
        composerColumnId: composer && removedColumnIds.has(composer) ? null : composer,
        milestoneComposerProjectId:
          get().milestoneComposerProjectId === projectId ? null : get().milestoneComposerProjectId,
        issueComposerProjectId:
          get().issueComposerProjectId === projectId ? null : get().issueComposerProjectId,
      })
    },

    addColumn: (projectId) => {
      const ws = get().ws
      const siblings = ws.columns.filter((c) => c.projectId === projectId)
      commit({
        ...ws,
        columns: [
          ...ws.columns,
          { id: uid('c'), projectId, name: '新列', order: nextOrder(siblings), isDone: false, role: 'custom' },
        ],
      })
    },

    renameColumn: (columnId, name) => {
      const trimmed = name.trim()
      if (!trimmed) return
      const ws = get().ws
      commit({ ...ws, columns: ws.columns.map((c) => (c.id === columnId ? { ...c, name: trimmed } : c)) })
    },

    deleteColumn: (columnId) => {
      const ws = get().ws
      const column = ws.columns.find((c) => c.id === columnId)
      if (!column) return
      const siblings = sortByOrder(ws.columns.filter((c) => c.projectId === column.projectId))
      if (siblings.length <= 1) {
        get().notify('至少要保留一列', 'info')
        return
      }
      const target = siblings.find((c) => c.id !== columnId)
      if (!target) return

      let order = nextOrder(ws.tasks.filter((t) => t.columnId === target.id))
      const moved = new Map<string, { columnId: string; order: number }>()
      for (const task of sortByOrder(ws.tasks.filter((t) => t.columnId === columnId))) {
        order += ORDER_STEP
        moved.set(task.id, { columnId: target.id, order })
      }

      commit({
        ...ws,
        columns: ws.columns.filter((c) => c.id !== columnId),
        tasks: ws.tasks.map((t) => {
          const patch = moved.get(t.id)
          return patch ? { ...t, ...patch } : t
        }),
      })
      if (get().composerColumnId === columnId) set({ composerColumnId: null })
    },

    setDoneColumn: (columnId) => {
      const ws = get().ws
      const column = ws.columns.find((c) => c.id === columnId)
      if (!column) return
      const now = nowISO()
      const previousDone = ws.columns.find(
        (c) => c.projectId === column.projectId && c.isDone && c.id !== columnId,
      )
      const inheritedRole = column.role && column.role !== 'done' ? column.role : 'custom'

      commit({
        ...ws,
        columns: ws.columns.map((c) => {
          if (c.id === columnId) return { ...c, isDone: true, role: 'done' }
          if (previousDone && c.id === previousDone.id) {
            return { ...c, isDone: false, role: inheritedRole }
          }
          return c
        }),
        tasks: ws.tasks.map((t) =>
          t.columnId === columnId && !t.completedAt
            ? {
                ...t,
                completedAt: now,
                updatedAt: now,
                seriesId: t.seriesId ?? (t.repeat ? t.id : null),
              }
            : t,
        ),
      })
    },

    moveColumn: (columnId, targetIndex) => {
      const ws = get().ws
      const column = ws.columns.find((c) => c.id === columnId)
      if (!column) return
      const siblings = sortByOrder(ws.columns.filter((c) => c.projectId === column.projectId))
      const without = siblings.filter((c) => c.id !== columnId)
      const index = Math.max(0, Math.min(targetIndex, without.length))
      without.splice(index, 0, column)
      const reordered = without.map((c, i) => ({ ...c, order: ORDER_STEP * (i + 1) }))
      const byId = new Map(reordered.map((c) => [c.id, c]))
      commit({ ...ws, columns: ws.columns.map((c) => byId.get(c.id) ?? c) })
    },

    addMilestone: (projectId, input) => {
      const title = input.title.trim()
      if (!title || !input.dueDate) return null
      const ws = get().ws
      if (!ws.projects.some((project) => project.id === projectId)) return null
      const now = nowISO()
      const progress = clampProgress(input.progress ?? 0)
      const milestone: Milestone = {
        id: uid('m'),
        projectId,
        title,
        deliverable: input.deliverable.trim(),
        dueDate: input.dueDate,
        progress,
        order: nextOrder(ws.milestones.filter((m) => m.projectId === projectId)),
        completedAt: progress >= 100 ? now : null,
        createdAt: now,
        updatedAt: now,
        updates: [],
      }
      commit({ ...ws, milestones: [...ws.milestones, milestone] })
      return milestone.id
    },

    updateMilestone: (milestoneId, patch) => {
      const ws = get().ws
      const target = ws.milestones.find((m) => m.id === milestoneId)
      if (!target) return
      if (patch.title !== undefined && !patch.title.trim()) return
      const now = nowISO()
      commit({
        ...ws,
        milestones: ws.milestones.map((m) =>
          m.id === milestoneId
            ? {
                ...m,
                ...patch,
                title: patch.title !== undefined ? patch.title.trim() : m.title,
                deliverable:
                  patch.deliverable !== undefined ? patch.deliverable.trim() : m.deliverable,
                updatedAt: now,
              }
            : m,
        ),
      })
    },

    logMilestoneProgress: (milestoneId, content, progress) => {
      const text = content.trim()
      if (!text) return
      const ws = get().ws
      const target = ws.milestones.find((m) => m.id === milestoneId)
      if (!target) return
      const now = nowISO()
      const value = clampProgress(progress)
      commit({
        ...ws,
        milestones: ws.milestones.map((m) =>
          m.id === milestoneId
            ? {
                ...m,
                progress: value,
                completedAt: value >= 100 ? (m.completedAt ?? now) : null,
                updatedAt: now,
                updates: [
                  ...m.updates,
                  { id: uid('mu'), at: now, progress: value, content: text },
                ],
              }
            : m,
        ),
      })
    },

    updateMilestoneUpdate: (milestoneId, updateId, patch) => {
      const ws = get().ws
      const milestone = ws.milestones.find((m) => m.id === milestoneId)
      if (!milestone) return false
      if (!milestone.updates.some((update) => update.id === updateId)) return false
      if (patch.content !== undefined && !patch.content.trim()) return false
      const now = nowISO()
      const updates = milestone.updates
        .map((update) =>
          update.id === updateId
            ? {
                ...update,
                content: patch.content !== undefined ? patch.content.trim() : update.content,
                progress:
                  patch.progress !== undefined ? clampProgress(patch.progress) : update.progress,
                // 只改内容时保留原来的时刻；改了日期才归一到当天中午
                at:
                  patch.date && toISODate(new Date(update.at)) !== patch.date
                    ? localISOFromDate(patch.date)
                    : update.at,
              }
            : update,
        )
        .sort((a, b) => a.at.localeCompare(b.at))
      // 当前进度始终以最后一条记录为准，改历史记录不会把总进度改乱
      const last = updates[updates.length - 1]
      const progress = last ? last.progress : milestone.progress
      commit({
        ...ws,
        milestones: ws.milestones.map((m) =>
          m.id === milestoneId
            ? {
                ...m,
                updates,
                progress,
                completedAt: progress >= 100 ? (last?.at ?? m.completedAt ?? now) : null,
                updatedAt: now,
              }
            : m,
        ),
      })
      return true
    },

    deleteMilestoneUpdate: (milestoneId, updateId) => {
      const ws = get().ws
      const milestone = ws.milestones.find((m) => m.id === milestoneId)
      if (!milestone || !milestone.updates.some((update) => update.id === updateId)) return false
      const now = nowISO()
      const updates = milestone.updates
        .filter((update) => update.id !== updateId)
        .sort((a, b) => a.at.localeCompare(b.at))
      const last = updates[updates.length - 1]
      const progress = last?.progress ?? 0
      commit({
        ...ws,
        milestones: ws.milestones.map((m) =>
          m.id === milestoneId
            ? {
                ...m,
                updates,
                progress,
                completedAt: progress >= 100 ? (last?.at ?? now) : null,
                updatedAt: now,
              }
            : m,
        ),
      })
      return true
    },

    deleteMilestone: (milestoneId) => {
      const ws = get().ws
      commit({ ...ws, milestones: ws.milestones.filter((m) => m.id !== milestoneId) })
    },

    addIssue: (projectId, input) => {
      const description = input.description.trim()
      if (!description || !input.dueDate) return null
      const ws = get().ws
      if (!ws.projects.some((project) => project.id === projectId)) return null
      const now = nowISO()
      const status: IssueStatus =
        input.status === 'doing' || input.status === 'closed' ? input.status : 'open'
      const note = input.note?.trim() ?? ''
      const issue: Issue = {
        id: uid('i'),
        projectId,
        description,
        module: input.module?.trim() ?? '',
        reporter: input.reporter.trim(),
        owner: input.owner.trim(),
        priority: input.priority,
        status,
        dueDate: input.dueDate,
        createdAt: now,
        updatedAt: now,
        closedAt: status === 'closed' ? now : null,
        resolution: status === 'closed' ? note : '',
        updates: note
          ? [{ id: uid('iu'), at: now, note, status }]
          : [],
      }
      commit({ ...ws, issues: [...ws.issues, issue] })
      return issue.id
    },

    updateIssue: (issueId, patch) => {
      const ws = get().ws
      const target = ws.issues.find((issue) => issue.id === issueId)
      if (!target) return
      if (patch.description !== undefined && !patch.description.trim()) return
      const now = nowISO()
      commit({
        ...ws,
        issues: ws.issues.map((issue) =>
          issue.id === issueId
            ? {
                ...issue,
                ...patch,
                description:
                  patch.description !== undefined ? patch.description.trim() : issue.description,
                module: patch.module !== undefined ? patch.module.trim() : issue.module,
                reporter: patch.reporter !== undefined ? patch.reporter.trim() : issue.reporter,
                owner: patch.owner !== undefined ? patch.owner.trim() : issue.owner,
                updatedAt: now,
              }
            : issue,
        ),
      })
    },

    logIssueProgress: (issueId, input) => {
      const note = input.note.trim()
      if (!note) return false
      const ws = get().ws
      const target = ws.issues.find((issue) => issue.id === issueId)
      if (!target) return false
      const now = nowISO()
      const status = input.status
      const closedDate =
        input.closedDate && input.closedDate.trim()
          ? input.closedDate
          : target.closedAt
            ? toISODate(new Date(target.closedAt))
            : todayISO()
      const closedAt = status === 'closed' ? localISOFromDate(closedDate) : null
      const dueDate = input.dueDate && input.dueDate.trim() ? input.dueDate : target.dueDate
      commit({
        ...ws,
        issues: ws.issues.map((issue) =>
          issue.id === issueId
            ? {
                ...issue,
                status,
                dueDate,
                closedAt,
                resolution: status === 'closed' ? note : issue.resolution,
                updatedAt: now,
                updates: [...issue.updates, { id: uid('iu'), at: now, note, status }],
              }
            : issue,
        ),
      })
      return true
    },

    updateIssueUpdate: (issueId, updateId, patch) => {
      const ws = get().ws
      const issue = ws.issues.find((item) => item.id === issueId)
      if (!issue) return false
      if (!issue.updates.some((update) => update.id === updateId)) return false
      if (patch.note !== undefined && !patch.note.trim()) return false
      const now = nowISO()
      const updates = issue.updates
        .map((update) =>
          update.id === updateId
            ? {
                ...update,
                note: patch.note !== undefined ? patch.note.trim() : update.note,
                status: patch.status ?? update.status,
                // 只改内容时保留原来的时刻；改了日期才归一到当天中午
                at:
                  patch.date && toISODate(new Date(update.at)) !== patch.date
                    ? localISOFromDate(patch.date)
                    : update.at,
              }
            : update,
        )
        .sort((a, b) => a.at.localeCompare(b.at))
      // 问题当前状态跟随最后一条记录；闭环时间取最后一次闭环那条
      const last = updates[updates.length - 1]
      const status = last ? last.status : issue.status
      const closedUpdates = updates.filter((update) => update.status === 'closed')
      const lastClosed = closedUpdates[closedUpdates.length - 1]
      commit({
        ...ws,
        issues: ws.issues.map((item) =>
          item.id === issueId
            ? {
                ...item,
                updates,
                status,
                closedAt: status === 'closed' && last ? last.at : null,
                resolution: lastClosed ? lastClosed.note : item.resolution,
                updatedAt: now,
              }
            : item,
        ),
      })
      return true
    },

    deleteIssueUpdate: (issueId, updateId) => {
      const ws = get().ws
      const issue = ws.issues.find((item) => item.id === issueId)
      if (!issue || !issue.updates.some((update) => update.id === updateId)) return false
      const now = nowISO()
      const updates = issue.updates
        .filter((update) => update.id !== updateId)
        .sort((a, b) => a.at.localeCompare(b.at))
      const last = updates[updates.length - 1]
      const status: IssueStatus = last ? last.status : 'open'
      const closedUpdates = updates.filter((update) => update.status === 'closed')
      const lastClosed = closedUpdates[closedUpdates.length - 1]
      commit({
        ...ws,
        issues: ws.issues.map((item) =>
          item.id === issueId
            ? {
                ...item,
                updates,
                status,
                closedAt: status === 'closed' && last ? last.at : null,
                resolution: lastClosed ? lastClosed.note : '',
                updatedAt: now,
              }
            : item,
        ),
      })
      return true
    },

    deleteIssue: (issueId) => {
      const ws = get().ws
      commit({ ...ws, issues: ws.issues.filter((issue) => issue.id !== issueId) })
    },

    addTask: (columnId, title, dueDate = null, dueTime = null, extra = {}) => {
      const trimmed = title.trim()
      if (!trimmed) return null
      const ws = get().ws
      const column = ws.columns.find((c) => c.id === columnId)
      if (!column) return null
      const now = nowISO()
      const anchor = dueDate ?? todayISO()
      const repeat = extra.repeat ? normalizeRepeatRule(extra.repeat, anchor) : null
      const finalDueDate = dueDate ?? (repeat ? anchor : null)
      const id = uid('t')
      const task: Task = {
        id,
        projectId: column.projectId,
        columnId,
        title: trimmed,
        notes: extra.notes?.trim() ?? '',
        outcome: '',
        order: nextOrder(ws.tasks.filter((t) => t.columnId === columnId)),
        priority: extra.priority ?? 0,
        tagIds: [],
        startDate: extra.startDate ?? null,
        startTime: extra.startDate ? (extra.startTime ?? null) : null,
        startedAt: null,
        dueDate: finalDueDate,
        dueTime: finalDueDate ? dueTime : null,
        createdAt: now,
        updatedAt: now,
        completedAt: column.isDone ? now : null,
        archivedAt: null,
        repeat: column.isDone ? null : repeat,
        seriesId: !column.isDone && repeat ? id : null,
      }
      commit(syncDueColumns({ ...ws, tasks: [...ws.tasks, task] }))
      // 新任务如果开始时间已经到点，立刻进入进行中；刚创建就不重复弹提醒
      get().syncStartedTasks(true)
      return task.id
    },

    updateTask: (taskId, patch) => {
      const ws = get().ws
      const target = ws.tasks.find((task) => task.id === taskId)
      if (!target) return
      const stamp = nowISO()
      const seriesKey = target.seriesId ?? target.id
      const repeatTouched = patch.repeat !== undefined
      const anchor = (patch.dueDate !== undefined ? patch.dueDate : target.dueDate) ?? todayISO()
      const normalizedRepeat =
        repeatTouched && patch.repeat ? normalizeRepeatRule(patch.repeat, anchor) : null

      const tasks = ws.tasks.map((t) => {
        if (t.id === taskId) {
          const next = { ...t, ...patch, updatedAt: stamp }
          // 取消完成或移出完成列时，归档状态一并清除，任务回到正常工作流
          if (next.archivedAt) {
            const nextColumn = ws.columns.find((column) => column.id === next.columnId)
            if (patch.completedAt === null || (patch.columnId !== undefined && !nextColumn?.isDone)) {
              next.archivedAt = null
            }
          }
          // 清空日期时一并清空时间，避免留下无主的时间点
          if (patch.dueDate === null) next.dueTime = null
          if (patch.startDate === null) next.startTime = null
          // 改了开始时间就把「已提醒」状态清掉，下一次到点重新提醒
          if (
            (patch.startDate !== undefined && patch.startDate !== t.startDate) ||
            (patch.startTime !== undefined && patch.startTime !== t.startTime)
          ) {
            next.startedAt = null
          }
          // 周期任务必须有日期；没有时以今天为基准
          if (next.repeat) {
            if (!next.dueDate) next.dueDate = todayISO()
            next.repeat = normalizeRepeatRule(next.repeat, next.dueDate)
            next.seriesId = next.seriesId ?? next.id
          }
          return next
        }
        // 周期规则属于整个系列，改一次就同步到同系列的其他任务
        if (repeatTouched && t.seriesId === seriesKey) {
          return { ...t, repeat: normalizedRepeat, updatedAt: stamp }
        }
        return t
      })

      commit(syncDueColumns(materializeRecurring({ ...ws, tasks })))
    },

    deleteTask: (taskId) => {
      const ws = get().ws
      commit({ ...ws, tasks: ws.tasks.filter((t) => t.id !== taskId) })
      if (get().drawerTaskId === taskId) set({ drawerTaskId: null })
    },

    archiveTask: (taskId) => {
      const ws = get().ws
      const task = ws.tasks.find((t) => t.id === taskId)
      if (!task || !task.completedAt || task.archivedAt) return false
      const now = nowISO()
      commit({
        ...ws,
        tasks: ws.tasks.map((t) =>
          t.id === taskId ? { ...t, archivedAt: now, updatedAt: now } : t,
        ),
      })
      return true
    },

    unarchiveTask: (taskId) => {
      const ws = get().ws
      const task = ws.tasks.find((t) => t.id === taskId)
      if (!task || !task.archivedAt) return false
      const now = nowISO()
      commit({
        ...ws,
        tasks: ws.tasks.map((t) =>
          t.id === taskId ? { ...t, archivedAt: null, updatedAt: now } : t,
        ),
      })
      return true
    },

    toggleComplete: (taskId) => {
      const ws = get().ws
      const task = ws.tasks.find((t) => t.id === taskId)
      if (!task) return
      const projectColumns = sortByOrder(ws.columns.filter((c) => c.projectId === task.projectId))
      const doneColumn = projectColumns.find((c) => c.isDone)
      const firstColumn = projectColumns.find((c) => !c.isDone) ?? projectColumns[0]
      const now = nowISO()

      if (!task.completedAt) {
        const target = doneColumn ?? null
        const order = target
          ? nextOrder(ws.tasks.filter((t) => t.columnId === target.id && t.id !== taskId))
          : task.order
        commit(completeTask(ws, taskId, { columnId: target?.id ?? task.columnId, order }, now))
        get().syncRecurrence()
      } else {
        const target = firstColumn ?? null
        const order = target ? topOrder(ws.tasks.filter((t) => t.columnId === target.id)) : task.order
        commit(
          syncDueColumns({
            ...ws,
            tasks: ws.tasks.map((t) =>
              t.id === taskId
                ? { ...t, completedAt: null, archivedAt: null, updatedAt: now, columnId: target?.id ?? t.columnId, order }
                : t,
            ),
          }),
        )
      }
    },

    moveTask: (taskId, columnId, index) => {
      const ws = get().ws
      const task = ws.tasks.find((t) => t.id === taskId)
      const targetColumn = ws.columns.find((c) => c.id === columnId)
      if (!task || !targetColumn || task.projectId !== targetColumn.projectId) return

      const siblings = sortByOrder(ws.tasks.filter((t) => t.columnId === columnId && t.id !== taskId))
      const position = Math.max(0, Math.min(index, siblings.length))
      const ordered = [...siblings.slice(0, position), task, ...siblings.slice(position)]
      const orderById = new Map(ordered.map((t, i) => [t.id, ORDER_STEP * (i + 1)]))
      const now = nowISO()
      const completing = targetColumn.isDone && !task.completedAt

      let next: Workspace = {
        ...ws,
        tasks: ws.tasks.map((t) => {
          const order = orderById.get(t.id)
          if (t.id === taskId) {
            return {
              ...t,
              columnId,
              order: order ?? t.order,
              completedAt: targetColumn.isDone ? t.completedAt : null,
              archivedAt: targetColumn.isDone ? t.archivedAt : null,
            }
          }
          return order === undefined ? t : { ...t, order }
        }),
      }

      if (completing) {
        const moved = next.tasks.find((t) => t.id === taskId)
        if (moved) next = completeTask(next, taskId, { columnId, order: moved.order }, now)
      }

      commit(next)
      if (completing) get().syncRecurrence()
    },

    ensureTag: (name) => {
      const trimmed = name.trim()
      if (!trimmed) return null
      const ws = get().ws
      const existing = ws.tags.find((t) => t.name.toLowerCase() === trimmed.toLowerCase())
      if (existing) return existing.id
      const tag = {
        id: uid('tag'),
        name: trimmed,
        color: TAG_COLORS[ws.tags.length % TAG_COLORS.length],
      }
      commit({ ...ws, tags: [...ws.tags, tag] })
      return tag.id
    },

    deleteTag: (tagId) => {
      const ws = get().ws
      commit({
        ...ws,
        tags: ws.tags.filter((t) => t.id !== tagId),
        tasks: ws.tasks.map((t) =>
          t.tagIds.includes(tagId) ? { ...t, tagIds: t.tagIds.filter((id) => id !== tagId) } : t,
        ),
      })
    },

    toggleTaskTag: (taskId, tagId) => {
      const ws = get().ws
      commit({
        ...ws,
        tasks: ws.tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                tagIds: t.tagIds.includes(tagId)
                  ? t.tagIds.filter((id) => id !== tagId)
                  : [...t.tagIds, tagId],
              }
            : t,
        ),
      })
    },

    openDrawer: (taskId) => set({ drawerTaskId: taskId }),
    closeDrawer: () =>
      set({
        drawerTaskId: null,
        newTaskDraft: null,
        composerColumnId: null,
      }),
    openComposer: (columnId, dueDate = null) => {
      const ws = get().ws
      const column = ws.columns.find((c) => c.id === columnId)
      if (!column) return
      const due = dueDate ? { date: dueDate, time: DEFAULT_DUE_TIME } : defaultDue()
      const start = startNow()
      const now = nowISO()
      const draft: Task = {
        id: uid('t'),
        projectId: column.projectId,
        columnId,
        title: '',
        notes: '',
        outcome: '',
        order: 0,
        priority: 0,
        tagIds: [],
        startDate: start.date,
        startTime: start.time,
        startedAt: null,
        dueDate: due.date,
        dueTime: due.time,
        createdAt: now,
        updatedAt: now,
        completedAt: null,
        archivedAt: null,
        repeat: null,
        seriesId: null,
      }
      set({
        drawerTaskId: draft.id,
        newTaskDraft: draft,
        composerColumnId: columnId,
        milestoneComposerProjectId: null,
        issueComposerProjectId: null,
      })
    },
    closeComposer: () =>
      set({
        composerColumnId: null,
        newTaskDraft: null,
        drawerTaskId: null,
      }),
    createTaskFromDraft: (draft) => {
      const title = draft.title.trim()
      if (!title) return false
      if (isDueBeforeStart(draft.startDate, draft.startTime, draft.dueDate, draft.dueTime)) {
        return false
      }
      const ws = get().ws
      const column = ws.columns.find((c) => c.id === draft.columnId)
      if (!column) return false
      const now = nowISO()
      const task: Task = {
        ...draft,
        id: draft.id,
        projectId: column.projectId,
        title,
        notes: draft.notes,
        outcome: draft.outcome,
        order: nextOrder(ws.tasks.filter((t) => t.columnId === draft.columnId)),
        createdAt: now,
        updatedAt: now,
        startTime: draft.startDate ? draft.startTime : null,
        completedAt: column.isDone ? now : null,
        archivedAt: null,
        repeat: column.isDone ? null : draft.repeat,
        seriesId: !column.isDone && draft.repeat ? draft.id : null,
      }
      commit(syncDueColumns({ ...ws, tasks: [...ws.tasks, task] }))
      get().syncStartedTasks(true)
      set({
        drawerTaskId: null,
        newTaskDraft: null,
        composerColumnId: null,
      })
      return true
    },
    openMilestoneComposer: (projectId) =>
      set({
        milestoneComposerProjectId: projectId,
        composerColumnId: null,
        issueComposerProjectId: null,
      }),
    closeMilestoneComposer: () => set({ milestoneComposerProjectId: null }),
    openIssueComposer: (projectId) =>
      set({
        issueComposerProjectId: projectId,
        composerColumnId: null,
        milestoneComposerProjectId: null,
      }),
    closeIssueComposer: () => set({ issueComposerProjectId: null }),
    openSettings: () => set({ settingsOpen: true }),
    closeSettings: () => set({ settingsOpen: false }),
    openSearch: () => set({ searchOpen: true }),
    closeSearch: () => set({ searchOpen: false }),
    toggleSearch: () => set((state) => ({ searchOpen: !state.searchOpen })),
    openFolderView: (path, note) => set({ folderView: { path, note } }),
    closeFolderView: () => set({ folderView: null }),

    setTheme: (theme) => {
      const ws = get().ws
      commit({ ...ws, settings: { ...ws.settings, theme } })
    },

    setExportDir: (exportDir) => {
      const ws = get().ws
      commit({ ...ws, settings: { ...ws.settings, exportDir } })
    },

    toggleSidebar: () => {
      const ws = get().ws
      commit({ ...ws, settings: { ...ws.settings, sidebarCollapsed: !ws.settings.sidebarCollapsed } })
    },

    applyImport: (ws) => {
      const next = syncDueColumns(ensureColumns(ws))
      const lastProject =
        next.projects.find((p) => p.id === next.settings.lastProjectId) ?? next.projects[0] ?? null
      set({
        ws: next,
        activeProjectId: lastProject?.id ?? null,
        activeSmart: null,
        activeModule: null,
        drawerTaskId: null,
        composerColumnId: null,
        milestoneComposerProjectId: null,
        issueComposerProjectId: null,
        hydrated: true,
      })
      scheduleSave(next)
    },

    clearAll: () => {
      const ws = emptyWorkspace()
      set({
        ws,
        activeProjectId: null,
        activeSmart: null,
        activeModule: null,
        drawerTaskId: null,
        composerColumnId: null,
        milestoneComposerProjectId: null,
        issueComposerProjectId: null,
        settingsOpen: false,
      })
      scheduleSave(ws)
    },
  }
})
