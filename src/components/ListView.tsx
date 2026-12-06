import { DndContext, DragOverlay, useDroppable } from '@dnd-kit/core'
import { format } from 'date-fns'
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Fragment, type CSSProperties } from 'react'
import { PRIORITY_COLOR, PRIORITY_LABEL } from '../lib/constants'
import { overdueTasks } from '../lib/columns'
import { dueInfo } from '../lib/dates'
import { repeatSummary } from '../lib/repeat'
import { formatStartFull, startText } from '../lib/schedule'
import { smartTasks, startedTodayTasks } from '../lib/selectors'
import { useStore } from '../store/workspace'
import type { Column, SmartView, Tag, Task } from '../types'
import { wasJustDragging } from './dnd/useTaskDnd'
import { useTaskDnd } from './dnd/useTaskDnd'

function TaskRow({ task, tags }: { task: Task; tags: Tag[] }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    data: { type: 'task', taskId: task.id, columnId: task.columnId },
  })
  const openDrawer = useStore((s) => s.openDrawer)
  const toggleComplete = useStore((s) => s.toggleComplete)
  const archiveTask = useStore((s) => s.archiveTask)
  const due = dueInfo(task)
  const taskTags = tags.filter((t) => task.tagIds.includes(t.id))

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`task-row${isDragging ? ' is-dragging' : ''}`}
      {...attributes}
      {...listeners}
      onClick={() => {
        if (!wasJustDragging()) openDrawer(task.id)
      }}
    >
      <button
        type="button"
        className={`row-check${task.completedAt ? ' on' : ''}`}
        aria-label="切换完成状态"
        onClick={(event) => {
          event.stopPropagation()
          toggleComplete(task.id)
        }}
      >
        {task.completedAt ? '✓' : ''}
      </button>
      <div className="row-main">
        <span className={`row-title${task.completedAt ? ' is-done' : ''}`}>{task.title}</span>
        {task.outcome.trim() && <span className="row-outcome">{task.outcome}</span>}
      </div>
      {task.repeat && (
        <span className="repeat-chip" title={`重复：${repeatSummary(task.repeat)}`}>
          ↻
        </span>
      )}
      <span className="row-tags">
        {taskTags.map((tag) => (
          <span
            key={tag.id}
            className="tag-chip"
            style={{ color: tag.color, background: `${tag.color}1f`, borderColor: `${tag.color}44` }}
          >
            {tag.name}
          </span>
        ))}
      </span>
      <span className="row-prio" title={`优先级：${PRIORITY_LABEL[task.priority]}`}>
        <i style={{ background: PRIORITY_COLOR[task.priority] }} />
      </span>
      {task.startDate && (
        <span className="start-chip" title={formatStartFull(task)}>
          {startText(task)}
        </span>
      )}
      <span className={`due ${due?.tone ?? 'none'}`}>{due?.text ?? ''}</span>
      {task.completedAt && (
        <button
          type="button"
          className="row-archive"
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
  )
}

function ListGroup({
  column,
  tasks,
  tags,
  dropTarget,
}: {
  column: Column
  tasks: Task[]
  tags: Tag[]
  dropTarget: { columnId: string; index: number } | null
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `zone:${column.id}`,
    data: { type: 'zone', columnId: column.id },
  })

  const showLineAt = (index: number) =>
    dropTarget !== null && dropTarget.columnId === column.id && dropTarget.index === index

  return (
    <section ref={setNodeRef} className={`list-group${isOver ? ' is-over' : ''}`}>
      <header className="list-group-head">
        <span className="group-name">{column.name}</span>
        <span className="group-count">{tasks.length}</span>
      </header>
      <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        {tasks.map((task, index) => (
          <Fragment key={task.id}>
            {showLineAt(index) && <div className="drop-line" />}
            <TaskRow task={task} tags={tags} />
          </Fragment>
        ))}
      </SortableContext>
      {showLineAt(tasks.length) && <div className="drop-line" />}
      {tasks.length === 0 && <div className="list-empty">暂无任务</div>}
    </section>
  )
}

