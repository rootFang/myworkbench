import { format } from 'date-fns'
import type { Workspace } from '../types'
import { toISODate, todayISO } from './dates'
import { ISSUE_PRIORITY_LABEL, ISSUE_STATUS_LABEL } from './issues'
import type { WeekRange } from './report'
import { buildWeeklyReportData, dateLabel, issueReportTitle, type WeeklyMilestoneRow, type WeeklyNextRow } from './weeklyData'
import {
  buildXlsxGrid,
  XLSX_STYLE as S,
  type GridCell,
  type GridSheet,
} from './xlsx'

const COLS = 8

function cell(value: string | number, style: number = S.bodyBorder, span = 1): GridCell {
  return { value, style, span }
}

function nodeStatusCell(row: WeeklyMilestoneRow['row']): GridCell {
  if (row.doneThisWeek) return cell('🟢 本周完成', S.green, 2)
  switch (row.status.tone) {
    case 'done':
      return cell(
        row.status.lateCompleted ? `🟢 已完成（逾期 ${row.status.daysLate} 天）` : '🟢 已完成',
        S.green,
        2,
      )
    case 'late':
      return cell(`🔴 已延期 ${row.status.daysLate} 天`, S.red, 2)
    case 'soon':
      return cell(`🟠 ${row.status.label}`, S.orange, 2)
    case 'doing':
      return cell('🔵 进行中', S.blue, 2)
    default:
      return cell('⚪ 未开始', S.gray, 2)
  }
}

function nextStatusCell(row: WeeklyNextRow): GridCell {
  if (row.tone === 'late') return cell(`🔴 ${row.statusLabel}`, S.red, 2)
  if (row.tone === 'soon') return cell(`🟠 ${row.statusLabel}`, S.orange, 2)
  if (row.tone === 'idle') return cell('⚪ 未开始', S.gray, 2)
  return cell('🔵 进行中', S.blue, 2)
}

function issueStatusCell(status: keyof typeof ISSUE_STATUS_LABEL): GridCell {
  const label = ISSUE_STATUS_LABEL[status]
  if (status === 'closed') return cell(`🟢 ${label}`, S.green)
  if (status === 'doing') return cell(`🔵 ${label}`, S.blue)
  return cell(`⚪ ${label}`, S.gray)
}

/**
 * 周报单 Sheet Excel：四章上下排列，合并单元格做章节表头。
 */
