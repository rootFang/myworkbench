import { save } from '@tauri-apps/plugin-dialog'
import { format } from 'date-fns'
import { useState } from 'react'
import { exportTextTo, isTauri } from '../lib/persistence'
import { weekRange, weeklyReport, weeklyReportCSV } from '../lib/report'
import { useStore } from '../store/workspace'
import type { Task } from '../types'

function completedLabel(task: Task): string {
  if (!task.completedAt) return ''
  return format(new Date(task.completedAt), 'M月d日 HH:mm')
}

export function ReportView() {
  const ws = useStore((s) => s.ws)
  const notify = useStore((s) => s.notify)
  const openDrawer = useStore((s) => s.openDrawer)
  const [offset, setOffset] = useState(0)

  const range = weekRange(offset)
  const report = weeklyReport(ws, range)

  const handleExport = async () => {
    if (!isTauri) {
      notify('浏览器预览模式不支持导出文件', 'info')
      return
    }
    try {
      const target = await save({
        defaultPath: `workbench-weekly-${range.start}.csv`,
        filters: [{ name: 'CSV 表格', extensions: ['csv'] }],
      })
      if (!target) return
      const saved = await exportTextTo(target, weeklyReportCSV(ws, range))
      notify(`周报已导出到 ${saved}`, 'success')
    } catch (error) {
      notify(`导出失败：${String(error)}`, 'error')
    }
  }

  return (
    <div className="project-area">
      <header className="topbar">
        <div className="topbar-title">
          <h1>周报</h1>
          <span className="muted">按项目汇总每周完成的任务</span>
        </div>
        <div className="topbar-actions">
          <button type="button" className="btn primary" onClick={() => void handleExport()}>
            导出 CSV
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
          <div className="stat-card">
            <strong>{report.dailyAverage.toFixed(1)}</strong>
            <span>日均完成</span>
          </div>
        </div>

        {report.total === 0 ? (
          <div className="empty-panel report-empty">
            这一周还没有完成的任务。去勾选几条，再回来看看。
          </div>
        ) : (
          <div className="report-groups">
            {report.groups.map((group) => (
              <section key={group.project.id} className="report-group">
                <header className="report-group-head">
                  <span className="proj-dot" style={{ background: group.project.color }} />
                  <h2>{group.project.name}</h2>
                  <span className="report-count">{group.tasks.length} 项</span>
                </header>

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
                          {tags || (task.dueDate ? `截止 ${task.dueDate.slice(5).replace('-', '/')}` : '')}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
