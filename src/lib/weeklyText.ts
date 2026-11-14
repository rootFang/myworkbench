import type { Issue, Milestone, Project, Workspace } from '../types'
import { addDaysISO, diffDays, toISODate, todayISO } from './dates'
import {
  ISSUE_PRIORITY_LABEL,
  ISSUE_STATUS_LABEL,
  issueClosedAsOf,
  issueClosedDayAsOf,
  issueCreatedDay,
  issueNoteAsOf,
  issueStatusAsOf,
} from './issues'
import { completedAsOf, createdDay, progressAsOf } from './milestones'
import { sortByOrder } from './order'
import { weeklyReport, type WeekRange } from './report'

function md(iso: string): string {
  return iso.slice(5).replace('-', '/')
}

function projectName(ws: Workspace, projectId: string): string {
  return ws.projects.find((project) => project.id === projectId)?.name ?? '未命名项目'
}

function issuePlanText(issue: Issue, reference: string): string {
  if (issue.dueDate < reference) {
    return `计划 ${md(issue.dueDate)}（已逾期 ${diffDays(reference, issue.dueDate)} 天）`
  }
  return `计划 ${md(issue.dueDate)}（还剩 ${diffDays(issue.dueDate, reference)} 天）`
}

interface NextMilestone {
  project: Project
  milestone: Milestone
  progress: number
  overdueDays: number
  daysLeft: number
}

/**
 * 生成可复制到飞书的周报纯文本。
 * 固定四章：本周完成工作 / 关键进展 / 遗留问题 / 下一步计划。
 */
