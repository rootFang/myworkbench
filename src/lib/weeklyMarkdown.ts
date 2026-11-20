import { format } from 'date-fns'
import { ISSUE_PRIORITY_LABEL, ISSUE_STATUS_LABEL } from './issues'
import { dateLabel, buildWeeklyReportData, issueReportTitle, type WeeklyMilestoneRow, type WeeklyNextRow } from './weeklyData'
import { toISODate, todayISO } from './dates'
import type { WeekRange } from './report'
import type { IssueStatus, Workspace } from '../types'

type Align = 'left' | 'center' | 'right'

function escapeCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  return String(value)
    .replace(/\r?\n/g, '<br>')
    .replace(/\|/g, '\\|')
    .trim()
}

function table(headers: string[], rows: (string | number | null | undefined)[][], aligns: Align[] = []): string {
  const alignRow = headers.map((_, index) => {
    const align = aligns[index] ?? 'left'
    if (align === 'right') return '---:'
    // 飞书 Markdown 导入对 :---: 居中对齐支持不完整，会把表格拆成
    // “表头一行 + 数据行变成普通段落”。这里统一降级为无对齐。
    return '---'
  })
  const lines = [
    `| ${headers.join(' | ')} |`,
    `| ${alignRow.join(' | ')} |`,
    ...rows.map((row) => `| ${row.map(escapeCell).join(' | ')} |`),
  ]
  return lines.join('\n')
}

function nodeStatus(row: WeeklyMilestoneRow['row']): string {
  if (row.doneThisWeek) return '🟢 本周完成'
  switch (row.status.tone) {
    case 'done':
      return row.status.lateCompleted
        ? `🟢 已完成（逾期 ${row.status.daysLate} 天）`
        : '🟢 已完成'
    case 'late':
      return `🔴 已延期 ${row.status.daysLate} 天`
    case 'soon':
      return `🟠 ${row.status.label}`
    case 'doing':
      return '🔵 进行中'
    default:
      return '⚪ 未开始'
  }
}

function nextStatus(row: WeeklyNextRow): string {
  if (row.tone === 'late') return `🔴 ${row.statusLabel}`
  if (row.tone === 'soon') return `🟠 ${row.statusLabel}`
  if (row.tone === 'idle') return '⚪ 未开始'
  return '🔵 进行中'
}

function progressText(row: WeeklyMilestoneRow['row']): string {
  if (row.delta === 0) return `${row.progress}%`
  return `${row.progress - row.delta}% → ${row.progress}%`
}

function issueStatusEmoji(status: IssueStatus): string {
  switch (status) {
    case 'closed':
      return '🟢'
    case 'doing':
      return '🔵'
    default:
      return '⚪'
  }
}

/**
 * 生成周报 Markdown：四章、尽量用表格，可直接保存为 .md 或导入飞书文档。
 */
