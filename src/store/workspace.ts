import { create } from 'zustand'
import { PROJECT_COLORS, TAG_COLORS } from '../lib/constants'
import { ensureColumns, syncDueColumns } from '../lib/columns'
import { todayISO } from '../lib/dates'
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
import type {
  DayKind,
  Project,
  RepeatRule,
  SmartView,
  Task,
  Theme,
  ViewMode,
  WorkEntry,
  Workspace,
} from '../types'

export interface ToastState {
  id: number
  message: string
  tone: 'info' | 'success' | 'error'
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
  /** 正在为哪一列新建任务（弹出命名框） */
  newTaskColumnId: string | null
  settingsOpen: boolean
  confirm: ConfirmState | null
  toast: ToastState | null

  hydrate: () => Promise<void>
  notify: (message: string, tone?: ToastState['tone']) => void
  askConfirm: (state: ConfirmState) => void
  closeConfirm: () => void

  setActiveProject: (projectId: string) => void
  setSmartView: (view: SmartView) => void
  openTimesheet: () => void
  openReport: () => void
  syncRecurrence: () => void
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

  addTask: (
    columnId: string,
    title: string,
    dueDate?: string | null,
    dueTime?: string | null,
    extra?: { repeat?: RepeatRule | null },
  ) => string | null
  updateTask: (taskId: string, patch: Partial<Omit<Task, 'id' | 'createdAt'>>) => void
  deleteTask: (taskId: string) => void
  toggleComplete: (taskId: string) => void
  moveTask: (taskId: string, columnId: string, index: number) => void

  ensureTag: (name: string) => string | null
  deleteTag: (tagId: string) => void
  toggleTaskTag: (taskId: string, tagId: string) => void

  openDrawer: (taskId: string) => void
  closeDrawer: () => void
  openNewTask: (columnId: string) => void
  closeNewTask: () => void
  openSettings: () => void
  closeSettings: () => void
  setTheme: (theme: Theme) => void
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
    newTaskColumnId: null,
    settingsOpen: false,
    confirm: null,
    toast: null,

    notify: (message, tone = 'info') => {
      const id = Date.now() + Math.floor(Math.random() * 1000)
      set({ toast: { id, message, tone } })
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
      })()
      return hydrationPromise
    },

    setActiveProject: (projectId) => {
      const ws = get().ws
      if (!ws.projects.some((p) => p.id === projectId)) return
      set({ activeProjectId: projectId, activeSmart: null, activeModule: null })
      commit({
        ...ws,
        settings: { ...ws.settings, lastProjectId: projectId, lastSmartView: null },
      })
    },

    setSmartView: (view) => {
      set({ activeSmart: view, activeModule: null })
      const ws = get().ws
      commit({ ...ws, settings: { ...ws.settings, lastSmartView: view } })
    },

    setProjectView: (projectId, view) => {
      const ws = get().ws
      commit({
        ...ws,
        projects: ws.projects.map((p) => (p.id === projectId ? { ...p, view } : p)),
        settings: { ...ws.settings, lastProjectId: projectId },
      })
    },

    openTimesheet: () => set({ activeModule: 'timesheet', activeSmart: null }),

    openReport: () => set({ activeModule: 'report', activeSmart: null }),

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
        settings: { ...ws.settings, lastProjectId: nextActive },
      })
      const drawer = get().drawerTaskId
      const removedColumnIds = new Set(
        ws.columns.filter((c) => c.projectId === projectId).map((c) => c.id),
      )
      const newTaskColumnId = get().newTaskColumnId
      set({
        activeProjectId: nextActive,
        activeSmart: nextActive ? get().activeSmart : null,
        drawerTaskId: drawer && removedTaskIds.has(drawer) ? null : drawer,
        newTaskColumnId:
          newTaskColumnId && removedColumnIds.has(newTaskColumnId) ? null : newTaskColumnId,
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
      if (get().newTaskColumnId === columnId) set({ newTaskColumnId: null })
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
        notes: '',
        outcome: '',
        order: nextOrder(ws.tasks.filter((t) => t.columnId === columnId)),
        priority: 0,
        tagIds: [],
        dueDate: finalDueDate,
        dueTime: finalDueDate ? dueTime : null,
        createdAt: now,
        updatedAt: now,
        completedAt: column.isDone ? now : null,
        repeat: column.isDone ? null : repeat,
        seriesId: !column.isDone && repeat ? id : null,
      }
      commit(syncDueColumns({ ...ws, tasks: [...ws.tasks, task] }))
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
          // 清空日期时一并清空时间，避免留下无主的时间点
          if (patch.dueDate === null) next.dueTime = null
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
                ? { ...t, completedAt: null, updatedAt: now, columnId: target?.id ?? t.columnId, order }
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
    closeDrawer: () => set({ drawerTaskId: null }),
    openNewTask: (columnId) => set({ newTaskColumnId: columnId }),
    closeNewTask: () => set({ newTaskColumnId: null }),
    openSettings: () => set({ settingsOpen: true }),
    closeSettings: () => set({ settingsOpen: false }),

    setTheme: (theme) => {
      const ws = get().ws
      commit({ ...ws, settings: { ...ws.settings, theme } })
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
        newTaskColumnId: null,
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
        settingsOpen: false,
      })
      scheduleSave(ws)
    },
  }
})