export function ProjectListView({ projectId }: { projectId: string }) {
  const dnd = useTaskDnd(projectId)
  const tags = useStore((s) => s.ws.tags)

  return (
    <DndContext {...dnd.dndProps}>
      <div className="list-view">
        {dnd.columns.map((column) => (
          <ListGroup
            key={column.id}
            column={column}
            tasks={dnd.grouped[column.id] ?? []}
            tags={tags}
            dropTarget={dnd.dropTarget}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {dnd.activeTask ? (
          <div className="drag-row">{dnd.activeTask.title}</div>
        ) : dnd.activeColumn ? (
          <div className="column-ghost">{dnd.activeColumn.name}</div>
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}

const EMPTY_TEXT: Record<SmartView, string> = {
  inbox: '收件箱空空如也，所有任务都已安排好日期。',
  today: '今天没有到期任务，喘口气吧。',
  upcoming: '接下来 7 天没有排期任务。',
  done: '还没有完成的任务。',
  archived: '还没有归档任务。',
}

/** 收件箱顶部的逾期提示：任务已被自动移到「逾期任务」列。 */
function InboxOverdueNotice({ tasks }: { tasks: Task[] }) {
  const ws = useStore((s) => s.ws)
  const openDrawer = useStore((s) => s.openDrawer)
  const shown = tasks.slice(0, 4)

  return (
    <div className="inbox-alert" role="status">
      <div className="inbox-alert-head">
        <span className="inbox-alert-badge" aria-hidden>
          !
        </span>
        <div>
          <strong>{tasks.length} 个任务已逾期</strong>
          <p>已自动移到各项目的「逾期任务」列，点任务名可以直接处理。</p>
        </div>
      </div>
      <div className="inbox-alert-list">
        {shown.map((task) => {
          const project = ws.projects.find((p) => p.id === task.projectId)
          const due = dueInfo(task)
          return (
            <button
              key={task.id}
              type="button"
              className="inbox-alert-item"
              onClick={() => openDrawer(task.id)}
            >
              <span className="inbox-alert-title">{task.title}</span>
              <span className="inbox-alert-meta">
                {project?.name ?? '未知项目'}
                {due ? ` · ${due.text}` : ''}
              </span>
            </button>
          )
        })}
        {tasks.length > shown.length && (
          <div className="inbox-alert-more">还有 {tasks.length - shown.length} 个逾期任务…</div>
        )}
      </div>
    </div>
  )
}

/** 收件箱顶部的「已开始」提醒：任务到点后自动进入进行中。 */
function InboxStartedNotice({ tasks }: { tasks: Task[] }) {
  const ws = useStore((s) => s.ws)
  const openDrawer = useStore((s) => s.openDrawer)
  const shown = tasks.slice(0, 4)

  return (
    <div className="inbox-alert is-started" role="status">
      <div className="inbox-alert-head">
        <span className="inbox-alert-badge" aria-hidden>
          ▶
        </span>
        <div>
          <strong>{tasks.length} 个任务已开始</strong>
          <p>已到开始时间并自动移到「进行中」，点任务名可以直接打开。</p>
        </div>
      </div>
      <div className="inbox-alert-list">
        {shown.map((task) => {
          const project = ws.projects.find((p) => p.id === task.projectId)
          return (
            <button
              key={task.id}
              type="button"
              className="inbox-alert-item"
              onClick={() => openDrawer(task.id)}
            >
              <span className="inbox-alert-title">{task.title}</span>
              <span className="inbox-alert-meta">
                {project?.name ?? '未知项目'}
                {task.startedAt ? ` · ${format(new Date(task.startedAt), 'HH:mm')} 开始` : ''}
              </span>
            </button>
          )
        })}
        {tasks.length > shown.length && (
          <div className="inbox-alert-more">还有 {tasks.length - shown.length} 个已开始任务…</div>
        )}
      </div>
    </div>
  )
}

export function SmartListView({ view }: { view: SmartView }) {
  const ws = useStore((s) => s.ws)
  const openDrawer = useStore((s) => s.openDrawer)
  const toggleComplete = useStore((s) => s.toggleComplete)
  const archiveTask = useStore((s) => s.archiveTask)
  const unarchiveTask = useStore((s) => s.unarchiveTask)
  const tasks = smartTasks(ws, view)
  const overdue = view === 'inbox' ? overdueTasks(ws) : []
  const started = view === 'inbox' ? startedTodayTasks(ws) : []

  if (tasks.length === 0 && overdue.length === 0 && started.length === 0) {
    return <div className="empty-panel">{EMPTY_TEXT[view]}</div>
  }

  return (
    <div className="smart-list">
      {started.length > 0 && <InboxStartedNotice tasks={started} />}
      {overdue.length > 0 && <InboxOverdueNotice tasks={overdue} />}
      {tasks.length === 0 && (overdue.length > 0 || started.length > 0) && (
        <div className="inbox-empty-hint">{EMPTY_TEXT[view]}</div>
      )}
      {tasks.map((task) => {
        const project = ws.projects.find((p) => p.id === task.projectId)
        const column = ws.columns.find((c) => c.id === task.columnId)
        const due = dueInfo(task)
        const taskTags = ws.tags.filter((t) => task.tagIds.includes(t.id))
        return (
          <div
            key={task.id}
            className="task-row smart"
            onClick={() => openDrawer(task.id)}
          >
            <button
              type="button"
              className={`row-check${task.completedAt ? ' on' : ''}`}
              aria-label="切换完成状态"
              onClick={(event) => {
                event.stopPropagation()
                toggleComplete(task.id)
              }}
            >
              {task.completedAt ? '✓' : ''}
            </button>
            <div className="row-main">
              <span className={`row-title${task.completedAt ? ' is-done' : ''}`}>{task.title}</span>
              {task.outcome.trim() && <span className="row-outcome">{task.outcome}</span>}
            </div>
            {task.repeat && (
              <span className="repeat-chip" title={`重复：${repeatSummary(task.repeat)}`}>
                ↻
              </span>
            )}
            <span className="row-tags">
              {taskTags.map((tag) => (
                <span
                  key={tag.id}
                  className="tag-chip"
                  style={{ color: tag.color, background: `${tag.color}1f`, borderColor: `${tag.color}44` }}
                >
                  {tag.name}
                </span>
              ))}
            </span>
            <span className="row-context">
              {project && <span className="proj-dot" style={{ background: project.color }} />}
              <span className="proj-name">{project?.name ?? '未知项目'}</span>
              {column && <span className="col-name">· {column.name}</span>}
            </span>
            {task.startDate && (
              <span className="start-chip" title={formatStartFull(task)}>
                {startText(task)}
              </span>
            )}
            <span className={`due ${due?.tone ?? 'none'}`}>{due?.text ?? ''}</span>
            {view === 'done' && (
              <button
                type="button"
                className="row-archive"
                title="归档这条已完成任务"
                onClick={(event) => {
                  event.stopPropagation()
                  archiveTask(task.id)
                }}
              >
                归档
              </button>
            )}
            {view === 'archived' && (
              <button
                type="button"
                className="row-archive is-restore"
                title="恢复到已完成"
                onClick={(event) => {
                  event.stopPropagation()
                  unarchiveTask(task.id)
                }}
              >
                恢复
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
