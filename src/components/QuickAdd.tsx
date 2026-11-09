import { useEffect, useRef, useState } from 'react'
import { todayISO } from '../lib/dates'
import { REPEAT_FREQ_LABEL, makeRepeatRule } from '../lib/repeat'
import { useStore } from '../store/workspace'
import type { RepeatFreq } from '../types'

type RepeatChoice = RepeatFreq | 'none'

export function QuickAdd({ columnId }: { columnId: string }) {
  const addTask = useStore((s) => s.addTask)
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [repeatFreq, setRepeatFreq] = useState<RepeatChoice>('none')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  const submit = () => {
    if (!value.trim()) return
    const anchor = dueDate || (repeatFreq === 'none' ? '' : todayISO())
    const repeat = repeatFreq === 'none' ? null : makeRepeatRule(repeatFreq, anchor || todayISO())
    const id = addTask(columnId, value, anchor || null, null, { repeat })
    if (!id) return
    setValue('')
    setDueDate('')
    setRepeatFreq('none')
  }

  if (!open) {
    return (
      <button type="button" className="quick-add-trigger" onClick={() => setOpen(true)}>
        + 添加任务
      </button>
    )
  }

  return (
    <div className="quick-add" data-quickadd={columnId}>
      <input
        ref={inputRef}
        className="quick-add-title"
        value={value}
        placeholder="输入任务标题，回车创建"
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            submit()
          } else if (event.key === 'Escape') {
            setValue('')
            setOpen(false)
          }
        }}
      />

      <div className="quick-add-row">
        <input
          type="date"
          className="quick-add-date"
          value={dueDate}
          aria-label="截止日期"
          title="截止日期"
          onChange={(event) => setDueDate(event.target.value)}
        />

        <select
          value={repeatFreq}
          aria-label="重复"
          title="重复"
          onChange={(event) => setRepeatFreq(event.target.value as RepeatChoice)}
        >
          <option value="none">不重复</option>
          {(['daily', 'weekly', 'monthly'] as RepeatFreq[]).map((freq) => (
            <option key={freq} value={freq}>
              {REPEAT_FREQ_LABEL[freq]}
            </option>
          ))}
        </select>

        <button type="button" className="btn primary quick-add-submit" onClick={submit}>
          创建
        </button>
      </div>

      <div className="quick-add-hint">Enter 创建 · Esc 收起</div>
    </div>
  )
}
