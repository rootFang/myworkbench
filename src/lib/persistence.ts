import { invoke } from '@tauri-apps/api/core'
import type {
  Issue,
  IssuePriority,
  IssueStatus,
  IssueUpdate,
  Milestone,
  MilestoneUpdate,
  RepeatRule,
  Timesheet,
  Workspace,
} from '../types'
import { clampInterval, normalizeWeekdays } from './repeat'
import { emptyTimesheet } from './worktime'

interface LoadResult {
  json: string | null
  recovered: boolean
  path: string
  note: string | null
}

/** 浏览器里 `npm run dev` 时没有 Tauri 运行时，退化为 localStorage，便于预览。 */
export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

const LS_KEY = 'workbench:data'
const SAVE_DELAY = 200

let timer: ReturnType<typeof setTimeout> | null = null
let pending: Workspace | null = null
let errorHandler: ((message: string) => void) | null = null

export function setSaveErrorHandler(fn: ((message: string) => void) | null): void {
  errorHandler = fn
}

export function scheduleSave(ws: Workspace): void {
  pending = ws
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    void flush().catch((error) => errorHandler?.(String(error)))
  }, SAVE_DELAY)
}

export async function flush(): Promise<void> {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  if (!pending) return
  const ws = pending
  pending = null
  const json = JSON.stringify(ws)
  try {
    if (isTauri) await invoke('save_workspace', { json })
    else window.localStorage.setItem(LS_KEY, json)
  } catch (error) {
    pending = ws
    throw error
  }
}

export function hasPendingSave(): boolean {
  return pending !== null
}

function normalizeTimesheet(raw: unknown): Timesheet {
  const fallback = emptyTimesheet()
  if (!raw || typeof raw !== 'object') return fallback
  const data = raw as Partial<Timesheet>
  return {
    entries: Array.isArray(data.entries)
      ? data.entries.map((entry) => ({ ...entry, note: entry.note ?? '' }))
      : [],
    overrides:
      data.overrides && typeof data.overrides === 'object' ? data.overrides : {},
    rules: { ...fallback.rules, ...(data.rules ?? {}) },
  }
}

function normalizeRepeat(raw: unknown): RepeatRule | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Partial<RepeatRule>
  if (data.freq !== 'daily' && data.freq !== 'weekly' && data.freq !== 'monthly') return null
  return {
    freq: data.freq,
    interval: clampInterval(Number(data.interval ?? 1), data.freq),
    weekdays: Array.isArray(data.weekdays) ? normalizeWeekdays(data.weekdays) : [],
  }
}

const nowISO = () => new Date().toISOString()

function asRecord(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null
}

function asText(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback
}

function asDate(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value : fallback
}

function asProgress(value: unknown): number {
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.max(0, Math.min(100, Math.round(n)))
}

function normalizeMilestoneUpdates(raw: unknown): MilestoneUpdate[] {
  if (!Array.isArray(raw)) return []
  const list: MilestoneUpdate[] = []
  for (const item of raw) {
    const data = asRecord(item)
    if (!data) continue
    const at = asDate(data.at, nowISO())
    list.push({
      id: asText(data.id, `mu-${at}`),
      at,
      progress: asProgress(data.progress),
      content: asText(data.content),
    })
  }
  return list.sort((a, b) => a.at.localeCompare(b.at))
}

