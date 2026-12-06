import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { useEffect } from 'react'
import { BoardView } from './components/BoardView'
import { CalendarView } from './components/CalendarView'
import { CommandPalette } from './components/CommandPalette'
import { ConfirmDialog } from './components/ConfirmDialog'
import { FolderBrowser } from './components/FolderBrowser'
import { IssuesView } from './components/IssuesView'
import { ProjectListView, SmartListView } from './components/ListView'
import { MilestoneView } from './components/MilestoneView'
import { ProjectOverview } from './components/ProjectOverview'
import { ReportView } from './components/ReportView'
import { SettingsDialog } from './components/SettingsDialog'
import { Sidebar } from './components/Sidebar'
import { TaskDrawer } from './components/TaskDrawer'
import { TimesheetView } from './components/TimesheetView'
import { Toaster } from './components/Toaster'
import { Topbar } from './components/Topbar'
import { SMART_LABEL } from './lib/constants'
import { todayISO } from './lib/dates'
import { flush, isTauri } from './lib/persistence'
import { smartCount } from './lib/selectors'
import { useStore } from './store/workspace'
import type { Project, SmartView } from './types'

function SmartHeader({ view }: { view: SmartView }) {
  const count = useStore((s) => smartCount(s.ws, view))
  const openSearch = useStore((s) => s.openSearch)
  return (
    <header className="topbar">
      <div className="topbar-title">
        <h1>{SMART_LABEL[view]}</h1>
        <span className="muted">{count} 条</span>
      </div>
      <div className="topbar-actions">
        <button
          type="button"
          className="icon-btn topbar-search"
          onClick={openSearch}
          title="全局搜索（Ctrl+K）"
          aria-label="全局搜索"
        >
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <circle cx="8.7" cy="8.7" r="5.2" />
            <path d="m12.6 12.6 4 4" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </header>
  )
}

function ProjectArea({ project }: { project: Project }) {
  return (
    <div className="project-area">
      <Topbar project={project} />
      {project.view === 'overview' && <ProjectOverview projectId={project.id} />}
      {project.view === 'board' && <BoardView projectId={project.id} />}
      {project.view === 'list' && <ProjectListView projectId={project.id} />}
      {project.view === 'calendar' && <CalendarView projectId={project.id} />}
      {project.view === 'milestones' && <MilestoneView key={project.id} projectId={project.id} />}
      {project.view === 'issues' && <IssuesView key={project.id} projectId={project.id} />}
    </div>
  )
}

function EmptyWorkspace() {
  const addProject = useStore((s) => s.addProject)
  return (
    <div className="empty-workspace">
      <div className="empty-glyph" aria-hidden>
        <i />
        <i />
        <i />
      </div>
      <h2>从一个项目开始</h2>
      <p>项目就是一块看板。新建后，你可以拖拽卡片在「待办 / 进行中 / 已完成」之间流转。</p>
      <button type="button" className="btn primary" onClick={addProject}>
        + 新建项目
      </button>
    </div>
  )
}

export default function App() {
  const hydrated = useStore((s) => s.hydrated)
  const ws = useStore((s) => s.ws)
  const activeSmart = useStore((s) => s.activeSmart)
  const activeModule = useStore((s) => s.activeModule)
  const activeProjectId = useStore((s) => s.activeProjectId)
  const settingsOpen = useStore((s) => s.settingsOpen)
  const confirmOpen = useStore((s) => Boolean(s.confirm))
  const hydrate = useStore((s) => s.hydrate)
  const syncRecurrence = useStore((s) => s.syncRecurrence)
  const syncStartedTasks = useStore((s) => s.syncStartedTasks)
  const closeSettings = useStore((s) => s.closeSettings)
  const closeConfirm = useStore((s) => s.closeConfirm)

  useEffect(() => {
    void hydrate()
  }, [hydrate])

  // 跨天/重新聚焦时补周期任务；每 20 秒检查一次到点开始的任务
  useEffect(() => {
    let current = todayISO()
    const tick = () => {
      const next = todayISO()
      if (next !== current) {
        current = next
        syncRecurrence()
      }
      syncStartedTasks()
    }
    const timer = window.setInterval(tick, 20_000)
    const onFocus = () => {
      syncRecurrence()
      syncStartedTasks()
    }
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [syncRecurrence, syncStartedTasks])

  // 主题：跟随系统时监听系统变化，并同步 Windows 原生标题栏
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const theme = ws.settings.theme
      const dark = theme === 'dark' || (theme === 'system' && media.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      if (isTauri) {
        void getCurrentWindow()
          .setTheme(theme === 'system' ? null : dark ? 'dark' : 'light')
          .catch(() => {
            // 旧版 WebView2 或权限未开通时忽略，标题栏保持系统默认
          })
      }
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [ws.settings.theme])

  // Esc 关闭弹层；任务抽屉自己处理 Esc（有未保存修改时会先确认）
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (confirmOpen) closeConfirm()
      else if (settingsOpen) closeSettings()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [confirmOpen, settingsOpen, closeConfirm, closeSettings])

  // 关窗前把防抖中的写入落盘，然后销毁窗口
  useEffect(() => {
    if (!isTauri) return
    let disposed = false
    let unlisten: (() => void) | undefined
    void listen('wb://flush', () => {
      void (async () => {
        try {
          await flush()
        } catch {
          // 写盘失败也允许关闭，数据已在 .bak 中
        }
        try {
          await getCurrentWindow().destroy()
        } catch {
          // 权限缺失时由 Rust 侧兜底销毁
        }
      })()
    }).then((fn) => {
      if (disposed) fn()
      else unlisten = fn
    })
    return () => {
      disposed = true
      unlisten?.()
    }
  }, [])

  const project = ws.projects.find((p) => p.id === activeProjectId) ?? null

  return (
    <div className="app">
      <Sidebar />
      <main className="main">
        {!hydrated ? (
          <div className="splash">正在读取本地数据…</div>
        ) : activeModule === 'timesheet' ? (
          <TimesheetView />
        ) : activeModule === 'report' ? (
          <ReportView />
        ) : activeSmart ? (
          <div className="project-area">
            <SmartHeader view={activeSmart} />
            <SmartListView view={activeSmart} />
          </div>
        ) : project ? (
          <ProjectArea project={project} />
        ) : (
          <EmptyWorkspace />
        )}
      </main>

      <TaskDrawer />
      <CommandPalette />
      {settingsOpen && <SettingsDialog />}
      <ConfirmDialog />
      <FolderBrowser />
      <Toaster />
    </div>
  )
}
