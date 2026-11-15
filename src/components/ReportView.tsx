import { save } from '@tauri-apps/plugin-dialog'
import { format } from 'date-fns'
import { useState } from 'react'
import {
  exportBytesTo,
  exportTextTo,
  getExportDir,
  isTauri,
  openDir,
} from '../lib/persistence'
import { weekRange, weeklyReport, type ReportMilestone } from '../lib/report'
import { weeklyReportMarkdown } from '../lib/weeklyMarkdown'
import { buildWeeklyWorkbook } from '../lib/weeklyXlsx'
import { useStore } from '../store/workspace'
import type { Task } from '../types'

function completedLabel(task: Task): string {
  if (!task.completedAt) return ''
  return format(new Date(task.completedAt), 'M月d日 HH:mm')
}

function md(iso: string): string {
  return iso.slice(5).replace('-', '/')
}

function badgeClass(row: ReportMilestone): string {
  switch (row.status.tone) {
    case 'done':
      return 'ok'
    case 'late':
      return 'danger'
    case 'soon':
      return 'warn'
    case 'doing':
      return 'info'
    default:
      return 'muted'
  }
}

function deltaText(row: ReportMilestone): string {
  if (row.doneThisWeek) return '✓ 本周完成'
  if (row.delta !== 0) return `${row.progress - row.delta}% → ${row.progress}%`
  return row.updated ? '已更新' : '本周未更新'
}

function deltaClass(row: ReportMilestone): string {
  if (row.doneThisWeek) return 'done'
  if (row.delta === 0) return 'flat'
  return ''
}