function normalizeMilestones(raw: unknown): Milestone[] {
  if (!Array.isArray(raw)) return []
  const list: Milestone[] = []
  raw.forEach((item, index) => {
    const data = asRecord(item)
    if (!data) return
    const id = asText(data.id)
    const projectId = asText(data.projectId)
    if (!id || !projectId) return
    const updates = normalizeMilestoneUpdates(data.updates)
    const created = asDate(data.createdAt, nowISO())
    const progress = asProgress(data.progress)
    const lastUpdate = updates.length ? updates[updates.length - 1] : null
    const completedAt =
      progress >= 100
        ? typeof data.completedAt === 'string' && data.completedAt
          ? data.completedAt
          : (lastUpdate?.at ?? created)
        : null
    list.push({
      id,
      projectId,
      title: asText(data.title, '未命名节点'),
      deliverable: asText(data.deliverable),
      dueDate: asDate(data.dueDate, created.slice(0, 10)),
      progress,
      order: Number.isFinite(Number(data.order)) ? Number(data.order) : (index + 1) * 1024,
      completedAt,
      createdAt: created,
      updatedAt: asDate(data.updatedAt, lastUpdate?.at ?? created),
      updates,
    })
  })
  return list
}

function normalizeIssueUpdates(raw: unknown): IssueUpdate[] {
  if (!Array.isArray(raw)) return []
  const list: IssueUpdate[] = []
  for (const item of raw) {
    const data = asRecord(item)
    if (!data) continue
    const status: IssueStatus =
      data.status === 'open' || data.status === 'doing' || data.status === 'closed'
        ? data.status
        : 'doing'
    const at = asDate(data.at, nowISO())
    list.push({
      id: asText(data.id, `iu-${at}`),
      at,
      note: asText(data.note),
      status,
    })
  }
  return list.sort((a, b) => a.at.localeCompare(b.at))
}

function normalizeIssues(raw: unknown): Issue[] {
  if (!Array.isArray(raw)) return []
  const list: Issue[] = []
  for (const item of raw) {
    const data = asRecord(item)
    if (!data) continue
    const id = asText(data.id)
    const projectId = asText(data.projectId)
    if (!id || !projectId) continue
    const created = asDate(data.createdAt, nowISO())
    const status: IssueStatus =
      data.status === 'open' || data.status === 'doing' || data.status === 'closed'
        ? data.status
        : 'open'
    const priority: IssuePriority =
      data.priority === 'high' || data.priority === 'mid' || data.priority === 'low'
        ? data.priority
        : 'mid'
    const updates = normalizeIssueUpdates(data.updates)
    const closedAt =
      status === 'closed'
        ? typeof data.closedAt === 'string' && data.closedAt
          ? data.closedAt
          : (updates.filter((u) => u.status === 'closed').at(-1)?.at ?? created)
        : null
    list.push({
      id,
      projectId,
      description: asText(data.description, '未命名问题'),
      module: asText(data.module),
      reporter: asText(data.reporter),
      owner: asText(data.owner),
      priority,
      status,
      dueDate: asDate(data.dueDate, created.slice(0, 10)),
      createdAt: created,
      updatedAt: asDate(data.updatedAt, updates.at(-1)?.at ?? created),
      closedAt,
      resolution: asText(data.resolution),
      updates,
    })
  }
  return list
}

