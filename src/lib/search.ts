import type { Workspace } from '../types'
import { dueInfo } from './dates'
import { ISSUE_STATUS_LABEL } from './issues'
import { milestoneStatus } from './milestones'

export type SearchKind = 'task' | 'milestone' | 'issue'

export interface SearchHit {
  kind: SearchKind
  id: string
  projectId: string
  title: string
  meta: string
  detail: string
  updatedAt: string
  taskId?: string
}

export interface SearchResults {
  tasks: SearchHit[]
  milestones: SearchHit[]
  issues: SearchHit[]
  counts: Record<SearchKind, number>
}

function score(title: string, haystack: string, query: string): number {
  const titleLower = title.toLowerCase()
  if (titleLower.startsWith(query)) return 0
  if (titleLower.includes(query)) return 1
  if (haystack.toLowerCase().includes(query)) return 2
  return -1
}

/**
 * 全局搜索的纯函数部分：任务、节点、问题各取前 limit 条，
 * 返回用于展示的标题/副标题，以及未截断的总数。
 */
export function searchWorkspace(ws: Workspace, rawQuery: string, limit = 6): SearchResults {
  const query = rawQuery.trim().toLowerCase()
  const empty: SearchResults = {
    tasks: [],
    milestones: [],
    issues: [],
    counts: { task: 0, milestone: 0, issue: 0 },
  }
  if (!query) return empty

  const projects = new Map(ws.projects.map((project) => [project.id, project.name]))
  const tags = new Map(ws.tags.map((tag) => [tag.id, tag.name]))

  const tasks = ws.tasks
    .filter((task) => !task.archivedAt)
    .map((task) => {
      const project = projects.get(task.projectId) ?? '未知项目'
      const due = dueInfo(task)
      const status = task.completedAt
        ? '已完成'
        : due?.tone === 'overdue'
          ? '已逾期'
          : task.startedAt
            ? '进行中'
            : due?.text ?? '未排期'
      return {
        hit: {
          kind: 'task' as const,
          id: task.id,
          projectId: task.projectId,
          title: task.title,
          meta: `${project} · ${status}`,
          detail:
            task.notes ||
            task.outcome ||
            (task.dueDate ? `截止 ${task.dueDate.slice(5).replace('-', '/')}` : '没有日期'),
          updatedAt: task.updatedAt,
          taskId: task.id,
        },
        score: score(
          task.title,
          [
            task.title,
            task.notes,
            task.outcome,
            project,
            ...task.tagIds.map((id) => tags.get(id) ?? ''),
          ].join(' '),
          query,
        ),
      }
    })
    .filter((item) => item.score >= 0)
    .sort((a, b) => a.score - b.score || b.hit.updatedAt.localeCompare(a.hit.updatedAt))

  const milestones = ws.milestones
    .map((milestone) => {
      const project = projects.get(milestone.projectId) ?? '未知项目'
      const status = milestoneStatus(milestone)
      return {
        hit: {
          kind: 'milestone' as const,
          id: milestone.id,
          projectId: milestone.projectId,
          title: milestone.title,
          meta: `${project} · ${status.label} · ${milestone.progress}%`,
          detail: milestone.deliverable || '关键节点',
          updatedAt: milestone.updatedAt,
        },
        score: score(
          milestone.title,
          [
            milestone.title,
            milestone.deliverable,
            project,
            ...milestone.updates.map((update) => update.content),
          ].join(' '),
          query,
        ),
      }
    })
    .filter((item) => item.score >= 0)
    .sort((a, b) => a.score - b.score || b.hit.updatedAt.localeCompare(a.hit.updatedAt))

  const issues = ws.issues
    .map((issue) => {
      const project = projects.get(issue.projectId) ?? '未知项目'
      return {
        hit: {
          kind: 'issue' as const,
          id: issue.id,
          projectId: issue.projectId,
          title: issue.description,
          meta: `${project} · ${issue.module || '未指定模块'} · ${ISSUE_STATUS_LABEL[issue.status]}`,
          detail: [issue.reporter, issue.owner].filter(Boolean).join(' / ') || '遗留问题',
          updatedAt: issue.updatedAt,
        },
        score: score(
          issue.description,
          [
            issue.description,
            issue.module,
            issue.reporter,
            issue.owner,
            issue.resolution,
            project,
            ...issue.updates.map((update) => update.note),
          ].join(' '),
          query,
        ),
      }
    })
    .filter((item) => item.score >= 0)
    .sort((a, b) => a.score - b.score || b.hit.updatedAt.localeCompare(a.hit.updatedAt))

  return {
    tasks: tasks.slice(0, limit).map((item) => item.hit),
    milestones: milestones.slice(0, limit).map((item) => item.hit),
    issues: issues.slice(0, limit).map((item) => item.hit),
    counts: {
      task: tasks.length,
      milestone: milestones.length,
      issue: issues.length,
    },
  }
}