export function ReportView() {
  const ws = useStore((s) => s.ws)
  const notify = useStore((s) => s.notify)
  const openDrawer = useStore((s) => s.openDrawer)
  const [offset, setOffset] = useState(0)

  const range = weekRange(offset)
  const report = weeklyReport(ws, range)

  const resolveExportDir = async (): Promise<string> => {
    const custom = ws.settings.exportDir?.trim()
    if (custom) return custom
    return getExportDir()
  }

  const joinPath = (dir: string, name: string) =>
    `${dir}${dir.endsWith('\\') || dir.endsWith('/') ? '' : '\\'}${name}`

  const openExportFolder = async () => {
    try {
      await openDir(await resolveExportDir())
    } catch (error) {
      notify(`打开导出位置失败：${String(error)}`, 'error')
    }
  }

  const openContainingFolder = async (filePath: string) => {
    try {
      // 后端会把文件路径归一成父目录；这样即使走了 fallback，也打开实际文件所在目录。
      await openDir(filePath)
    } catch (error) {
      notify(`打开导出位置失败：${String(error)}`, 'error')
    }
  }

  const notifyExported = (path: string, fallback: boolean) => {
    notify(
      fallback ? `原位置没有写入权限，已改存到 ${path}` : `已导出到 ${path}`,
      'success',
      { label: '打开导出位置', onClick: () => void openContainingFolder(path) },
    )
  }

  const writeReport = async (format: 'xlsx' | 'md', target?: string) => {
    if (!isTauri) {
      notify('浏览器预览模式不支持导出文件', 'info')
      return
    }
    try {
      const name = `workbench-weekly-${range.start}.${format}`
      const path = target ?? joinPath(await resolveExportDir(), name)
      const result =
        format === 'xlsx'
          ? await exportBytesTo(path, buildWeeklyWorkbook(ws, range))
          : await exportTextTo(path, weeklyReportMarkdown(ws, range))
      notifyExported(result.path, result.fallback)
    } catch (error) {
      notify(`导出失败：${String(error)}`, 'error')
    }
  }

  const handleSaveAs = async () => {
    if (!isTauri) {
      notify('浏览器预览模式不支持导出文件', 'info')
      return
    }
    try {
      let defaultPath = `workbench-weekly-${range.start}.xlsx`
      try {
        defaultPath = joinPath(await resolveExportDir(), defaultPath)
      } catch {
        // 取不到导出目录就用文件名，让系统对话框自己选
      }
      const target = await save({
        defaultPath,
        filters: [
          { name: 'Excel 工作簿', extensions: ['xlsx'] },
          { name: 'Markdown', extensions: ['md'] },
        ],
      })
      if (!target) return
      await writeReport(target.toLowerCase().endsWith('.md') ? 'md' : 'xlsx', target)
    } catch (error) {
      notify(`导出失败：${String(error)}`, 'error')
    }
  }

  const handleOpenExportDir = async () => {
    if (!isTauri) {
      notify('浏览器预览模式不支持打开目录', 'info')
      return
    }
    await openExportFolder()
  }

  return (
    <div className="project-area">
      <header className="topbar">
        <div className="topbar-title">
          <h1>周报</h1>
          <span className="muted">按项目汇总每周的任务、关键节点与问题闭环</span>
        </div>
        <div className="topbar-actions">
          <button
            type="button"
            className="btn ghost"
            onClick={() => void writeReport('md')}
            title="导出带表格的 Markdown 文件到默认导出位置"
          >
            导出 Markdown
          </button>
          <button type="button" className="btn ghost" onClick={() => void handleSaveAs()}>
            另存为…
          </button>
          <button
            type="button"
            className="btn ghost"
            onClick={() => void handleOpenExportDir()}
            title="打开当前默认导出文件夹"
          >
            打开导出位置
          </button>
          <button
            type="button"
            className="btn primary"
            onClick={() => void writeReport('xlsx')}
            title="导出单 Sheet Excel 到默认导出位置"
          >
            导出 Excel
          </button>
        </div>
      </header>

      <div className="report-view">
        <div className="report-week">
          <button
            type="button"
            className="report-arrow"
            onClick={() => setOffset((value) => value - 1)}
            aria-label="上一周"
          >
            ‹
          </button>
          <div className="report-range">
            <strong>{range.label}</strong>
            <span>
              周一 {range.start.slice(5).replace('-', '/')} – 周日 {range.end.slice(5).replace('-', '/')}
            </span>
          </div>
          <button
            type="button"
            className="report-arrow"
            onClick={() => setOffset((value) => value + 1)}
            aria-label="下一周"
          >
            ›
          </button>
          {offset !== 0 && (
            <button type="button" className="btn ghost" onClick={() => setOffset(0)}>
              回到本周
            </button>
          )}
        </div>

        <div className="report-stats">
          <div className="stat-card">
            <strong>{report.total}</strong>
            <span>完成任务</span>
          </div>
          <div className="stat-card">
            <strong>{report.projectCount}</strong>
            <span>涉及项目</span>
          </div>
          <div className={`stat-card${report.lateMilestones > 0 ? ' alert' : ''}`}>
            <strong>{report.lateMilestones}</strong>
            <span>延期节点</span>
          </div>
          <div className="stat-card">
            <strong>{report.closedIssues}</strong>
            <span>本周闭环问题</span>
          </div>
        </div>

        {report.risks.length > 0 && (
          <section className="risk-board">
            <div className="risk-head">
              <span className="risk-mark">!</span>
              <strong>需关注</strong>
              <span className="muted">{report.risks.length} 个延期节点</span>
            </div>
            {report.risks.map((risk) => (
              <div key={risk.row.milestone.id} className="risk-row">
                <span className="risk-dot2" />
                <span className="risk-name">
                  {risk.project.name} · {risk.row.milestone.title}
                </span>
                <span className="risk-pct">{risk.row.progress}%</span>
                <span className="risk-due">计划 {md(risk.row.milestone.dueDate)}</span>
                <span className="badge danger">已延期 {risk.row.status.daysLate} 天</span>
              </div>
            ))}
          </section>
        )}

        {report.groups.length === 0 ? (
          <div className="empty-panel report-empty">
            这一周没有完成的任务，节点和遗留问题也没有进展。
          </div>
        ) : (
          <div className="report-groups">
            {report.groups.map((group) => (
              <section key={group.project.id} className="report-group">
                <header className="report-group-head">
                  <span className="proj-dot" style={{ background: group.project.color }} />
                  <h2>{group.project.name}</h2>
                  <span className="report-count">
                    {group.tasks.length > 0
                      ? `${group.tasks.length} 项完成`
                      : group.milestones.length > 0
                        ? `${group.milestones.length} 个节点`
                        : `${group.issues?.total ?? 0} 个问题`}
                  </span>
                </header>

                {group.milestones.length > 0 && (
                  <div className="report-block">
                    <div className="block-head">
                      <span className="block-title">关键节点</span>
                      <span className="block-count">{group.milestones.length}</span>
                    </div>
                    {group.milestones.map((row) => (
                      <div key={row.milestone.id} className="ms-row">
                        <div className="ms-row-main">
                          <div className="ms-row-title">
                            <h3>{row.milestone.title}</h3>
                          </div>
                          <p className="ms-row-sub">
                            {row.weekContent || '本周没有更新进展'}
                          </p>
                        </div>
                        <div className="ms-progress">
                          <div className="ms-bar">
                            <i
                              className={row.status.tone}
                              style={{ width: `${row.progress}%` }}
                            />
                          </div>
                          <span className="ms-pct">{row.progress}%</span>
                        </div>
                        <span className={`ms-delta ${deltaClass(row)}`}>{deltaText(row)}</span>
                        <div className="ms-end">
                          <span
                            className={`node-due${row.status.tone === 'late' ? ' is-late' : ''}`}
                          >
                            计划 {md(row.milestone.dueDate)}
                          </span>
                          <span className={`badge ${badgeClass(row)}`}>{row.status.label}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {group.issues && (
                  <div className="report-block">
                    <div className="block-head">
                      <span className="block-title">遗留问题</span>
                      <span className="block-count">{group.issues.total}</span>
                    </div>
                    <div className="report-issue-line">
                      <span className="issue-rate-bar">
                        <i style={{ width: `${Math.round(group.issues.rate * 100)}%` }} />
                      </span>
                      <span className="issue-rate">
                        闭环率 {Math.round(group.issues.rate * 100)}%
                      </span>
                      <span>已闭环 {group.issues.closed}</span>
                      <span>本周新增 {group.issues.createdInWeek}</span>
                      <span className="ok">本周闭环 {group.issues.closedInWeek}</span>
                      {group.issues.overdueOpen > 0 && (
                        <span className="late">逾期未闭环 {group.issues.overdueOpen}</span>
                      )}
                      <span className="muted">平均 {group.issues.avgDays} 天</span>
                    </div>
                  </div>
                )}

                {group.tasks.length > 0 && (
                  <div className="report-block">
                    <div className="block-head">
                      <span className="block-title">本周完成</span>
                      <span className="block-count">{group.tasks.length}</span>
                    </div>
                    <div className="report-rows">
                      {group.tasks.map((task) => {
                        const tags = ws.tags
                          .filter((tag) => task.tagIds.includes(tag.id))
                          .map((tag) => `#${tag.name}`)
                          .join(' ')
                        return (
                          <button
                            key={task.id}
                            type="button"
                            className="report-row"
                            onClick={() => openDrawer(task.id)}
                          >
                            <span className="report-time">{completedLabel(task)}</span>
                            <span className="report-task">
                              <span className="report-task-title">{task.title}</span>
                              {task.outcome.trim() && (
                                <span className="report-outcome">{task.outcome}</span>
                              )}
                            </span>
                            <span className="report-context">
                              {tags ||
                                (task.dueDate
                                  ? `截止 ${task.dueDate.slice(5).replace('-', '/')}`
                                  : '')}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
