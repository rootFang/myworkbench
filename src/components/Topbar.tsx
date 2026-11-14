import { VIEW_LABEL } from '../lib/constants'
import { projectOpenCount, sortedColumns } from '../lib/selectors'
import { useStore } from '../store/workspace'
import type { Project, ViewMode } from '../types'

const VIEWS: ViewMode[] = ['board', 'list', 'calendar']

const THEME_ICON = { system: '◐', light: '☀', dark: '☾' } as const
const THEME_TITLE = { system: '跟随系统', light: '亮色', dark: '暗色' } as const

export function Topbar({ project }: { project: Project }) {
  const ws = useStore((s) => s.ws)
  const setProjectView = useStore((s) => s.setProjectView)
  const openComposer = useStore((s) => s.openComposer)
  const setTheme = useStore((s) => s.setTheme)

  const columns = sortedColumns(ws, project.id)
  const firstColumn = columns.find((c) => !c.isDone) ?? columns[0]
  const openCount = projectOpenCount(ws, project.id)
  const theme = ws.settings.theme

  const createTask = () => {
    if (!firstColumn) return
    // 新建表单在列里，列表/日历视图先切回看板
    if (project.view !== 'board') setProjectView(project.id, 'board')
    openComposer(firstColumn.id)
  }

  const cycleTheme = () => {
    setTheme(theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system')
  }

  return (
    <header className="topbar">
      <div className="topbar-title">
        <span className="proj-dot" style={{ background: project.color }} />
        <h1>{project.name}</h1>
        <span className="muted">{openCount} 条未完成</span>
      </div>

      <div className="segmented" role="tablist" aria-label="视图切换">
        {VIEWS.map((view) => (
          <button
            key={view}
            type="button"
            role="tab"
            aria-selected={project.view === view}
            className={project.view === view ? 'on' : ''}
            onClick={() => setProjectView(project.id, view)}
          >
            {VIEW_LABEL[view]}
          </button>
        ))}
      </div>

      <div className="topbar-actions">
        <button type="button" className="btn primary" onClick={createTask} disabled={!firstColumn}>
          + 新建任务
        </button>
        <button
          type="button"
          className="icon-btn theme-toggle"
          onClick={cycleTheme}
          title={`主题：${THEME_TITLE[theme]}`}
        >
          {THEME_ICON[theme]}
        </button>
      </div>
    </header>
  )
}