function normalize(raw: unknown): Workspace | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Partial<Workspace>
  if (!Array.isArray(data.projects) || !Array.isArray(data.columns) || !Array.isArray(data.tasks)) {
    return null
  }
  const settings = data.settings ?? ({} as Workspace['settings'])
  const projectIds = new Set(data.projects.map((project) => project.id))
  return {
    version: 3,
    projects: data.projects.map((project) => ({
      ...project,
      view:
        project.view === 'overview' ||
        project.view === 'list' ||
        project.view === 'calendar' ||
        project.view === 'milestones' ||
        project.view === 'issues'
          ? project.view
          : 'board',
    })),
    columns: data.columns.map((column) => ({
      ...column,
      isDone: Boolean(column.isDone),
      role:
        column.role === 'todo' ||
        column.role === 'doing' ||
        column.role === 'overdue' ||
        column.role === 'done' ||
        column.role === 'custom'
          ? column.role
          : undefined,
    })),
    // 旧数据缺少新字段，这里一次性补齐，避免下游出现 undefined
    tasks: data.tasks.map((task) => ({
      ...task,
      startDate: task.startDate ?? null,
      startTime: task.startTime ?? null,
      startedAt: task.startedAt ?? null,
      dueTime: task.dueTime ?? null,
      outcome: task.outcome ?? '',
      archivedAt: task.archivedAt ?? null,
      repeat: normalizeRepeat(task.repeat),
      seriesId: task.seriesId ?? null,
    })),
    tags: Array.isArray(data.tags) ? data.tags : [],
    milestones: normalizeMilestones(data.milestones).filter((m) => projectIds.has(m.projectId)),
    issues: normalizeIssues(data.issues).filter((issue) => projectIds.has(issue.projectId)),
    timesheet: normalizeTimesheet(data.timesheet),
    settings: {
      theme: settings.theme === 'light' || settings.theme === 'dark' ? settings.theme : 'system',
      lastProjectId: settings.lastProjectId ?? null,
      lastSmartView:
        settings.lastSmartView === 'inbox' ||
        settings.lastSmartView === 'today' ||
        settings.lastSmartView === 'upcoming' ||
        settings.lastSmartView === 'done' ||
        settings.lastSmartView === 'archived'
          ? settings.lastSmartView
          : null,
      sidebarCollapsed: Boolean(settings.sidebarCollapsed),
      exportDir:
        typeof settings.exportDir === 'string' && settings.exportDir.trim()
          ? settings.exportDir
          : null,
    },
  }
}

export async function loadFromDisk(): Promise<{ ws: Workspace | null; note: string | null }> {
  if (!isTauri) {
    const raw = window.localStorage.getItem(LS_KEY)
    if (!raw) return { ws: null, note: null }
    try {
      return { ws: normalize(JSON.parse(raw)), note: null }
    } catch {
      return { ws: null, note: '本地预览数据解析失败，已重置为示例数据。' }
    }
  }

  const result = await invoke<LoadResult>('load_workspace')
  if (!result.json) return { ws: null, note: result.note ?? null }
  try {
    return { ws: normalize(JSON.parse(result.json)), note: result.note ?? null }
  } catch {
    return { ws: null, note: '数据文件解析失败，已重置为示例数据。' }
  }
}

export async function getDataPath(): Promise<string> {
  if (!isTauri) return '浏览器 localStorage（开发预览模式）'
  try {
    return await invoke<string>('data_path')
  } catch {
    return '未知'
  }
}

export async function openDataDir(): Promise<void> {
  if (!isTauri) return
  await invoke('open_data_dir')
}

/** 打开任意目录（导出位置等）。 */
export async function openDir(path: string): Promise<void> {
  if (!isTauri) return
  await invoke('open_path_dir', { path })
}

/** 数据目录下的 exports，始终可写，用于避开系统文件夹权限限制。 */
export async function getExportDir(): Promise<string> {
  if (!isTauri) return ''
  return invoke<string>('export_dir')
}

export async function exportWorkspaceTo(ws: Workspace, path: string): Promise<string> {
  await flush()
  return invoke<string>('export_workspace', { json: JSON.stringify(ws), path })
}

export interface TextExportResult {
  path: string
  /** true 表示原位置没有写权限，已自动改存到数据目录 */
  fallback: boolean
}

/** 导出报表等纯文本文件（CSV 自带 BOM）。 */
export async function exportTextTo(path: string, contents: string): Promise<TextExportResult> {
  return invoke<TextExportResult>('export_text_file', { path, contents })
}

/** 导出 xlsx 等二进制文件。 */
export async function exportBytesTo(path: string, bytes: Uint8Array): Promise<TextExportResult> {
  return invoke<TextExportResult>('export_binary_file', { path, data: Array.from(bytes) })
}

export async function importWorkspaceFrom(path: string): Promise<Workspace> {
  const json = await invoke<string>('import_workspace', { path })
  const parsed = normalize(JSON.parse(json))
  if (!parsed) throw new Error('文件结构不完整')
  return parsed
}
