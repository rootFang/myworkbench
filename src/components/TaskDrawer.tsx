import { format } from 'date-fns'
import { useEffect, useRef, useState } from 'react'
import { todayISO } from '../lib/dates'
import { repeatEquals, weekdayOf } from '../lib/repeat'
import { isDueBeforeStart } from '../lib/schedule'
import { sortedColumns } from '../lib/selectors'
import { useStore } from '../store/workspace'
import type { Priority, RepeatRule } from '../types'
import { DateField, PriorityPicker, RepeatPicker, TagPicker } from './fields'

function formatTime(iso: string): string {
  return format(new Date(iso), 'M月d日 HH:mm')
}

function sameTags(a: string[], b: string[]): boolean {
  return JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())
}

function DrawerInner({ taskId }: { taskId: string }) {
  const storedTask = useStore((s) => s.ws.tasks.find((t) => t.id === taskId))
  const draft = useStore((s) => s.newTaskDraft)
  const isNew = Boolean(draft && draft.id === taskId)
  const task = isNew ? draft : storedTask
  const ws = useStore((s) => s.ws)
  const updateTask = useStore((s) => s.updateTask)
  const moveTask = useStore((s) => s.moveTask)
  const deleteTask = useStore((s) => s.deleteTask)
  const archiveTask = useStore((s) => s.archiveTask)
  const unarchiveTask = useStore((s) => s.unarchiveTask)
  const createTaskFromDraft = useStore((s) => s.createTaskFromDraft)
  const closeDrawer = useStore((s) => s.closeDrawer)
  const askConfirm = useStore((s) => s.askConfirm)
  const titleRef = useRef<HTMLTextAreaElement>(null)

  const [title, setTitle] = useState(task?.title ?? '')
  const [notes, setNotes] = useState(task?.notes ?? '')
  const [outcome, setOutcome] = useState(task?.outcome ?? '')
  const [priority, setPriority] = useState<Priority>(task?.priority ?? 0)
  const [startDate, setStartDate] = useState<string | null>(task?.startDate ?? null)
  const [startTime, setStartTime] = useState<string | null>(task?.startTime ?? null)
  const [dueDate, setDueDate] = useState<string | null>(task?.dueDate ?? null)
  const [dueTime, setDueTime] = useState<string | null>(task?.dueTime ?? null)
  const [columnId, setColumnId] = useState(task?.columnId ?? '')
  const [tagIds, setTagIds] = useState<string[]>(task?.tagIds ?? [])
  const [repeat, setRepeat] = useState<RepeatRule | null>(task?.repeat ?? null)
  const [error, setError] = useState<string | null>(null)

  // 新建任务时直接聚焦标题；旧的占位任务打开时全选
  useEffect(() => {
    if (!titleRef.current) return
    if (isNew || task?.title === '新任务') {
      titleRef.current.focus()
      if (!isNew) titleRef.current.select()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const dirty = task
    ? isNew
      ? title.trim().length > 0
      : title.trim() !== task.title ||
        notes !== task.notes ||
        outcome !== task.outcome ||
        priority !== task.priority ||
        startDate !== task.startDate ||
        startTime !== task.startTime ||
        dueDate !== task.dueDate ||
        dueTime !== task.dueTime ||
        columnId !== task.columnId ||
        !repeatEquals(repeat, task.repeat) ||
        !sameTags(tagIds, task.tagIds)
    : false

  const columns = task ? sortedColumns(ws, task.projectId) : []
  const project = ws.projects.find((p) => p.id === task?.projectId)
  const selectedColumn = columns.find((c) => c.id === columnId)
  const done = selectedColumn?.isDone ?? false
  const doneColumn = columns.find((c) => c.isDone)
  const firstColumn = columns.find((c) => !c.isDone) ?? columns[0]
  const canToggleDone = Boolean(doneColumn && firstColumn)

  const requestClose = () => {
    if (!dirty) {
      closeDrawer()
      return
    }
    askConfirm({
      title: '放弃未保存的修改？',
      message: '关闭后，本次编辑不会写入任务。',
      confirmText: '放弃修改',
      danger: true,
      onConfirm: closeDrawer,
    })
  }

  const save = () => {
    if (!task || !title.trim()) return
    setError(null)
    if (isNew && (!startDate || !startTime)) {
      setError('请选择开始时间')
      return
    }
    if (isNew && (!dueDate || !dueTime)) {
      setError('请选择截止时间')
      return
    }
    if (isDueBeforeStart(startDate, startTime, dueDate, dueTime)) {
      setError('截止时间不能早于开始时间')
      return
    }
    if (isNew) {
      const ok = createTaskFromDraft({
        ...task,
        title: title.trim(),
        notes,
        outcome,
        priority,
        startDate,
        startTime: startDate ? (startTime ?? '09:00') : null,
        dueDate,
        dueTime: dueDate ? dueTime : null,
        columnId,
        tagIds,
        repeat,
      })
      if (ok) closeDrawer()
      return
    }
    const current = useStore.getState().ws
    const latest = current.tasks.find((t) => t.id === task.id)
    if (!latest) {
      closeDrawer()
      return
    }

    // 先写入字段，再移动列：拖入完成列时，下一次周期任务会基于最新日期计算
    updateTask(latest.id, {
      title: title.trim(),
      notes,
      outcome,
      priority,
      startDate,
      startTime: startDate ? (startTime ?? '09:00') : null,
      dueDate,
      dueTime,
      tagIds,
      repeat,
    })

    if (columnId && columnId !== latest.columnId) {
      const current = useStore.getState().ws
      const order = current.tasks.filter((t) => t.columnId === columnId && t.id !== latest.id).length
      moveTask(latest.id, columnId, order)
    }

    closeDrawer()
  }

  // 抽屉打开期间接管 Esc / Ctrl+S
  const actionsRef = useRef({ save, requestClose })
  actionsRef.current = { save, requestClose }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (useStore.getState().confirm) return
        event.stopPropagation()
        actionsRef.current.requestClose()
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault()
        actionsRef.current.save()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])

  if (!task) return null

  const toggleDone = () => {
    if (!canToggleDone) return
    if (done) setColumnId(firstColumn?.id ?? columnId)
    else if (doneColumn) setColumnId(doneColumn.id)
  }

  return (
    <>
      <div className="drawer-backdrop" onClick={requestClose} />
      <aside className="drawer" role="dialog" aria-label="任务详情">
        <header className="drawer-head">
          <div className="drawer-head-left">
            <span className="drawer-kicker">{isNew ? '新建任务' : '任务详情'}</span>
            {dirty && <span className="drawer-unsaved">未保存</span>}
          </div>
          <button type="button" className="icon-btn" onClick={requestClose} aria-label="关闭">
            ×
          </button>
        </header>

        <div className="drawer-body">
          <textarea
            ref={titleRef}
            className={`drawer-title${done && !isNew ? ' is-done' : ''}`}
            rows={2}
            placeholder="任务名称"
            aria-label="任务名称"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />

          {!isNew && (
            <button
              type="button"
              className={`drawer-done${done ? ' on' : ''}`}
              onClick={toggleDone}
              disabled={!canToggleDone}
              title={canToggleDone ? undefined : '项目没有完成列'}
            >
              <span className="done-box">{done ? '✓' : ''}</span>
              {done ? '已完成，点击取消' : '标记为完成'}
            </button>
          )}

          <label className="field">
            <span className="field-label">状态</span>
            <select value={columnId} onChange={(event) => setColumnId(event.target.value)}>
              {columns.map((column) => (
                <option key={column.id} value={column.id}>
                  {column.name}
                </option>
              ))}
            </select>
          </label>

          <div className="field">
            <span className="field-label">优先级</span>
            <PriorityPicker value={priority} onChange={setPriority} />
          </div>

          <div className="field">
            <span className="field-label">开始日期</span>
            <DateField
              date={startDate}
              time={startTime}
              onChange={(patch) => {
                setError(null)
                if (patch.dueDate !== undefined) {
                  setStartDate(patch.dueDate)
                  if (patch.dueDate && !startTime) setStartTime('09:00')
                }
                if (patch.dueTime !== undefined) setStartTime(patch.dueTime)
              }}
            />
          </div>

          <div className="field">
            <span className="field-label">截止日期</span>
            <DateField
              date={dueDate}
              time={dueTime}
              onChange={(patch) => {
                setError(null)
                if (patch.dueDate !== undefined) {
                  const nextDate = patch.dueDate
                  setDueDate(nextDate)
                  // 每周规则还没手动改过星期时，跟着截止日期走
                  if (
                    nextDate &&
                    repeat?.freq === 'weekly' &&
                    repeat.weekdays.length === 1 &&
                    dueDate &&
                    repeat.weekdays[0] === weekdayOf(dueDate)
                  ) {
                    setRepeat({ ...repeat, weekdays: [weekdayOf(nextDate)] })
                  }
                }
                if (patch.dueTime !== undefined) setDueTime(patch.dueTime)
              }}
            />
          </div>

          <div className="field">
            <span className="field-label">重复</span>
            <RepeatPicker
              value={repeat}
              dueDate={dueDate}
              onChange={(rule) => {
                // 周期任务需要锚点日期，没有就默认今天
                if (rule && !dueDate) setDueDate(todayISO())
                setRepeat(rule)
              }}
            />
          </div>

          <div className="field">
            <span className="field-label">标签</span>
            <TagPicker tagIds={tagIds} onChange={setTagIds} />
          </div>

          <label className="field">
            <span className="field-label">备注</span>
            <textarea
              className="notes-input"
              rows={3}
              placeholder="补充说明、链接、验收标准…"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </label>

          <label className="field">
            <span className="field-label">成果</span>
            <textarea
              className="notes-input outcome-input"
              rows={3}
              placeholder="这次交付了什么、达成了什么结果…（周报会展示）"
              value={outcome}
              onChange={(event) => setOutcome(event.target.value)}
            />
          </label>

          <div className="drawer-meta">
            <div>所属项目：{project?.name ?? '—'}</div>
            {task.startDate && (
              <div>
                计划开始：{task.startDate} {task.startTime ?? ''}
              </div>
            )}
            {isNew ? (
              <div>创建后写入看板，开始时间到点会自动进入进行中</div>
            ) : (
              <>
                <div>创建于 {formatTime(task.createdAt)}</div>
                <div>更新于 {formatTime(task.updatedAt)}</div>
                {task.completedAt && <div>完成于 {formatTime(task.completedAt)}</div>}
              </>
            )}
          </div>
        </div>

        <footer className="drawer-foot">
          <div className="drawer-foot-left">
            {error ? (
              <span className="drawer-error">{error}</span>
            ) : (
              !isNew && (
                <>
                  {task.completedAt && (
                    <button
                      type="button"
                      className="btn ghost"
                      onClick={() => {
                        if (task.archivedAt) unarchiveTask(task.id)
                        else archiveTask(task.id)
                        closeDrawer()
                      }}
                    >
                      {task.archivedAt ? '恢复到已完成' : '归档'}
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn danger-ghost"
                    onClick={() =>
                      askConfirm({
                        title: '删除任务？',
                        message: `「${task.title || '未命名任务'}」将被永久删除。`,
                        confirmText: '删除任务',
                        danger: true,
                        onConfirm: () => deleteTask(task.id),
                      })
                    }
                  >
                    删除任务
                  </button>
                </>
              )
            )}
          </div>

          <div className="drawer-foot-actions">
            <button type="button" className="btn ghost" onClick={requestClose}>
              取消
            </button>
            <button
              type="button"
              className="btn primary"
              onClick={save}
              disabled={!dirty || !title.trim()}
            >
              {isNew ? '创建任务' : '保存'}
            </button>
          </div>
        </footer>
      </aside>
    </>
  )
}

export function TaskDrawer() {
  const taskId = useStore((s) => s.drawerTaskId)
  if (!taskId) return null
  return <DrawerInner key={taskId} taskId={taskId} />
}