export function weeklyReportText(
  ws: Workspace,
  range: WeekRange,
  today = todayISO(),
): string {
  const report = weeklyReport(ws, range, today)
  const reference = report.reference
  const lines: string[] = []

  const issues = ws.issues.filter((issue) => issueCreatedDay(issue) <= reference)
  const closedIssues = issues.filter((issue) => issueClosedAsOf(issue, reference))
  const openIssues = issues.filter((issue) => !issueClosedAsOf(issue, reference))
  const createdInWeek = issues.filter(
    (issue) => issueCreatedDay(issue) >= range.start && issueCreatedDay(issue) <= range.end,
  )
  const closedInWeek = issues.filter((issue) => {
    if (!issueClosedAsOf(issue, reference)) return false
    const day = issueClosedDayAsOf(issue, reference)
    return Boolean(day && day >= range.start && day <= range.end)
  })
  const overdueOpen = openIssues.filter((issue) => issue.dueDate < reference)
  const rate = issues.length ? Math.round((closedIssues.length / issues.length) * 100) : 0
  const avgDays = closedIssues.length
    ? Math.round(
        closedIssues.reduce((sum, issue) => {
          const day = issueClosedDayAsOf(issue, reference)
          return sum + (day ? Math.max(0, diffDays(day, issueCreatedDay(issue))) : 0)
        }, 0) / closedIssues.length,
      )
    : 0

  const nextStart = addDaysISO(range.end, 1)
  const nextEnd = addDaysISO(range.end, 7)
  const nextMilestones: NextMilestone[] = []
  for (const project of sortByOrder(ws.projects)) {
    for (const milestone of ws.milestones) {
      if (milestone.projectId !== project.id) continue
      if (createdDay(milestone) > reference) continue
      if (completedAsOf(milestone, reference)) continue
      const progress = progressAsOf(milestone, reference)
      if (progress >= 100) continue
      const overdue = milestone.dueDate < reference
      const dueNextWeek = milestone.dueDate >= nextStart && milestone.dueDate <= nextEnd
      if (!overdue && !dueNextWeek) continue
      nextMilestones.push({
        project,
        milestone,
        progress,
        overdueDays: overdue ? diffDays(reference, milestone.dueDate) : 0,
        daysLeft: overdue ? 0 : diffDays(milestone.dueDate, reference),
      })
    }
  }

  const highlights = [
    `本周完成 ${report.total} 项任务`,
    `涉及 ${report.projectCount} 个项目`,
  ]
  nextMilestones.sort((a, b) => a.milestone.dueDate.localeCompare(b.milestone.dueDate))
  if (report.lateMilestones > 0) highlights.push(`${report.lateMilestones} 个关键节点延期`)
  if (closedInWeek.length > 0) highlights.push(`本周闭环 ${closedInWeek.length} 个问题`)
  if (nextMilestones.length > 0) highlights.push(`下周需推进 ${nextMilestones.length} 个关键节点`)
  lines.push(`${range.label} 周报`)
  lines.push(`${highlights.join('，')}。`)
  lines.push('')

  lines.push('一、本周完成工作')
  const taskGroups = report.groups.filter((group) => group.tasks.length > 0)
  if (taskGroups.length === 0) {
    lines.push('本周没有已完成的任务。')
  } else {
    for (const group of taskGroups) {
      lines.push(`【${group.project.name}】`)
      for (const task of group.tasks) {
        lines.push(`· ${task.title}`)
        if (task.outcome.trim()) lines.push(`  成果：${task.outcome.trim()}`)
      }
    }
  }
  lines.push('')

  lines.push('二、关键进展')
  const milestoneGroups = report.groups.filter((group) => group.milestones.length > 0)
  if (milestoneGroups.length === 0) {
    lines.push('本周没有关键节点进展。')
  } else {
    for (const group of milestoneGroups) {
      lines.push(`【${group.project.name}】`)
      for (const row of group.milestones) {
        lines.push(`· ${row.milestone.title}`)
        if (row.milestone.deliverable.trim()) {
          lines.push(`  交付物：${row.milestone.deliverable.trim()}`)
        }
        const start = row.progress - row.delta
        const progressText =
          row.delta !== 0
            ? `进度：${start}% → ${row.progress}%（本周 ${
                row.delta > 0 ? `+${row.delta}` : row.delta
              }%）`
            : `进度：${row.progress}%`
        lines.push(`  ${progressText}；状态：${row.status.label}`)
        if (row.weekUpdates.length > 0) {
          lines.push('  本周进展：')
          for (const update of row.weekUpdates) {
            lines.push(
              `    ${md(toISODate(new Date(update.at)))} ${update.progress}% ${
                update.content || '（未填写内容）'
              }`,
            )
          }
        } else {
          lines.push('  本周进展：本周没有更新进展。')
        }
      }
    }
  }
  lines.push('')

  lines.push('三、遗留问题')
  if (issues.length === 0) {
    lines.push('本周没有遗留问题记录。')
  } else {
    lines.push(
      `进展总结：共 ${issues.length} 个，已闭环 ${closedIssues.length} 个（${rate}%）；本周新增 ${createdInWeek.length} 个、本周闭环 ${closedInWeek.length} 个；逾期未闭环 ${overdueOpen.length} 个；平均闭环 ${avgDays} 天。`,
    )
    if (closedInWeek.length > 0) {
      lines.push('本周闭环：')
      for (const issue of closedInWeek) {
        const day = issueClosedDayAsOf(issue, reference)
        lines.push(
          `· ${projectName(ws, issue.projectId)} · ${issue.description}${
            day ? `（${md(day)}）` : ''
          }`,
        )
      }
    }
    lines.push('未闭环问题：')
    if (openIssues.length === 0) {
      lines.push('没有未闭环问题。')
    } else {
      const openGroups = sortByOrder(ws.projects)
        .map((project) => ({
          project,
          issues: openIssues
            .filter((issue) => issue.projectId === project.id)
            .sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
        }))
        .filter((group) => group.issues.length > 0)
      for (const group of openGroups) {
        lines.push(`【${group.project.name}】`)
        for (const issue of group.issues) {
          const status = ISSUE_STATUS_LABEL[issueStatusAsOf(issue, reference)]
          lines.push(`· ${issue.description}`)
          lines.push(
            `  责任人：${issue.owner || '未指定'} · 优先级：${
              ISSUE_PRIORITY_LABEL[issue.priority]
            } · ${status} · ${issuePlanText(issue, reference)}`,
          )
          lines.push(`  最新进展：${issueNoteAsOf(issue, reference) || '暂无进展'}`)
        }
      }
    }
  }
  lines.push('')

  lines.push('四、下一步计划')
  if (nextMilestones.length === 0) {
    lines.push('下周没有计划到期的未完成节点。')
  } else {
    const nextGroups = sortByOrder(ws.projects)
      .map((project) => ({
        project,
        rows: nextMilestones.filter((row) => row.project.id === project.id),
      }))
      .filter((group) => group.rows.length > 0)
    for (const group of nextGroups) {
      lines.push(`【${group.project.name}】`)
      for (const row of group.rows) {
        lines.push(`· ${row.milestone.title}`)
        if (row.milestone.deliverable.trim()) {
          lines.push(`  交付物：${row.milestone.deliverable.trim()}`)
        }
        const timing =
          row.overdueDays > 0
            ? `计划 ${md(row.milestone.dueDate)}（已延期 ${row.overdueDays} 天）`
            : `计划 ${md(row.milestone.dueDate)}（还剩 ${row.daysLeft} 天）`
        lines.push(`  ${timing}，当前 ${row.progress}%，还差 ${100 - row.progress}%`)
      }
    }
  }

  return lines.join('\n').trim()
}
