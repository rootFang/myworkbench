import { useEffect, useMemo, useRef, useState } from 'react'
import { VIEW_LABEL } from '../lib/constants'
import { searchWorkspace, type SearchHit, type SearchKind } from '../lib/search'
import { sortedColumns } from '../lib/selectors'
import { useStore } from '../store/workspace'
import type { SmartView, Theme, ViewMode } from '../types'

type Filter = 'all' | SearchKind | 'command'

interface CommandItem {
  id: string
  title: string
  subtitle: string
  keywords: string
  run: () => void
}

interface VisibleItem {
  key: string
  hit?: SearchHit
  command?: CommandItem
}

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'task', label: '任务' },
  { key: 'milestone', label: '节点' },
  { key: 'issue', label: '问题' },
  { key: 'command', label: '命令' },
]

const KIND_LABEL: Record<SearchKind, string> = {
  task: '任务',
  milestone: '节点',
  issue: '问题',
}

const KIND_GLYPH: Record<SearchKind, string> = {
  task: '✓',
  milestone: '◆',
  issue: '?',
}

const SMART_COMMANDS: { view: SmartView; label: string }[] = [
  { view: 'inbox', label: '收件箱' },
  { view: 'today', label: '今天' },
  { view: 'upcoming', label: '最近 7 天' },
  { view: 'done', label: '已完成' },
  { view: 'archived', label: '已归档' },
]

const THEME_LABEL: Record<Theme, string> = {
  system: '跟随系统',
  light: '亮色',
  dark: '暗色',
}

function nextTheme(theme: Theme): Theme {
  return theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system'
}

function Highlight({ text, query }: { text: string; query: string }) {
  const needle = query.trim()
  if (!needle) return <>{text}</>
  const index = text.toLowerCase().indexOf(needle.toLowerCase())
  if (index < 0) return <>{text}</>
  return (
    <>
      {text.slice(0, index)}
      <mark>{text.slice(index, index + needle.length)}</mark>
      {text.slice(index + needle.length)}
    </>
  )
}

function KindIcon({ kind }: { kind: SearchKind | 'command' }) {
  if (kind === 'command') return <span className="command-glyph">⌘</span>
  return <span className="command-glyph">{KIND_GLYPH[kind]}</span>
}

