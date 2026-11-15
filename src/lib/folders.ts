import { invoke } from '@tauri-apps/api/core'
import { openDir } from './persistence'
import { useStore } from '../store/workspace'

export interface DirEntryInfo {
  name: string
  path: string
  is_dir: boolean
  size: number
  modified: number | null
}

export interface DirListing {
  path: string
  entries: DirEntryInfo[]
}

export async function listDir(path: string): Promise<DirListing> {
  return invoke<DirListing>('list_dir', { path })
}

/**
 * 先尝试系统资源管理器；受限环境打不开时，用内置文件列表兜底。
 * 传文件路径也可以，后端会打开它所在的目录。
 */
export async function revealLocation(path: string, note?: string): Promise<void> {
  try {
    await openDir(path)
  } catch {
    useStore.getState().openFolderView(path, note)
  }
}
