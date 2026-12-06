import { useState } from 'react'
import { PROJECT_COLORS, SMART_ICON, SMART_LABEL } from '../lib/constants'
import { projectOpenCount, projectRiskCount, projectTotalCount, smartCount } from '../lib/selectors'
import { useStore } from '../store/workspace'
import type { SmartView } from '../types'

const SMART_ORDER: SmartView[] = ['inbox', 'today', 'upcoming', 'done', 'archived']

export function Sidebar() {
  const ws = useStore((s) => s.ws)
  const activeSmart = useStore((s) => s.activeSmart)
  const activeProjectId = useStore((s) => s.activeProjectId)
  const activeModule = useStore((s) => s.activeModule)
  const setSmartView = useStore((s) => s.setSmartView)
  const openTimesheet = useStore((s) => s.openTimesheet)
  const openReport = useStore((s) => s.openReport)
  const setActiveProject = useStore((s) => s.setActiveProject)
  const addProject = useStore((s) => s.addProject)
  const renameProject = useStore((s) => s.renameProject)
  const setProjectColor = useStore((s) => s.setProjectColor)
  const deleteProject = useStore((s) => s.deleteProject)
  const openSettings = useStore((s) => s.openSettings)
  const toggleSidebar = useStore((s) => s.toggleSidebar)
  const askConfirm = useStore((s) => s.askConfirm)

  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')

  const collapsed = ws.settings.sidebarCollapsed
  const projects = [...ws.projects].sort((a, b) => a.order - b.order)

  const startRename = (id: string, name: string) => {
    setEditingId(id)
    setDraft(name)
    setMenuFor(null)
  }

  const commitRename = () => {
    if (editingId) renameProject(editingId, draft)
    setEditingId(null)
  }

  return (
    <aside className={`sidebar${collapsed ? ' is-collapsed' : ''}`}>
      <div className="brand" onClick={() => collapsed && toggleSidebar()}>
        <img className="brand-mark" src="/icon.png" alt="" aria-hidden />
        {!collapsed && <span className="brand-name">Workbench</span>}
        <button
          type="button"
          className="icon-btn brand-toggle"
          onClick={toggleSidebar}
          title={collapsed ? '展开侧栏' : '折叠侧栏'}
        >
          {collapsed ? '»' : '«'}
        </button>
      </div>

      <nav className="side-nav">
        <div className="side-group">
          {SMART_ORDER.map((view) => {
            const count = smartCount(ws, view)
            return (
              <button
                key={view}
                type="button"
                className={`side-item${activeSmart === view ? ' active' : ''}`}
                onClick={() => setSmartView(view)}
                title={SMART_LABEL[view]}
              >
                <span className="side-icon">{SMART_ICON[view]}</span>
                {!collapsed && <span className="side-label">{SMART_LABEL[view]}</span>}
                {!collapsed && count > 0 && <span className="side-count">{count}</span>}
              </button>
            )
          })}

          <div className="side-divider" />

          <button
            type="button"
            className={`side-item${activeModule === 'timesheet' ? ' active' : ''}`}
            onClick={openTimesheet}
            title="工时"
          >
            <span className="side-icon">⏱</span>
            {!collapsed && <span className="side-label">工时</span>}
          </button>

          <button
            type="button"
            className={`side-item${activeModule === 'report' ? ' active' : ''}`}
            onClick={openReport}
            title="周报"
          >
            <span className="side-icon">📊</span>
            {!collapsed && <span className="side-label">周报</span>}
          </button>
        </div>

        <div className="side-group">
          <div className="side-title">
            {!collapsed && <span>项目</span>}
            <button type="button" className="icon-btn" onClick={addProject} title="新建项目">
              +
            </button>
          </div>

          {projects.map((project) => {
            const active = !activeSmart && !activeModule && activeProjectId === project.id
            const risk = projectRiskCount(ws, project.id)
            return (
              <div
                key={project.id}
                className={`side-item project${active ? ' active' : ''}`}
                onClick={() => setActiveProject(project.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') setActiveProject(project.id)
                }}
              >
                <span className="proj-dot" style={{ background: project.color }} />
                {editingId === project.id ? (
                  <input
                    className="side-rename"
                    autoFocus
                    value={draft}
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) => setDraft(event.target.value)}
                    onBlur={commitRename}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') commitRename()
                      if (event.key === 'Escape') setEditingId(null)
                    }}
                  />
                ) : (
                  <span className="side-label">{project.name}</span>
                )}
                {!collapsed && risk > 0 && (
                  <span className="risk-dot" title={`${risk} 项需要关注`} aria-label="有延期项" />
                )}
                {!collapsed && <span className="side-count">{projectOpenCount(ws, project.id)}</span>}
                {!collapsed && (
                  <button
                    type="button"
                    className="icon-btn side-more"
                    aria-label="项目菜单"
                    onClick={(event) => {
                      event.stopPropagation()
                      setMenuFor((current) => (current === project.id ? null : project.id))
                    }}
                  >
                    ⋯
                  </button>
                )}

                {menuFor === project.id && !collapsed && (
                  <>
                    <div className="menu-backdrop" onClick={() => setMenuFor(null)} />
                    <div className="menu side-menu" onClick={(event) => event.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => startRename(project.id, project.name)}
                      >
                        重命名
                      </button>
                      <div className="menu-label">颜色</div>
                      <div className="swatches">
                        {PROJECT_COLORS.map((color) => (
                          <button
                            key={color}
                            type="button"
                            className={`swatch${project.color === color ? ' on' : ''}`}
                            style={{ background: color }}
                            aria-label={`颜色 ${color}`}
                            onClick={() => {
                              setProjectColor(project.id, color)
                              setMenuFor(null)
                            }}
                          />
                        ))}
                      </div>
                      <button
                        type="button"
                        className="danger"
                        onClick={() => {
                          setMenuFor(null)
                          askConfirm({
                            title: '删除项目？',
                            message: `「${project.name}」及其中 ${projectTotalCount(ws, project.id)} 条任务都会被删除，无法恢复。`,
                            confirmText: '删除项目',
                            danger: true,
                            onConfirm: () => deleteProject(project.id),
                          })
                        }}
                      >
                        删除项目
                      </button>
                    </div>
                  </>
                )}
              </div>
            )
          })}

          {!collapsed && projects.length === 0 && (
            <div className="side-empty">还没有项目，点上方 + 新建</div>
          )}
        </div>
      </nav>

      <footer className="side-foot">
        <button type="button" className="side-item" onClick={openSettings} title="设置">
          <span className="side-icon">⚙</span>
          {!collapsed && <span className="side-label">设置</span>}
        </button>
      </footer>
    </aside>
  )
}