export function CommandPalette() {
  const ws = useStore((s) => s.ws)
  const open = useStore((s) => s.searchOpen)
  const closeSearch = useStore((s) => s.closeSearch)
  const toggleSearch = useStore((s) => s.toggleSearch)
  const activeProjectId = useStore((s) => s.activeProjectId)
  const activeSmart = useStore((s) => s.activeSmart)
  const activeModule = useStore((s) => s.activeModule)
  const setActiveProject = useStore((s) => s.setActiveProject)
  const setProjectView = useStore((s) => s.setProjectView)
  const setSmartView = useStore((s) => s.setSmartView)
  const openDrawer = useStore((s) => s.openDrawer)
  const openComposer = useStore((s) => s.openComposer)
  const openReport = useStore((s) => s.openReport)
  const openTimesheet = useStore((s) => s.openTimesheet)
  const openSettings = useStore((s) => s.openSettings)
  const setTheme = useStore((s) => s.setTheme)

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [selected, setSelected] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const projectId = activeProjectId ?? ws.projects[0]?.id ?? null
  const project = projectId ? ws.projects.find((item) => item.id === projectId) : null
  const columns = projectId ? sortedColumns(ws, projectId) : []
  const firstColumn = columns.find((column) => !column.isDone) ?? columns[0]
  const projectName = project?.name ?? '当前项目'

  const commands = useMemo<CommandItem[]>(() => {
    const list: CommandItem[] = []
    const close = () => closeSearch()

    if (projectId) {
      list.push({
        id: 'new-task',
        title: '新建任务',
        subtitle: `${projectName} · 打开任务创建窗口`,
        keywords: `新建 创建 添加 任务 ${projectName}`,
        run: () => {
          close()
          if (!firstColumn) return
          setActiveProject(projectId)
          if (project?.view !== 'board') setProjectView(projectId, 'board')
          openComposer(firstColumn.id)
        },
      })
    }

    for (const item of SMART_COMMANDS) {
      list.push({
        id: `smart-${item.view}`,
        title: `打开${item.label}`,
        subtitle: '智能视图',
        keywords: `打开 跳到 ${item.label} 智能视图`,
        run: () => {
          close()
          setSmartView(item.view)
        },
      })
    }

    if (projectId) {
      const views: ViewMode[] = ['overview', 'board', 'list', 'calendar', 'milestones', 'issues']
      for (const view of views) {
        list.push({
          id: `view-${view}`,
          title: `打开${projectName}${VIEW_LABEL[view]}`,
          subtitle: '项目视图',
          keywords: `打开 跳到 ${projectName} ${VIEW_LABEL[view]} 项目视图`,
          run: () => {
            close()
            setActiveProject(projectId)
            setProjectView(projectId, view)
          },
        })
      }
    }

    list.push(
      {
        id: 'report',
        title: '打开周报',
        subtitle: '按周汇总任务、节点和问题',
        keywords: '打开 周报 报告 汇总',
        run: () => {
          close()
          openReport()
        },
      },
      {
        id: 'timesheet',
        title: '打开工时',
        subtitle: '打卡、工时汇总与加班',
        keywords: '打开 工时 打卡 考勤',
        run: () => {
          close()
          openTimesheet()
        },
      },
      {
        id: 'theme',
        title: `切换主题：${THEME_LABEL[ws.settings.theme]}`,
        subtitle: `切换到「${THEME_LABEL[nextTheme(ws.settings.theme)]}」`,
        keywords: '主题 切换 深色 暗色 浅色 亮色 系统',
        run: () => {
          close()
          setTheme(nextTheme(ws.settings.theme))
        },
      },
      {
        id: 'settings',
        title: '打开设置',
        subtitle: '主题、导出位置、数据与关于',
        keywords: '打开 设置 偏好 配置',
        run: () => {
          close()
          openSettings()
        },
      },
    )

    return list
  }, [
    projectId,
    projectName,
    project?.view,
    firstColumn,
    closeSearch,
    setProjectView,
    openComposer,
    setSmartView,
    setActiveProject,
    openReport,
    openTimesheet,
    openSettings,
    setTheme,
    ws.settings.theme,
  ])

  const search = useMemo(() => searchWorkspace(ws, query, 5), [ws, query])
  const needle = query.trim().toLowerCase()
  const commandHits = useMemo(() => {
    if (filter === 'task' || filter === 'milestone' || filter === 'issue') return []
    return commands
      .filter((command) => {
        if (!needle) return true
        return `${command.title} ${command.subtitle} ${command.keywords}`.toLowerCase().includes(needle)
      })
      .slice(0, 8)
  }, [commands, filter, needle])

  const showTasks = filter === 'all' || filter === 'task'
  const showMilestones = filter === 'all' || filter === 'milestone'
  const showIssues = filter === 'all' || filter === 'issue'
  const showCommands = filter === 'all' || filter === 'command'

  const groups = [
    { key: 'task' as const, label: '任务', items: showTasks ? search.tasks : [], count: search.counts.task },
    {
      key: 'milestone' as const,
      label: '节点',
      items: showMilestones ? search.milestones : [],
      count: search.counts.milestone,
    },
    {
      key: 'issue' as const,
      label: '问题',
      items: showIssues ? search.issues : [],
      count: search.counts.issue,
    },
  ].filter((group) => group.items.length > 0)

  const visible: VisibleItem[] = [
    ...groups.flatMap((group) =>
      group.items.map((hit) => ({ key: `hit-${hit.kind}-${hit.id}`, hit })),
    ),
    ...(showCommands
      ? commandHits.map((command) => ({ key: `cmd-${command.id}`, command }))
      : []),
  ]

  const counts: Record<Filter, number> = {
    all: search.counts.task + search.counts.milestone + search.counts.issue + commandHits.length,
    task: search.counts.task,
    milestone: search.counts.milestone,
    issue: search.counts.issue,
    command: commandHits.length,
  }

  useEffect(() => {
    if (!open) return
    setQuery('')
    setFilter('all')
    setSelected(0)
    window.setTimeout(() => inputRef.current?.focus(), 0)
  }, [open])

  useEffect(() => {
    setSelected(0)
  }, [query, filter])

  useEffect(() => {
    if (!open) return
    const node = listRef.current?.querySelector('.command-row.is-active')
    node?.scrollIntoView({ block: 'nearest' })
  }, [selected, open])

  useEffect(() => {
    const onGlobalKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        toggleSearch()
      }
    }
    window.addEventListener('keydown', onGlobalKey)
    return () => window.removeEventListener('keydown', onGlobalKey)
  }, [toggleSearch])

  useEffect(() => {
    if (!open) return
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeSearch()
      }
    }
    window.addEventListener('keydown', onEscape)
    return () => window.removeEventListener('keydown', onEscape)
  }, [open, closeSearch])

  const activate = (item: VisibleItem) => {
    if (item.command) {
      item.command.run()
      return
    }
    const hit = item.hit
    if (!hit) return
    closeSearch()
    if (hit.kind === 'task') {
      if (hit.projectId !== activeProjectId) setActiveProject(hit.projectId)
      openDrawer(hit.id)
      return
    }
    if (hit.kind === 'milestone') {
      setActiveProject(hit.projectId)
      setProjectView(hit.projectId, 'milestones')
      return
    }
    setActiveProject(hit.projectId)
    setProjectView(hit.projectId, 'issues')
  }

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setSelected((current) => (visible.length ? (current + 1) % visible.length : 0))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setSelected((current) => (visible.length ? (current - 1 + visible.length) % visible.length : 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const item = visible[selected]
      if (item) activate(item)
    } else if (event.key === 'Tab') {
      event.preventDefault()
      const index = FILTERS.findIndex((item) => item.key === filter)
      const next = FILTERS[(index + (event.shiftKey ? -1 : 1) + FILTERS.length) % FILTERS.length]
      setFilter(next.key)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      closeSearch()
    }
  }

  if (!open) return null

  const indexed = ws.tasks.length + ws.milestones.length + ws.issues.length
  const context = activeSmart
    ? '智能视图'
    : activeModule === 'report'
      ? '周报'
      : activeModule === 'timesheet'
        ? '工时'
        : projectName

  return (
    <div
      className="command-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closeSearch()
      }}
    >
      <div className="command-panel" role="dialog" aria-modal="true" aria-label="全局搜索和命令">
        <div className="command-search">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden>
            <circle cx="10.8" cy="10.8" r="6.4" stroke="currentColor" strokeWidth="1.8" />
            <path d="M15.6 15.6 20 20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="搜索任务、节点、问题，或输入命令…"
            aria-label="搜索任务、节点、问题或命令"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-results"
            aria-activedescendant={visible[selected] ? `command-${visible[selected].key}` : undefined}
          />
          <kbd>Esc</kbd>
        </div>

        <div className="command-filters">
          {FILTERS.map((item) => (
            <button
              key={item.key}
              type="button"
              className={filter === item.key ? 'is-on' : ''}
              onClick={() => {
                setFilter(item.key)
                inputRef.current?.focus()
              }}
            >
              {item.label}
              <span>{counts[item.key]}</span>
            </button>
          ))}
          <span className="command-scope">{context}</span>
        </div>

        <div className="command-results" id="command-results" role="listbox" ref={listRef}>
          {groups.map((group) => (
            <div key={group.key} className="command-group">
              <div className="command-group-label">
                <span>{group.label}</span>
                <i />
                <em>{group.count}</em>
              </div>
              {group.items.map((hit) => {
                const key = `hit-${hit.kind}-${hit.id}`
                const index = visible.findIndex((item) => item.key === key)
                return (
                  <div
                    id={`command-${key}`}
                    key={key}
                    role="option"
                    aria-selected={index === selected}
                    className={`command-row${index === selected ? ' is-active' : ''}`}
                    onMouseEnter={() => setSelected(index)}
                    onMouseDown={(event) => {
                      event.preventDefault()
                      activate({ key, hit })
                    }}
                  >
                    <span className={`command-kind is-${hit.kind}`}>
                      <KindIcon kind={hit.kind} />
                    </span>
                    <span className="command-main">
                      <span className="command-title">
                        <Highlight text={hit.title} query={query} />
                      </span>
                      <span className="command-sub">
                        <span>{hit.meta}</span>
                        <i />
                        <span>{hit.detail}</span>
                      </span>
                    </span>
                    <span className="command-right">
                      <span>{KIND_LABEL[hit.kind]}</span>
                      <kbd>↵</kbd>
                    </span>
                  </div>
                )
              })}
            </div>
          ))}

          {showCommands && commandHits.length > 0 && (
            <div className="command-group">
              <div className="command-group-label">
                <span>命令</span>
                <i />
                <em>{commandHits.length}</em>
              </div>
              {commandHits.map((command) => {
                const key = `cmd-${command.id}`
                const index = visible.findIndex((item) => item.key === key)
                return (
                  <div
                    id={`command-${key}`}
                    key={key}
                    role="option"
                    aria-selected={index === selected}
                    className={`command-row${index === selected ? ' is-active' : ''}`}
                    onMouseEnter={() => setSelected(index)}
                    onMouseDown={(event) => {
                      event.preventDefault()
                      activate({ key, command })
                    }}
                  >
                    <span className="command-kind is-command">
                      <KindIcon kind="command" />
                    </span>
                    <span className="command-main">
                      <span className="command-title">
                        <Highlight text={command.title} query={query} />
                      </span>
                      <span className="command-sub">
                        <span>{command.subtitle}</span>
                      </span>
                    </span>
                    <span className="command-right">
                      <span>命令</span>
                      <kbd>↵</kbd>
                    </span>
                  </div>
                )
              })}
            </div>
          )}

          {visible.length === 0 && (
            <div className="command-empty">
              {needle ? `没有找到「${query.trim()}」相关记录` : '输入关键词搜索任务、节点、问题，或直接执行命令'}
            </div>
          )}
        </div>

        <div className="command-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
          <span><kbd>↵</kbd> 打开</span>
          <span><kbd>Tab</kbd> 切换分类</span>
          <span className="command-index">已索引 {indexed} 条记录</span>
        </div>
      </div>
    </div>
  )
}
