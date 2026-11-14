import { invoke } from '@tauri-apps/api/core'
import type { RepeatRule, Timesheet, Workspace } from '../types'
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

function normalize(raw: unknown): Workspace | null {
  if (!raw || typeof raw !== 'object') return null
  const data = raw as Partial<Workspace>
  if (!Array.isArray(data.projects) || !Array.isArray(data.columns) || !Array.isArray(data.tasks)) {
    return null
  }
  const settings = data.settings ?? ({} as Workspace['settings'])
  return {
    version: 2,
    projects: data.projects,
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
      dueTime: task.dueTime ?? null,
      outcome: task.outcome ?? '',
      repeat: normalizeRepeat(task.repeat),
      seriesId: task.seriesId ?? null,
    })),
    tags: Array.isArray(data.tags) ? data.tags : [],
    timesheet: normalizeTimesheet(data.timesheet),
    settings: {
      theme: settings.theme === 'light' || settings.theme === 'dark' ? settings.theme : 'system',
      lastProjectId: settings.lastProjectId ?? null,
      lastSmartView:
        settings.lastSmartView === 'inbox' ||
        settings.lastSmartView === 'today' ||
        settings.lastSmartView === 'upcoming' ||
        settings.lastSmartView === 'done'
          ? settings.lastSmartView
          : null,
      sidebarCollapsed: Boolean(settings.sidebarCollapsed),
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

export async function importWorkspaceFrom(path: string): Promise<Workspace> {
  const json = await invoke<string>('import_workspace', { path })
  const parsed = normalize(JSON.parse(json))
  if (!parsed) throw new Error('文件结构不完整')
  return parsed
}
