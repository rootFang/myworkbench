import { VIEW_LABEL } from '../lib/constants'
import { projectOpenCount, sortedColumns } from '../lib/selectors'
import { useStore } from '../store/workspace'
import type { Project, ViewMode } from '../types'

const VIEWS: ViewMode[] = ['overview', 'board', 'list', 'calendar', 'milestones', 'issues']

const THEME_ICON = { system: '◐', light: '☀', dark: '☾' } as const
const THEME_TITLE = { system: '跟随系统', light: '亮色', dark: '暗色' } as const

export function Topbar({ project }: { project: Project }) {
  const ws = useStore((s) => s.ws)
  const setProjectView = useStore((s) => s.setProjectView)
  const openComposer = useStore((s) => s.openComposer)
  const openMilestoneComposer = useStore((s) => s.openMilestoneComposer)
  const openIssueComposer = useStore((s) => s.openIssueComposer)
  const setTheme = useStore((s) => s.setTheme)
  const openSearch = useStore((s) => s.openSearch)

  const columns = sortedColumns(ws, project.id)
  const firstColumn = columns.find((c) => !c.isDone) ?? columns[0]
  const openCount = projectOpenCount(ws, project.id)
  const theme = ws.settings.theme

  const create = () => {
    if (project.view === 'milestones') {
      openMilestoneComposer(project.id)
      return
    }
    if (project.view === 'issues') {
      openIssueComposer(project.id)
      return
    }
    if (!firstColumn) return
    // 统一用右侧新建任务抽屉；列表/日历视图先切回看板，保持落点可见
    if (project.view !== 'board') setProjectView(project.id, 'board')
    openComposer(firstColumn.id)
  }

  const createLabel =
    project.view === 'milestones'
      ? '+ 新建节点'
      : project.view === 'issues'
        ? '+ 记录问题'
        : '+ 新建任务'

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
        <button
          type="button"
          className="btn primary"
          onClick={create}
          disabled={project.view !== 'milestones' && project.view !== 'issues' && !firstColumn}
        >
          {createLabel}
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
