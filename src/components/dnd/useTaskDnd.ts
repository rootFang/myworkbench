import {
  closestCorners,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { useCallback, useMemo, useState } from 'react'
import { groupTasks, sortedColumns } from '../../lib/selectors'
import { useStore } from '../../store/workspace'
import type { Column, Task } from '../../types'

export interface DropTarget {
  columnId: string
  index: number
}

interface DndData {
  type?: 'task' | 'column' | 'zone'
  columnId?: string
}

let lastDragFinishedAt = 0

/** 拖拽结束后浏览器仍会派发一次 click，用它避免误开任务详情。 */
export function wasJustDragging(): boolean {
  return Date.now() - lastDragFinishedAt < 180
}

export function useTaskDnd(projectId: string) {
  const ws = useStore((s) => s.ws)
  const moveTask = useStore((s) => s.moveTask)
  const moveColumn = useStore((s) => s.moveColumn)

  const [activeTask, setActiveTask] = useState<Task | null>(null)
  const [activeColumn, setActiveColumn] = useState<Column | null>(null)
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null)

  const columns = useMemo(() => sortedColumns(ws, projectId), [ws, projectId])
  const grouped = useMemo(() => groupTasks(ws, projectId), [ws, projectId])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const resolve = useCallback(
    (overId: UniqueIdentifier, data: DndData | undefined): DropTarget | null => {
      if (!data?.columnId) return null
      const list = grouped[data.columnId] ?? []
      if (data.type === 'zone' || data.type === 'column') {
        return { columnId: data.columnId, index: list.length }
      }
      if (data.type === 'task') {
        const index = list.findIndex((t) => t.id === overId)
        return { columnId: data.columnId, index: index < 0 ? list.length : index }
      }
      return null
    },
    [grouped],
  )

  const finish = () => {
    lastDragFinishedAt = Date.now()
    setActiveTask(null)
    setActiveColumn(null)
    setDropTarget(null)
  }

  const onDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as DndData | undefined
    if (data?.type === 'column') {
      setActiveColumn(columns.find((c) => c.id === event.active.id) ?? null)
    } else {
      setActiveTask(ws.tasks.find((t) => t.id === event.active.id) ?? null)
    }
  }

  const onDragOver = (event: DragOverEvent) => {
    const data = event.active.data.current as DndData | undefined
    if (data?.type === 'column') return
    const target = resolve(
      event.over?.id ?? '',
      event.over?.data.current as DndData | undefined,
    )
    setDropTarget((prev) =>
      prev && target && prev.columnId === target.columnId && prev.index === target.index
        ? prev
        : target,
    )
  }

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    const activeData = active.data.current as DndData | undefined
    const overData = over?.data.current as DndData | undefined

    if (over) {
      if (activeData?.type === 'column') {
        const targetId = overData?.columnId ?? String(over.id)
        const index = columns.findIndex((c) => c.id === targetId)
        if (index >= 0) moveColumn(String(active.id), index)
      } else {
        const target = resolve(over.id, overData)
        if (target) moveTask(String(active.id), target.columnId, target.index)
      }
    }
    finish()
  }

  return {
    columns,
    grouped,
    dropTarget,
    activeTask,
    activeColumn,
    dndProps: {
      sensors,
      collisionDetection: closestCorners,
      onDragStart,
      onDragOver,
      onDragEnd,
      onDragCancel: finish,
    },
  }
}
