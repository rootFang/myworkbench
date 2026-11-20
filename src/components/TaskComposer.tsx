import { useRef, useState } from 'react'
import { DEFAULT_DUE_TIME } from '../lib/constants'
import { addDaysISO, todayISO } from '../lib/dates'
import { defaultStart } from '../lib/schedule'
import { useStore } from '../store/workspace'
import type { Priority } from '../types'
import { CompactDateField, PriorityPicker } from './fields'

const DEFAULT_TIME = DEFAULT_DUE_TIME

/** 默认截止时间：今天 17:30；已经过了就顺延到明天 17:30。 */
function defaultDue(): { date: string; time: string } {
  const now = new Date()
  const today = todayISO()
  const [hour, minute] = DEFAULT_TIME.split(':').map(Number)
  const deadline = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute)
  if (now.getTime() > deadline.getTime()) {
    return { date: addDaysISO(today, 1), time: DEFAULT_TIME }
  }
  return { date: today, time: DEFAULT_TIME }
}

/**
 * 列内新建任务：名称、备注、开始/截止时间、优先级，回车创建。
 * 开始时间是必填项，到点后任务会自动进入「进行中」。
 */
export function TaskComposer({
  columnId,
  onCancel,
}: {
  columnId: string
  onCancel: () => void
}) {
  const addTask = useStore((s) => s.addTask)
  const initial = useRef((() => {
    const due = defaultDue()
    return { due, start: defaultStart(due.date) }
  })())
  const [title, setTitle] = useState('')
  const [notes, setNotes] = useState('')
  const [priority, setPriority] = useState<Priority>(0)
  const [startDate, setStartDate] = useState<string | null>(initial.current.start.date)
  const [startTime, setStartTime] = useState<string | null>(initial.current.start.time)
  const [dueDate, setDueDate] = useState<string | null>(initial.current.due.date)
  const [dueTime, setDueTime] = useState<string | null>(initial.current.due.time)
  const [startTouched, setStartTouched] = useState(false)

  const nameOk = title.trim().length > 0
  const startOk = Boolean(startDate) && Boolean(startTime)
  const dueOk = Boolean(dueDate) && Boolean(dueTime)
  const ready = nameOk && startOk && dueOk

  const submit = () => {
    if (!ready) return
    const id = addTask(columnId, title, dueDate, dueTime, {
      priority,
      notes,
      startDate,
      startTime,
    })
    if (!id) return
    onCancel()
  }

  return (
    <form
      className="task-composer"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        if ((event.target as HTMLElement).closest('.time-picker')) return
        event.stopPropagation()
        onCancel()
      }}
    >
      <input
        className="composer-title"
        placeholder="任务名称"
        aria-label="任务名称"
        maxLength={200}
        autoFocus
        value={title}
        onChange={(event) => setTitle(event.target.value)}
      />

      <textarea
        className="composer-notes"
        rows={2}
        placeholder="备注（选填）"
        aria-label="任务备注"
        value={notes}
        onChange={(event) => setNotes(event.target.value)}
      />

      <span className="composer-field-label">开始时间</span>
      <CompactDateField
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

      <span className="composer-field-label">截止时间</span>
      <CompactDateField
        date={dueDate}
        time={dueTime}
        onChange={(patch) => {
          if (patch.dueDate !== undefined) {
            setDueDate(patch.dueDate)
            if (!patch.dueDate) setDueTime(null)
            else if (!dueTime) setDueTime(DEFAULT_TIME)
            if (!startTouched) {
              const nextStart = defaultStart(patch.dueDate || todayISO())
              setStartDate(nextStart.date)
              setStartTime(nextStart.time)
            }
          }
          if (patch.dueTime !== undefined) setDueTime(patch.dueTime)
        }}
      />

      <div className="composer-priority">
        <PriorityPicker value={priority} onChange={setPriority} />
      </div>

      {!ready && (
        <span className="composer-warn">
          {!nameOk
            ? '请填写任务名称'
            : !startOk
              ? '请选择开始时间'
              : '请选择截止时间'}
        </span>
      )}

      <div className="composer-foot">
        <div className="composer-buttons">
          <button type="button" className="composer-cancel" onClick={onCancel}>
            取消
          </button>
          <button type="submit" className="composer-add" disabled={!ready}>
            添加
          </button>
        </div>
      </div>
    </form>
  )
}
