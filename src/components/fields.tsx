import { useRef, useState } from 'react'
import { PRIORITY_COLOR, PRIORITY_LABEL } from '../lib/constants'
import { addDaysISO, nextMondayISO, todayISO } from '../lib/dates'
import { useStore } from '../store/workspace'
import type { Priority } from '../types'
import { TimePicker } from './TimePicker'

const PRIORITIES: Priority[] = [0, 1, 2, 3]

export function PriorityPicker({
  value,
  onChange,
}: {
  value: Priority
  onChange: (priority: Priority) => void
}) {
  return (
    <div className="priority-picker">
      {PRIORITIES.map((priority) => (
        <button
          key={priority}
          type="button"
          className={value === priority ? 'on' : ''}
          onClick={() => onChange(priority)}
        >
          <i style={{ background: PRIORITY_COLOR[priority] }} />
          {PRIORITY_LABEL[priority]}
        </button>
      ))}
    </div>
  )
}

const QUICK_TIMES = ['09:00', '12:00', '18:00']

export interface DuePatch {
  dueDate?: string | null
  dueTime?: string | null
}

export function DateField({
  date,
  time,
  onChange,
}: {
  date: string | null
  time: string | null
  onChange: (patch: DuePatch) => void
}) {
  const setDate = (next: string | null) => {
    if (!next) onChange({ dueDate: null, dueTime: null })
    else onChange({ dueDate: next })
  }

  return (
    <div className="date-field">
      <div className="date-time-row">
        <input
          type="date"
          value={date ?? ''}
          onChange={(event) => setDate(event.target.value || null)}
        />
        <TimePicker
          value={time}
          defaultTime="09:00"
          disabled={!date}
          onChange={(value) => onChange({ dueTime: value || null })}
        />
      </div>

      <div className="quick-dates">
        <button type="button" onClick={() => onChange({ dueDate: todayISO() })}>
          今天
        </button>
        <button type="button" onClick={() => onChange({ dueDate: addDaysISO(todayISO(), 1) })}>
          明天
        </button>
        <button type="button" onClick={() => onChange({ dueDate: nextMondayISO() })}>
          下周一
        </button>
        {date && (
          <button type="button" className="danger" onClick={() => setDate(null)}>
            清除
          </button>
        )}
      </div>

      {date && (
        <div className="quick-times">
          <span className="quick-times-label">时间</span>
          {QUICK_TIMES.map((value) => (
            <button
              key={value}
              type="button"
              className={time === value ? 'on' : ''}
              onClick={() => onChange({ dueTime: value })}
            >
              {value}
            </button>
          ))}
          {time && (
            <button type="button" className="danger" onClick={() => onChange({ dueTime: null })}>
              取消时间
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export function TagPicker({
  tagIds,
  onChange,
}: {
  tagIds: string[]
  onChange: (tagIds: string[]) => void
}) {
  const tags = useStore((s) => s.ws.tags)
  const ensureTag = useStore((s) => s.ensureTag)
  const [input, setInput] = useState('')
  const [focused, setFocused] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const selected = tags.filter((tag) => tagIds.includes(tag.id))
  const keyword = input.trim().toLowerCase()
  const suggestions = tags
    .filter((tag) => !tagIds.includes(tag.id))
    .filter((tag) => !keyword || tag.name.toLowerCase().includes(keyword))
    .slice(0, 8)

  const add = (name: string) => {
    const id = ensureTag(name)
    if (id && !tagIds.includes(id)) onChange([...tagIds, id])
    setInput('')
    inputRef.current?.focus()
  }

  const remove = (id: string) => onChange(tagIds.filter((tagId) => tagId !== id))

  return (
    <div className="tag-picker">
      <div className="tag-selected">
        {selected.map((tag) => (
          <span
            key={tag.id}
            className="tag-chip"
            style={{ color: tag.color, background: `${tag.color}1f`, borderColor: `${tag.color}44` }}
          >
            {tag.name}
            <button type="button" aria-label={`移除 ${tag.name}`} onClick={() => remove(tag.id)}>
              ×
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          value={input}
          placeholder={selected.length ? '添加标签' : '输入标签名，回车创建'}
          onChange={(event) => setInput(event.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => window.setTimeout(() => setFocused(false), 150)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              if (input.trim()) add(input)
            }
          }}
        />
      </div>

      {focused && (suggestions.length > 0 || keyword) && (
        <div className="tag-suggest">
          {suggestions.map((tag) => (
            <button key={tag.id} type="button" onClick={() => add(tag.name)}>
              <i style={{ background: tag.color }} />#{tag.name}
            </button>
          ))}
          {keyword && !tags.some((tag) => tag.name.toLowerCase() === keyword) && (
            <button type="button" className="create" onClick={() => add(input)}>
              + 新建标签「{input.trim()}」
            </button>
          )}
        </div>
      )}
    </div>
  )
}
