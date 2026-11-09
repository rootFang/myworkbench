import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store/workspace'

export function QuickAdd({ columnId }: { columnId: string }) {
  const addTask = useStore((s) => s.addTask)
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  const submit = () => {
    const id = addTask(columnId, value)
    if (id) setValue('')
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
        onBlur={() => {
          if (!value.trim()) setOpen(false)
        }}
      />
      <div className="quick-add-hint">Enter 创建 · Esc 收起</div>
    </div>
  )
}
