import { open, save } from '@tauri-apps/plugin-dialog'
import { useEffect, useState } from 'react'
import { todayISO } from '../lib/dates'
import {
  exportWorkspaceTo,
  getDataPath,
  importWorkspaceFrom,
  isTauri,
  openDataDir,
} from '../lib/persistence'
import { useStore } from '../store/workspace'
import type { Theme } from '../types'

const THEMES: { value: Theme; label: string }[] = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '亮色' },
  { value: 'dark', label: '暗色' },
]

export function SettingsDialog() {
  const ws = useStore((s) => s.ws)
  const closeSettings = useStore((s) => s.closeSettings)
  const setTheme = useStore((s) => s.setTheme)
  const notify = useStore((s) => s.notify)
  const askConfirm = useStore((s) => s.askConfirm)
  const applyImport = useStore((s) => s.applyImport)
  const clearAll = useStore((s) => s.clearAll)

  const [dataPath, setDataPath] = useState('读取中…')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void getDataPath().then(setDataPath)
  }, [])

  const handleExport = async () => {
    if (!isTauri) {
      notify('浏览器预览模式不支持导出文件', 'info')
      return
    }
    try {
      const target = await save({
        defaultPath: `workbench-backup-${todayISO()}.json`,
        filters: [{ name: 'JSON', extensions: ['json'] }],
      })
      if (!target) return
      const saved = await exportWorkspaceTo(ws, target)
      notify(`已导出到 ${saved}`, 'success')
    } catch (error) {
      notify(`导出失败：${String(error)}`, 'error')
    }
  }

  const handleImport = async () => {
    if (!isTauri) {
      notify('浏览器预览模式不支持导入文件', 'info')
      return
    }
    setBusy(true)
    try {
      const target = await open({
        multiple: false,
        filters: [{ name: 'JSON', extensions: ['json'] }],
      })
      if (!target || Array.isArray(target)) return
      const imported = await importWorkspaceFrom(target)
      askConfirm({
        title: '导入并覆盖当前数据？',
        message: '当前数据会先备份为 data.bak.json，然后被导入内容替换。',
        confirmText: '导入',
        danger: true,
        onConfirm: () => {
          applyImport(imported)
          notify('导入完成', 'success')
          closeSettings()
        },
      })
    } catch (error) {
      notify(`导入失败：${String(error)}`, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="modal-backdrop" onClick={closeSettings} />
      <div className="settings-dialog" role="dialog" aria-label="设置">
        <header className="dialog-head">
          <h2>设置</h2>
          <button type="button" className="icon-btn" onClick={closeSettings} aria-label="关闭">
            ×
          </button>
        </header>

        <div className="dialog-body">
          <section className="settings-section">
            <h3>外观</h3>
            <div className="segmented wide">
              {THEMES.map((theme) => (
                <button
                  key={theme.value}
                  type="button"
                  className={ws.settings.theme === theme.value ? 'on' : ''}
                  onClick={() => setTheme(theme.value)}
                >
                  {theme.label}
                </button>
              ))}
            </div>
          </section>

          <section className="settings-section">
            <h3>数据文件</h3>
            <p className="muted small">
              所有项目、任务、标签都保存在这一个 JSON 文件里。复制它即可备份，换机时导入即可恢复。
            </p>
            <div className="path-row">
              <code className="data-path" title={dataPath}>
                {dataPath}
              </code>
              <button
                type="button"
                className="btn ghost"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(dataPath)
                    notify('路径已复制', 'success')
                  } catch {
                    notify('复制失败，请手动选择路径', 'error')
                  }
                }}
              >
                复制
              </button>
              <button
                type="button"
                className="btn ghost"
                disabled={!isTauri}
                onClick={() => void openDataDir()}
              >
                打开目录
              </button>
            </div>

            <div className="settings-actions">
              <button type="button" className="btn" onClick={() => void handleExport()}>
                导出备份
              </button>
              <button type="button" className="btn" disabled={busy} onClick={() => void handleImport()}>
                导入备份
              </button>
            </div>
          </section>

          <section className="settings-section">
            <h3>危险操作</h3>
            <p className="muted small">清空后会立即写盘，当前文件会被清空版本覆盖（上一版仍保留在 data.bak.json）。</p>
            <button
              type="button"
              className="btn danger"
              onClick={() =>
                askConfirm({
                  title: '清空全部数据？',
                  message: '所有项目、任务、标签都会被删除，且无法撤销。',
                  confirmText: '清空',
                  danger: true,
                  requireText: '清空',
                  onConfirm: () => {
                    clearAll()
                    notify('数据已清空', 'success')
                  },
                })
              }
            >
              清空全部数据
            </button>
          </section>

          <section className="settings-section about">
            <h3>关于</h3>
            <p className="muted small">Workbench 0.2.0 · 本地优先 · 不联网 · 无遥测</p>
            <p className="muted small">快捷键：Esc 关闭面板；Ctrl/⌘+S 保存任务；拖拽卡片改变状态与顺序。</p>
          </section>
        </div>
      </div>
    </>
  )
}