export function weeklyReportMarkdown(
  ws: Workspace,
  range: WeekRange,
  today = todayISO(),
): string {
  const data = buildWeeklyReportData(ws, range, today)
  const lines: string[] = []
  const parts = [
    `本周完成 **${data.totalTasks}** 项任务`,
    `涉及 **${data.projectCount}** 个项目`,
    `**${data.lateMilestones}** 个关键节点延期`,
    `本周闭环 **${data.closedIssuesThisWeek}** 个问题`,
    `下周需推进 **${data.next.length}** 个关键节点`,
  ]

  lines.push(`# ${range.label} 周报`)
  lines.push('')
  lines.push(`${parts.join('；')}。`)
  lines.push('')
  lines.push(
    table(
      ['完成任务', '涉及项目', '延期节点', '本周闭环'],
      [[`**${data.totalTasks}**`, `**${data.projectCount}**`, `**${data.lateMilestones}**`, `**${data.closedIssuesThisWeek}**`]],
      ['center', 'center', 'center', 'center'],
    ),
  )
  lines.push('')

  lines.push('## 一、本周完成工作')
  lines.push('')
  if (data.tasks.length === 0) {
    lines.push('本周没有已完成的任务。')
  } else {
    lines.push(
      table(
        ['项目', '完成时间', '任务', '成果'],
        data.tasks.map(({ project, task }) => [
          project.name,
          task.completedAt ? format(new Date(task.completedAt), 'M/d HH:mm') : '',
          task.title,
          task.outcome.trim() || '—',
        ]),
      ),
    )
  }
  lines.push('')

  lines.push('## 二、关键进展')
  lines.push('')
  lines.push('### 关键节点')
  lines.push('')
  if (data.milestones.length === 0) {
    lines.push('本周没有关键节点进展。')
  } else {
    lines.push(
      table(
        ['项目', '节点', '交付物', '当前进度', '本周变化', '计划完成', '状态'],
        data.milestones.map(({ project, row }) => [
          project.name,
          row.milestone.title,
          row.milestone.deliverable.trim() || '—',
          `${row.progress}%`,
          progressText(row),
          dateLabel(row.milestone.dueDate),
          nodeStatus(row),
        ]),
        ['left', 'left', 'left', 'right', 'right', 'left', 'left'],
      ),
    )

    const detailRows = data.milestones.flatMap(({ project, row }) =>
      row.weekUpdates.map((update) => [
        project.name,
        row.milestone.title,
        dateLabel(toISODate(new Date(update.at))),
        `${update.progress}%`,
        update.content || '（未填写内容）',
      ]),
    )
    lines.push('')
    lines.push('### 详细进展')
    lines.push('')
    if (detailRows.length === 0) {
      lines.push('本周没有更新进展。')
    } else {
      lines.push(
        table(
          ['项目', '节点', '日期', '进度', '进展'],
          detailRows,
          ['left', 'left', 'left', 'right', 'left'],
        ),
      )
    }
  }
  lines.push('')

  lines.push('## 三、遗留问题')
  lines.push('')
  if (data.issues.total === 0) {
    lines.push('本周没有遗留问题记录。')
  } else {
    lines.push('### 进展总结')
    lines.push('')
    lines.push(
      table(
        ['问题总数', '已闭环', '未闭环', '逾期未闭环', '闭环率', '平均闭环'],
        [[
          data.issues.total,
          data.issues.closed,
          data.issues.open,
          data.issues.overdueOpen,
          `${data.issues.rate}%`,
          `${data.issues.avgDays} 天`,
        ]],
        ['center', 'center', 'center', 'center', 'center', 'center'],
      ),
    )
    lines.push('')
    lines.push('### 本周闭环')
    lines.push('')
    if (data.issues.closedRows.length === 0) {
      lines.push('本周没有闭环问题。')
    } else {
      lines.push(
        table(
          ['项目', '问题', '责任人', '闭环日期'],
          data.issues.closedRows.map((row) => [
            row.project.name,
            issueReportTitle(row.issue),
            row.issue.owner || '未指定',
            dateLabel(row.closedDay),
          ]),
        ),
      )
    }
    lines.push('')
    lines.push('### 未闭环问题')
    lines.push('')
    if (data.issues.openRows.length === 0) {
      lines.push('没有未闭环问题。')
    } else {
      lines.push(
        table(
          ['项目', '问题', '责任人', '优先级', '闭环情况', '计划完成', '达成', '最新进展'],
          data.issues.openRows.map((row) => [
            row.project.name,
            issueReportTitle(row.issue),
            row.issue.owner || '未指定',
            ISSUE_PRIORITY_LABEL[row.issue.priority],
            `${issueStatusEmoji(row.status)} ${ISSUE_STATUS_LABEL[row.status]}`,
            dateLabel(row.issue.dueDate),
            `${row.lateDays > 0 ? '🔴' : '🟢'} ${row.lateDays > 0 ? '逾期' : '正常'}`,
            row.note || '暂无进展',
          ]),
        ),
      )
    }
  }
  lines.push('')

  lines.push('## 四、下一步计划')
  lines.push('')
  if (data.next.length === 0) {
    lines.push('下周没有计划到期的未完成节点。')
  } else {
    lines.push(
      table(
        ['项目', '节点', '交付物', '计划完成', '当前进度', '还差', '状态'],
        data.next.map((row) => [
          row.project.name,
          row.milestone.title,
          row.milestone.deliverable.trim() || '—',
          dateLabel(row.milestone.dueDate),
          `${row.progress}%`,
          `${100 - row.progress}%`,
          nextStatus(row),
        ]),
        ['left', 'left', 'left', 'left', 'right', 'right', 'left'],
      ),
    )
  }

  lines.push('')
  lines.push(`由 Workbench 生成 · ${format(new Date(), 'yyyy-MM-dd HH:mm')}`)

  return lines.join('\n')
}
