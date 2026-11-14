import { DndContext, DragOverlay } from '@dnd-kit/core'
import {
  horizontalListSortingStrategy,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { useDroppable } from '@dnd-kit/core'
import { CSS } from '@dnd-kit/utilities'
import { Fragment, useState, type CSSProperties } from 'react'
import { useStore } from '../store/workspace'
import type { Column, Tag, Task } from '../types'
import { TaskCard, TaskCardView } from './TaskCard'
import { TaskComposer } from './TaskComposer'
import type { DropTarget } from './dnd/useTaskDnd'
import { useTaskDnd } from './dnd/useTaskDnd'

interface ColumnProps {
  column: Column
  tasks: Task[]
  tags: Tag[]
  dropTarget: DropTarget | null
}

function BoardColumn({ column, tasks, tags, dropTarget }: ColumnProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: column.id,
    data: { type: 'column', columnId: column.id },
  })
  const { setNodeRef: setZoneRef, isOver } = useDroppable({
    id: `zone:${column.id}`,
    data: { type: 'zone', columnId: column.id },
  })

  const renameColumn = useStore((s) => s.renameColumn)
  const deleteColumn = useStore((s) => s.deleteColumn)
  const setDoneColumn = useStore((s) => s.setDoneColumn)
  const composerColumnId = useStore((s) => s.composerColumnId)
  const openComposer = useStore((s) => s.openComposer)
  const closeComposer = useStore((s) => s.closeComposer)
  const askConfirm = useStore((s) => s.askConfirm)

  const [menuOpen, setMenuOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(column.name)

  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  const commitRename = () => {
    renameColumn(column.id, draft)
    setEditing(false)
  }

  const showLineAt = (index: number) =>
    dropTarget !== null && dropTarget.columnId === column.id && dropTarget.index === index

  const createTask = () => {
    if (composerColumnId === column.id) closeComposer()
    else openComposer(column.id)
  }

  return (
    <section
      ref={setNodeRef}
      style={style}
      className={`board-column${isDragging ? ' is-dragging' : ''}${column.isDone ? ' is-done-col' : ''}${column.role === 'overdue' ? ' is-overdue-col' : ''}`}
    >
      <header className="column-head">
        <span className="column-grip" {...attributes} {...listeners} title="拖动调整列顺序">
          ⠿
        </span>
        {editing ? (
          <input
            className="column-rename"
            autoFocus
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commitRename}
            onKeyDown={(event) => {
              if (event.key === 'Enter') commitRename()
              if (event.key === 'Escape') {
                setDraft(column.name)
                setEditing(false)
              }
            }}
          />
        ) : (
          <button
            type="button"
            className="column-name"
            onClick={() => {
              setDraft(column.name)
              setEditing(true)
            }}
            title="点击重命名"
          >
            {column.name}
          </button>
        )}
        <span className="column-count">{tasks.length}</span>
        <button type="button" className="icon-btn" onClick={createTask} title="添加任务">
          +
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="列菜单"
        >
          ⋯
        </button>

        {menuOpen && (
          <>
            <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />
            <div className="menu">
              <button
                type="button"
                onClick={() => {
                  setDraft(column.name)
                  setEditing(true)
                  setMenuOpen(false)
                }}
              >
                重命名
              </button>
              {!column.isDone && column.role !== 'overdue' && (
                <button
                  type="button"
                  onClick={() => {
                    setDoneColumn(column.id)
                    setMenuOpen(false)
                  }}
                >
                  设为完成列
                </button>
              )}
              {column.role === 'custom' && (
                <button
                  type="button"
                  className="danger"
                  onClick={() => {
                    setMenuOpen(false)
                    askConfirm({
                      title: '删除这一列？',
                      message: `「${column.name}」中的 ${tasks.length} 条任务会移动到第一列，不会被删除。`,
                      confirmText: '删除列',
                      danger: true,
                      onConfirm: () => deleteColumn(column.id),
                    })
                  }}
                >
                  删除列
                </button>
              )}
            </div>
          </>
        )}
      </header>

      <div ref={setZoneRef} className={`column-body${isOver ? ' is-over' : ''}`}>
        {composerColumnId === column.id && (
          <TaskComposer columnId={column.id} onCancel={closeComposer} />
        )}
        <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
          {tasks.map((task, index) => (
            <Fragment key={task.id}>
              {showLineAt(index) && <div className="drop-line" />}
              <TaskCard task={task} tags={tags} />
            </Fragment>
          ))}
        </SortableContext>
        {showLineAt(tasks.length) && <div className="drop-line" />}
        {tasks.length === 0 && <div className="column-empty">拖拽任务到这里</div>}
      </div>
    </section>
  )
}

function AddColumn({ projectId }: { projectId: string }) {
  const addColumn = useStore((s) => s.addColumn)
  return (
    <button
      type="button"
      className="add-column"
      onClick={() => addColumn(projectId)}
      title="添加列"
      aria-label="添加列"
    >
      +
    </button>
  )
}

export function BoardView({ projectId }: { projectId: string }) {
  const dnd = useTaskDnd(projectId)
  const tags = useStore((s) => s.ws.tags)

  return (
    <DndContext {...dnd.dndProps}>
      <div className="board-scroll">
        <div className="board">
          <SortableContext
            items={dnd.columns.map((c) => c.id)}
            strategy={horizontalListSortingStrategy}
          >
            {dnd.columns.map((column) => (
              <BoardColumn
                key={column.id}
                column={column}
                tasks={dnd.grouped[column.id] ?? []}
                tags={tags}
                dropTarget={dnd.dropTarget}
              />
            ))}
          </SortableContext>
          <AddColumn projectId={projectId} />
        </div>
      </div>

      <DragOverlay dropAnimation={{ duration: 160, easing: 'cubic-bezier(0.18, 0.67, 0.6, 1.22)' }}>
        {dnd.activeTask ? (
          <TaskCardView task={dnd.activeTask} tags={tags} overlay />
        ) : dnd.activeColumn ? (
          <div className="column-ghost">{dnd.activeColumn.name}</div>
        ) : null}
      </DragOverlay>
    </DndContext>
  )
}