export function buildWeeklyWorkbook(ws: Workspace, range: WeekRange, today = todayISO()): Uint8Array {
  const data = buildWeeklyReportData(ws, range, today)
  const grid: (GridCell | null)[][] = []
  const heights: number[] = []

  const add = (cells: GridCell[], height: number) => {
    grid.push(cells)
    heights.push(height)
  }
  const blank = (height: number) => add([{ value: '', style: S.normal, span: COLS }], height)
  const section = (title: string) => add([{ value: title, style: S.section, span: COLS }], 26)
  const subhead = (title: string) => add([{ value: title, style: S.subhead, span: COLS }], 20)
  const tableHead = (labels: string[]) =>
    add(labels.map((label) => ({ value: label, style: S.tableHead })), 22)
  const tableHeadSpans = (specs: { label: string; span: number }[]) =>
    add(
      specs.map((item) => ({ value: item.label, style: S.tableHead, span: item.span })),
      22,
    )

  add([{ value: `${range.label} 周报`, style: S.title, span: COLS }], 38)
  add(
    [
      {
        value: `本周完成 ${data.totalTasks} 项任务，涉及 ${data.projectCount} 个项目；${data.lateMilestones} 个关键节点延期，本周闭环 ${data.closedIssuesThisWeek} 个问题，下周需推进 ${data.next.length} 个关键节点。`,
        style: S.summary,
        span: COLS,
      },
    ],
    24,
  )
  add(
    [
      cell(`完成任务  ${data.totalTasks}`, S.metric, 2),
      cell(`涉及项目  ${data.projectCount}`, S.metric, 1),
      cell(`延期节点  ${data.lateMilestones}`, S.metric, 2),
      cell(`本周闭环  ${data.closedIssuesThisWeek}`, S.metric, 3),
    ],
    28,
  )
  blank(6)

  section('一、本周完成工作')
  tableHeadSpans([
    { label: '项目', span: 1 },
    { label: '完成时间', span: 1 },
    { label: '任务', span: 1 },
    { label: '成果', span: 5 },
  ])
  for (const { project, task } of data.tasks) {
    add(
      [
        cell(project.name),
        cell(task.completedAt ? format(new Date(task.completedAt), 'M/d HH:mm') : '—'),
        cell(task.title),
        cell(task.outcome.trim() || '—', S.bodyBorder, 5),
      ],
      26,
    )
  }
  blank(6)

  section('二、关键进展')
  tableHeadSpans([
    { label: '项目', span: 1 },
    { label: '节点', span: 1 },
    { label: '交付物', span: 1 },
    { label: '当前进度', span: 1 },
    { label: '本周变化', span: 1 },
    { label: '计划完成', span: 1 },
    { label: '状态', span: 2 },
  ])
  for (const { project, row } of data.milestones) {
    add(
      [
        cell(project.name),
        cell(row.milestone.title),
        cell(row.milestone.deliverable.trim() || '—'),
        cell(`${row.progress}%`, S.progress),
        cell(row.delta === 0 ? '—' : `${row.progress - row.delta}% → ${row.progress}%`, S.delta),
        cell(dateLabel(row.milestone.dueDate)),
        nodeStatusCell(row),
      ],
      28,
    )
  }

  const detailRows = data.milestones.flatMap(({ project, row }) =>
    row.weekUpdates.map((update) => ({ project, row, update })),
  )
  subhead('详细进展')
  tableHeadSpans([
    { label: '项目', span: 1 },
    { label: '节点', span: 1 },
    { label: '进展', span: 3 },
    { label: '日期', span: 1 },
    { label: '进度', span: 2 },
  ])
  for (const { project, row, update } of detailRows) {
    add(
      [
        cell(project.name),
        cell(row.milestone.title),
        cell(update.content || '—', S.bodyBorder, 3),
        cell(dateLabel(toISODate(new Date(update.at)))),
        cell(`${update.progress}%`, S.progress, 2),
      ],
      22,
    )
  }
  blank(6)

  section('三、遗留问题')
  subhead('进展总结')
  tableHeadSpans([
    { label: '问题总数', span: 2 },
    { label: '已闭环', span: 1 },
    { label: '未闭环', span: 1 },
    { label: '逾期未闭环', span: 1 },
    { label: '闭环率', span: 1 },
    { label: '平均闭环', span: 2 },
  ])
  add(
    [
      cell(String(data.issues.total), S.metric, 2),
      cell(String(data.issues.closed), S.metric),
      cell(String(data.issues.open), S.metric),
      cell(String(data.issues.overdueOpen), S.metric),
      cell(`${data.issues.rate}%`, S.metric),
      cell(`${data.issues.avgDays} 天`, S.metric, 2),
    ],
    24,
  )

  subhead('本周闭环')
  tableHeadSpans([
    { label: '项目', span: 1 },
    { label: '问题', span: 2 },
    { label: '责任人', span: 1 },
    { label: '闭环日期', span: 1 },
    { label: '处理结果', span: 3 },
  ])
  for (const row of data.issues.closedRows) {
    add(
      [
        cell(row.project.name),
        cell(issueReportTitle(row.issue), S.bodyBorder, 2),
        cell(row.issue.owner || '未指定'),
        cell(dateLabel(row.closedDay)),
        cell(row.resolution.trim() || '—', S.bodyBorder, 3),
      ],
      28,
    )
  }

  subhead('未闭环问题')
  tableHead(['项目', '问题', '最新进展', '责任人', '优先级', '闭环情况', '计划完成', '达成'])
  for (const row of data.issues.openRows) {
    add(
      [
        cell(row.project.name),
        cell(issueReportTitle(row.issue)),
        cell(row.note || '暂无进展'),
        cell(row.issue.owner || '未指定'),
        cell(ISSUE_PRIORITY_LABEL[row.issue.priority]),
        issueStatusCell(row.status),
        cell(dateLabel(row.issue.dueDate)),
        cell(
          row.lateDays > 0 ? '🔴 逾期' : '🟢 正常',
          row.lateDays > 0 ? S.red : S.green,
        ),
      ],
      30,
    )
  }
  blank(6)

  section('四、下一步计划')
  tableHeadSpans([
    { label: '项目', span: 1 },
    { label: '节点', span: 1 },
    { label: '交付物', span: 1 },
    { label: '计划完成', span: 1 },
    { label: '当前进度', span: 1 },
    { label: '还差', span: 1 },
    { label: '状态', span: 2 },
  ])
  for (const row of data.next) {
    add(
      [
        cell(row.project.name),
        cell(row.milestone.title),
        cell(row.milestone.deliverable.trim() || '—'),
        cell(dateLabel(row.milestone.dueDate)),
        cell(`${row.progress}%`, S.progress),
        cell(`${100 - row.progress}%`, S.numBorder),
        nextStatusCell(row),
      ],
      28,
    )
  }
  add(
    [
      {
        value: `由 Workbench 生成 · ${new Date().toLocaleString('zh-CN', { hour12: false })} · 单 Sheet 周报`,
        style: S.footer,
        span: COLS,
      },
    ],
    18,
  )

  const sheet: GridSheet = {
    name: '周报',
    grid,
    widths: [14, 26, 40, 14, 14, 12, 12, 18],
    rowHeights: heights,
  }
  return buildXlsxGrid([sheet])
}
