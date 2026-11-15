import { format } from 'date-fns'
import { useEffect, useState } from 'react'
import { listDir, type DirEntryInfo, type DirListing } from '../lib/folders'
import { useStore } from '../store/workspace'

function parentOf(path: string): string | null {
  const normalized = path.replace(/[\\/]+$/, '')
  const index = Math.max(normalized.lastIndexOf('\\'), normalized.lastIndexOf('/'))
  if (index < 0) return null
  if (index === 2 && /^[A-Za-z]:$/.test(normalized.slice(0, 2))) {
    return `${normalized.slice(0, 2)}\\`
  }
  if (index === 0) return normalized.slice(0, 1)
  return normalized.slice(0, index)
}

function sizeLabel(entry: DirEntryInfo): string {
  if (entry.is_dir) return '文件夹'
  if (entry.size < 1024) return `${entry.size} B`
  if (entry.size < 1024 * 1024) return `${(entry.size / 1024).toFixed(1)} KB`
  if (entry.size < 1024 * 1024 * 1024) return `${(entry.size / 1024 / 1024).toFixed(1)} MB`
  return `${(entry.size / 1024 / 1024 / 1024).toFixed(2)} GB`
}

function FolderPanel({ initialPath, note }: { initialPath: string; note?: string }) {
  const close = useStore((s) => s.closeFolderView)
  const notify = useStore((s) => s.notify)
  const [path, setPath] = useState(initialPath)
  const [listing, setListing] = useState<DirListing | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError('')
    void listDir(path)
      .then((next) => {
        if (!alive) return
        setListing(next)
      })
      .catch((reason: unknown) => {
        if (!alive) return
        setListing(null)
        setError(String(reason))
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [path, reload])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [close])

  const currentPath = listing?.path ?? path
  const up = parentOf(currentPath)

  const copyPath = async () => {
    try {
      await navigator.clipboard.writeText(currentPath)
      notify('路径已复制', 'success')
    } catch {
      notify('复制失败，请手动选中路径', 'error')
    }
  }

  return (
    <div className="modal-backdrop folder-backdrop" onMouseDown={close}>
      <div
        className="settings-dialog folder-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="文件位置"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="dialog-head">
          <div>
            <h2>文件位置</h2>
            <p className="folder-note">
              {note ?? '系统资源管理器不可用，已用内置文件列表显示这个目录。'}
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={close} aria-label="关闭">
            ×
          </button>
        </header>

        <div className="folder-toolbar">
          <button
            type="button"
            className="btn ghost"
            disabled={!up}
            onClick={() => up && setPath(up)}
          >
            ↑ 上一层
          </button>
          <button type="button" className="btn ghost" onClick={() => setReload((value) => value + 1)}>
            刷新
          </button>
          <button type="button" className="btn ghost" onClick={() => void copyPath()}>
            复制路径
          </button>
        </div>

        <code className="folder-path" title={currentPath}>
          {currentPath}
        </code>

        <div className="folder-list">
          {loading && <div className="folder-empty">正在读取…</div>}
          {!loading && error && (
            <div className="folder-empty">
              <strong>无法读取这个目录</strong>
              <span>{error}</span>
            </div>
          )}
          {!loading && !error && listing?.entries.length === 0 && (
            <div className="folder-empty">这个目录是空的。</div>
          )}
          {!loading &&
            !error &&
            listing?.entries.map((entry) =>
              entry.is_dir ? (
                <button
                  key={entry.path}
                  type="button"
                  className="folder-row folder-dir"
                  onClick={() => setPath(entry.path)}
                  title="打开这个文件夹"
                >
                  <span className="folder-icon" aria-hidden>
                    📁
                  </span>
                  <span className="folder-name">{entry.name}</span>
                  <span className="folder-meta">{sizeLabel(entry)}</span>
                  <span className="folder-meta">
                    {entry.modified ? format(new Date(entry.modified), 'M/d HH:mm') : '—'}
                  </span>
                </button>
              ) : (
                <div key={entry.path} className="folder-row" title={entry.path}>
                  <span className="folder-icon" aria-hidden>
                    📄
                  </span>
                  <span className="folder-name">{entry.name}</span>
                  <span className="folder-meta">{sizeLabel(entry)}</span>
                  <span className="folder-meta">
                    {entry.modified ? format(new Date(entry.modified), 'M/d HH:mm') : '—'}
                  </span>
                </div>
              ),
            )}
        </div>

        <footer className="folder-foot">
          <span>{listing ? `${listing.entries.length} 项` : ''}</span>
          <span>点击文件夹可继续进入</span>
        </footer>
      </div>
    </div>
  )
}

export function FolderBrowser() {
  const view = useStore((s) => s.folderView)
  if (!view) return null
  return <FolderPanel key={`${view.path}|${view.note ?? ''}`} initialPath={view.path} note={view.note} />
}
