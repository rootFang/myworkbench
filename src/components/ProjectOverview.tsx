import { format, isSameDay } from 'date-fns'
import { useMemo } from 'react'
import { PRIORITY_LABEL } from '../lib/constants'
import { dueInfo, fromISODate, todayISO } from '../lib/dates'
import { buildProjectOverview, currentWeekRange, type OverviewActivity, type OverviewRisk } from '../lib/overview'
import { useStore } from '../store/workspace'
import type { Priority, Task, ViewMode } from '../types'

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六']

function dateTitle(today: string): string {
  const date = fromISODate(today)
  return `${format(date, 'yyyy年M月d日')} 周${WEEKDAYS[date.getDay()]}`
}

function rangeTitle(start: string, end: string): string {
  return `${start.slice(5).replace('-', '/')}–${end.slice(5).replace('-', '/')}`
}

function activityTime(at: string): string {
  const date = new Date(at)
  if (isSameDay(date, new Date())) return `今天 ${format(date, 'HH:mm')}`
  return format(date, 'M/d HH:mm')
}

const RISK_ICON: Record<OverviewRisk['key'], string> = {
  overdueTasks: '!',
  lateMilestones: '◆',
  overdueIssues: '?',
  unscheduled: '▤',
}

const RISK_TONE: Record<OverviewRisk['key'], string> = {
  overdueTasks: 'red',
  lateMilestones: 'orange',
  overdueIssues: 'purple',
  unscheduled: 'blue',
}

const ACTIVITY_TONE: Record<OverviewActivity['kind'], string> = {
  task: 'green',
  milestone: 'orange',
  issue: 'blue',
}

function priorityClass(priority: Priority): string {
  return priority >= 3 ? 'high' : priority === 2 ? 'mid' : priority === 1 ? 'low' : 'none'
}

function viewLabel(view: ViewMode): string {
  switch (view) {
    case 'milestones':
      return '节点'
    case 'issues':
      return '问题'
    case 'calendar':
      return '日历'
    case 'overview':
      return '概览'
    default:
      return '列表'
  }
}

