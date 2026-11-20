import { useRef, useState } from 'react'
import { DEFAULT_DUE_TIME } from '../lib/constants'
import { addDaysISO, todayISO } from '../lib/dates'
import { useStore } from '../store/workspace'
import type { Priority } from '../types'
import { PriorityPicker } from './fields'
import { TimePicker } from './TimePicker'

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
 * 列内新建任务：直接填名称和截止时间，回车创建。
 * 不用弹窗，也不会先生成一条「新任务」占位。
 */
export function TaskComposer({
  columnId,
  onCancel,
}: {
  columnId: string
  onCancel: () => void
}) {
  const addTask = useStore((s) => s.addTask)
  const initial = useRef(defaultDue())
  const [title, setTitle] = useState('')
  const [notes, setNotes] = useState('')
  const [priority, setPriority] = useState<Priority>(0)
  const [dueDate, setDueDate] = useState(initial.current.date)
  const [dueTime, setDueTime] = useState<string | null>(initial.current.time)

  const nameOk = title.trim().length > 0
  const dueOk = Boolean(dueDate) && Boolean(dueTime)
  const ready = nameOk && dueOk

  const submit = () => {
    if (!ready) return
    const id = addTask(columnId, title, dueDate, dueTime, { priority, notes })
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
        // 时间选择器自己会先关掉浮层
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

      <input
        className="composer-date"
        type="date"
        aria-label="截止日期"
        value={dueDate}
        onChange={(event) => {
          const next = event.target.value
          setDueDate(next)
          if (!next) setDueTime(null)
        }}
      />

      <div className="composer-priority">
        <PriorityPicker value={priority} onChange={setPriority} />
      </div>

      {!ready && (
        <span className="composer-warn">
          {!nameOk ? '请填写任务名称' : '请选择截止时间'}
        </span>
      )}

      <div className="composer-foot">
        <div className="composer-time">
          <TimePicker
            value={dueTime}
            defaultTime={DEFAULT_TIME}
            disabled={!dueDate}
            onChange={(value) => setDueTime(value || null)}
          />
        </div>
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
