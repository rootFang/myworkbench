import { useEffect, useRef, useState } from 'react'
import { todayISO } from '../lib/dates'
import { defaultDue, defaultStart } from '../lib/schedule'
import { sortedColumns } from '../lib/selectors'
import { useStore } from '../store/workspace'
import type { Priority } from '../types'
import { DateField, PriorityPicker } from './fields'

function CreateTaskInner({
  initialColumnId,
  initialDueDate,
}: {
  initialColumnId: string
  initialDueDate: string | null
}) {
  const ws = useStore((s) => s.ws)
  const addTask = useStore((s) => s.addTask)
  const closeComposer = useStore((s) => s.closeComposer)
  const notify = useStore((s) => s.notify)
  const askConfirm = useStore((s) => s.askConfirm)
  const titleRef = useRef<HTMLTextAreaElement>(null)

  const fallback = ws.projects[0]
    ? sortedColumns(ws, ws.projects[0].id).find((c) => !c.isDone)
    : null
  const initialColumn = ws.columns.find((c) => c.id === initialColumnId) ?? fallback
  const projectId = initialColumn?.projectId ?? ''
  const columns = projectId ? sortedColumns(ws, projectId) : []

  const dueDefault = defaultDue()
  const dueDateInit = initialDueDate ?? dueDefault.date
  const startInit = defaultStart(dueDateInit)

  const [columnId, setColumnId] = useState(initialColumn?.id ?? '')
  const [title, setTitle] = useState('')
  const [notes, setNotes] = useState('')
  const [priority, setPriority] = useState<Priority>(0)
  const [startDate, setStartDate] = useState<string | null>(startInit.date)
  const [startTime, setStartTime] = useState<string | null>(startInit.time)
  const [dueDate, setDueDate] = useState<string | null>(dueDateInit)
  const [dueTime, setDueTime] = useState<string | null>(dueDefault.time)
  const [startTouched, setStartTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    titleRef.current?.focus()
  }, [])

  const requestClose = () => {
    if (!title.trim() && !notes.trim()) {
      closeComposer()
      return
    }
    askConfirm({
      title: '放弃新建任务？',
      message: '已经填写的内容不会保存。',
      confirmText: '放弃',
      danger: true,
      onConfirm: closeComposer,
    })
  }

  const submit = () => {
    if (!title.trim()) {
      setError('请填写任务名称')
      return
    }
    if (!startDate || !startTime) {
      setError('请选择开始时间')
      return
    }
    if (!dueDate || !dueTime) {
      setError('请选择截止时间')
      return
    }
    const id = addTask(columnId, title, dueDate, dueTime, {
      priority,
      notes,
      startDate,
      startTime,
    })
    if (!id) {
      setError('创建失败，请检查目标列')
      return
    }
    notify('任务已创建', 'success')
    closeComposer()
  }

  const actionsRef = useRef({ submit, requestClose })
  actionsRef.current = { submit, requestClose }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (useStore.getState().confirm) return
        if ((event.target as HTMLElement).closest('.time-picker')) return
        event.stopPropagation()
        actionsRef.current.requestClose()
      } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        actionsRef.current.submit()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])

  return (
    <>
      <div className="drawer-backdrop" onClick={requestClose} />
      <aside className="drawer task-create-drawer" role="dialog" aria-label="新建任务">
        <header className="drawer-head">
          <div className="drawer-head-left">
            <span className="drawer-kicker">新建任务</span>
          </div>
          <button type="button" className="icon-btn" onClick={requestClose} aria-label="关闭">
            ×
          </button>
        </header>

        <div className="drawer-body">
          <textarea
            ref={titleRef}
            className="drawer-title"
            rows={2}
            placeholder="任务名称"
            aria-label="任务名称"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value)
              setError(null)
            }}
          />

          <label className="field">
            <span className="field-label">添加到列</span>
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
                setStartTouched(true)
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
                if (patch.dueDate !== undefined) {
                  setDueDate(patch.dueDate)
                  if (!patch.dueDate) setDueTime(null)
                  else if (!dueTime) setDueTime(dueDefault.time)
                  if (!startTouched) {
                    const nextStart = defaultStart(patch.dueDate || todayISO())
                    setStartDate(nextStart.date)
                    setStartTime(nextStart.time)
                  }
                }
                if (patch.dueTime !== undefined) setDueTime(patch.dueTime)
              }}
            />
          </div>

          <label className="field">
            <span className="field-label">备注</span>
            <textarea
              className="notes-input"
              rows={4}
              placeholder="补充说明、链接、验收标准…"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </label>
        </div>

        <footer className="drawer-foot">
          {error ? (
            <span className="field-note is-error">{error}</span>
          ) : (
            <span className="create-hint">开始时间到点后自动进入进行中</span>
          )}
          <div className="drawer-foot-actions">
            <button type="button" className="btn ghost" onClick={requestClose}>
              取消
            </button>
            <button type="button" className="btn primary" onClick={submit}>
              创建任务
            </button>
          </div>
        </footer>
      </aside>
    </>
  )
}

export function TaskCreateDrawer() {
  const columnId = useStore((s) => s.composerColumnId)
  const dueDate = useStore((s) => s.composerDueDate)
  if (!columnId) return null
  return (
    <CreateTaskInner
      key={`${columnId}:${dueDate ?? ''}`}
      initialColumnId={columnId}
      initialDueDate={dueDate}
    />
  )
}