export function ProjectOverview({ projectId }: { projectId: string }) {
  const ws = useStore((s) => s.ws)
  const openDrawer = useStore((s) => s.openDrawer)
  const toggleComplete = useStore((s) => s.toggleComplete)
  const setProjectView = useStore((s) => s.setProjectView)
  const openReport = useStore((s) => s.openReport)

  const today = todayISO()
  const range = currentWeekRange(today)
  const overview = useMemo(() => buildProjectOverview(ws, projectId, today), [ws, projectId, today])
  const { kpi } = overview

  const focus = (task: Task) => openDrawer(task.id)
  const go = (view: ViewMode) => setProjectView(projectId, view)
  const openActivity = (activity: OverviewActivity) => {
    if (activity.taskId) openDrawer(activity.taskId)
    else if (activity.view) go(activity.view)
  }

  return (
    <div className="overview-view">
      <header className="overview-head">
        <div>
          <h2>项目概览</h2>
          <div className="overview-sub">
            <span>{dateTitle(today)}</span>
            <i />
            <span>本周 {rangeTitle(range.start, range.end)}</span>
          </div>
        </div>
        <div className="overview-head-actions">
          <span className="overview-range">本周 {rangeTitle(range.start, range.end)}</span>
          <button type="button" className="btn" onClick={openReport}>
            导出周报
          </button>
        </div>
      </header>

      <div className="overview-kpis">
        <div className="overview-kpi is-blue">
          <div className="overview-kpi-top">
            <span>未完成</span>
            <em>○</em>
          </div>
          <strong>{kpi.open}</strong>
          <div className="overview-kpi-foot">
            <span className={kpi.unscheduled > 0 ? 'is-danger' : ''}>{kpi.unscheduled} 条未排期</span>
            <span>共 {kpi.total} 条</span>
          </div>
        </div>
        <div className="overview-kpi is-orange">
          <div className="overview-kpi-top">
            <span>本周到期</span>
            <em>▦</em>
          </div>
          <strong>{kpi.dueThisWeek}</strong>
          <div className="overview-kpi-foot">
            <span>今天 {kpi.dueToday} 项</span>
            <span>{rangeTitle(range.start, range.end)}</span>
          </div>
        </div>
        <div className="overview-kpi is-red">
          <div className="overview-kpi-top">
            <span>逾期</span>
            <em>!</em>
          </div>
          <strong>{kpi.overdue}</strong>
          <div className="overview-kpi-foot">
            <span className={kpi.overdue > 0 ? 'is-danger' : ''}>
              {kpi.overdue > 0 ? '需要尽快处理' : '没有逾期'}
            </span>
            <span>任务</span>
          </div>
        </div>
        <div className="overview-kpi is-green">
          <div className="overview-kpi-top">
            <span>本周完成</span>
            <em>✓</em>
          </div>
          <strong>{kpi.completedThisWeek}</strong>
          <div className="overview-kpi-foot">
            <span className="is-success">完成率 {kpi.completionRate}%</span>
            <span>全部任务</span>
          </div>
        </div>
      </div>

      <div className="overview-grid">
        <div className="overview-col overview-col-main">
          <section className="overview-card overview-focus">
            <div className="overview-card-head">
              <div>
                <h3>本周重点</h3>
                <p>{overview.focusTasks.length} 项任务 · 按逾期和截止时间自动排序</p>
              </div>
              <button type="button" className="overview-link" onClick={() => go('list')}>
                查看全部 →
              </button>
            </div>
            <div className="overview-task-list">
              {overview.focusTasks.length === 0 && (
                <div className="overview-empty">这个项目没有未完成任务。</div>
              )}
              {overview.focusTasks.map(({ task, tone }) => {
                const due = dueInfo(task)
                return (
                  <div className="overview-task" key={task.id}>
                    <button
                      type="button"
                      className={`overview-check${task.completedAt ? ' is-done' : ''}`}
                      aria-label={task.completedAt ? '取消完成' : '标记完成'}
                      onClick={() => toggleComplete(task.id)}
                    />
                    <button type="button" className="overview-task-main" onClick={() => focus(task)}>
                      <span className="overview-task-title">{task.title}</span>
                      <span className="overview-task-meta">
                        <span>{ws.projects.find((p) => p.id === task.projectId)?.name ?? '项目'}</span>
                        <i />
                        <span className={`tone-${tone}`}>
                          {tone === 'late'
                            ? '已逾期'
                            : tone === 'today'
                              ? '今天到期'
                              : tone === 'week'
                                ? '本周到期'
                                : tone === 'undated'
                                  ? '未排期'
                                  : '待安排'}
                        </span>
                      </span>
                    </button>
                    <span className={`overview-priority ${priorityClass(task.priority)}`}>
                      {PRIORITY_LABEL[task.priority]}
                    </span>
                    <span className={`overview-due tone-${tone}`}>
                      {due?.text ?? '—'}
                    </span>
                  </div>
                )
              })}
            </div>
          </section>

          <section className="overview-card overview-milestones">
            <div className="overview-card-head">
              <div>
                <h3>关键节点</h3>
                <p>{overview.milestones.length} 个节点 · 按风险排序</p>
              </div>
              <button type="button" className="overview-link" onClick={() => go('milestones')}>
                查看全部 →
              </button>
            </div>
            <div className="overview-node-list">
              {overview.milestones.length === 0 && (
                <div className="overview-empty">还没有关键节点。</div>
              )}
              {overview.milestones.map(({ milestone, status }) => (
                <button
                  type="button"
                  className="overview-node"
                  key={milestone.id}
                  onClick={() => go('milestones')}
                >
                  <div className="overview-node-top">
                    <span>{milestone.title}</span>
                    <em>计划 {milestone.dueDate.slice(5).replace('-', '/')}</em>
                  </div>
                  <div className="overview-node-sub">
                    {milestone.deliverable || '未填写交付物'}
                  </div>
                  <div className="overview-bar">
                    <i
                      className={status.tone === 'late' ? 'is-danger' : status.tone === 'soon' ? 'is-warn' : ''}
                      style={{ width: `${Math.max(0, Math.min(100, milestone.progress))}%` }}
                    />
                  </div>
                  <div className="overview-node-foot">
                    <span className={status.tone === 'late' ? 'is-danger' : status.tone === 'soon' ? 'is-warn' : ''}>
                      {status.label}
                    </span>
                    <span>{milestone.progress}%</span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        </div>

        <div className="overview-col overview-col-side">
          <section className="overview-card overview-risks">
            <div className="overview-card-head">
              <div>
                <h3>风险提醒</h3>
                <p>{overview.risks.length} 项需要关注</p>
              </div>
            </div>
            <div className="overview-risk-list">
              {overview.risks.length === 0 && <div className="overview-empty">暂时没有风险项。</div>}
              {overview.risks.map((risk) => (
                <button
                  type="button"
                  className="overview-risk"
                  key={risk.key}
                  onClick={() => go(risk.view)}
                  title={`打开${viewLabel(risk.view)}`}
                >
                  <span className={`overview-risk-icon is-${RISK_TONE[risk.key]}`}>
                    {RISK_ICON[risk.key]}
                  </span>
                  <span className="overview-risk-main">
                    <span>{risk.title}</span>
                    <em>{risk.detail}</em>
                  </span>
                  <span className="overview-chev">›</span>
                </button>
              ))}
            </div>
          </section>

          <section className="overview-card overview-activity">
            <div className="overview-card-head">
              <div>
                <h3>项目动态</h3>
                <p>最近 30 天</p>
              </div>
            </div>
            <div className="overview-timeline">
              {overview.activities.length === 0 && (
                <div className="overview-empty">最近 7 天没有动态。</div>
              )}
              {overview.activities.map((activity) => (
                <button
                  type="button"
                  className={`overview-event is-${ACTIVITY_TONE[activity.kind]}`}
                  key={activity.id}
                  onClick={() => openActivity(activity)}
                >
                  <span className="overview-event-dot" />
                  <span className="overview-event-main">
                    <span>{activity.title}</span>
                    <em>
                      {activity.detail} · {activityTime(activity.at)}
                    </em>
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="overview-card overview-workload">
            <div className="overview-card-head">
              <h3>工作量分布</h3>
              <button type="button" className="overview-link" onClick={() => go('board')}>
                按列 →
              </button>
            </div>
            <div className="overview-loads">
              {overview.workload.map((row) => (
                <div className="overview-load" key={row.columnId}>
                  <span>{row.name}</span>
                  <i>
                    <b className={`is-${row.role}`} style={{ width: `${row.width}%` }} />
                  </i>
                  <em>{row.count}</em>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
