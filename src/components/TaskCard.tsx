import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { CSSProperties } from 'react'
import { PRIORITY_COLOR } from '../lib/constants'
import { dueInfo, formatDueFull } from '../lib/dates'
import { repeatSummary } from '../lib/repeat'
import { formatStartFull, startText } from '../lib/schedule'
import { useStore } from '../store/workspace'
import type { Task, Tag } from '../types'
import { wasJustDragging } from './dnd/useTaskDnd'

interface ViewProps {
  task: Task
  tags: Tag[]
  overlay?: boolean
}

/** 纯展示部分，卡片与拖拽浮层共用。 */
export function TaskCardView({ task, tags, overlay = false }: ViewProps) {
  const toggleComplete = useStore((s) => s.toggleComplete)
  const archiveTask = useStore((s) => s.archiveTask)
  const openDrawer = useStore((s) => s.openDrawer)
  const due = dueInfo(task)
  const taskTags = tags.filter((t) => task.tagIds.includes(t.id))

  return (
    <div
      className={`task-card${overlay ? ' overlay' : ''}`}
      onClick={() => {
        if (!overlay && !wasJustDragging()) openDrawer(task.id)
      }}
    >
      <span className="prio-bar" style={{ background: PRIORITY_COLOR[task.priority] }} />
      <div className="task-main">
        <div className={`task-title${task.completedAt ? ' is-done' : ''}`}>{task.title}</div>
        {task.outcome.trim() && <div className="task-outcome">{task.outcome}</div>}
        {(taskTags.length > 0 || due || task.repeat || task.startDate) && (
          <div className="task-meta">
            {task.repeat && (
              <span className="repeat-chip" title={`重复：${repeatSummary(task.repeat)}`}>
                ↻
              </span>
            )}
            {taskTags.slice(0, 2).map((tag) => (
              <span
                key={tag.id}
                className="tag-chip"
                style={{ color: tag.color, background: `${tag.color}1f`, borderColor: `${tag.color}44` }}
              >
                {tag.name}
              </span>
            ))}
            {taskTags.length > 2 && <span className="tag-more">+{taskTags.length - 2}</span>}
            {task.startDate && (
              <span className="start-chip" title={formatStartFull(task)}>
                {startText(task)}
              </span>
            )}
            {due && (
              <span className={`due ${due.tone}`} title={formatDueFull(task)}>
                {due.text}
              </span>
            )}
          </div>
        )}
      </div>
      <div className="card-side">
        <button
          type="button"
          className={`card-check${task.completedAt ? ' on' : ''}`}
          aria-label={task.completedAt ? '标记未完成' : '标记完成'}
          onClick={(event) => {
            event.stopPropagation()
            toggleComplete(task.id)
          }}
        >
          {task.completedAt ? '✓' : ''}
        </button>
        {task.completedAt && !overlay && (
          <button
            type="button"
            className="card-archive"
            title="归档这条已完成任务"
            onClick={(event) => {
              event.stopPropagation()
              archiveTask(task.id)
            }}
          >
            归档
          </button>
        )}
      </div>
    </div>
  )
}

export function TaskCard({ task, tags }: ViewProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: { type: 'task', taskId: task.id, columnId: task.columnId },
  })

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`task-card-wrap${isDragging ? ' is-dragging' : ''}`}
      {...attributes}
      {...listeners}
    >
      <TaskCardView task={task} tags={tags} />
    </div>
  )
}
