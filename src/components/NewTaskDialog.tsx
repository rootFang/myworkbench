import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store/workspace'

/**
 * 新建任务时先命名：输入名称后才真正创建，避免留下一堆「新任务」。
 * 创建后打开详情抽屉，继续补充日期、标签等信息。
 */
export function NewTaskDialog() {
  const columnId = useStore((s) => s.newTaskColumnId)
  const ws = useStore((s) => s.ws)
  const closeNewTask = useStore((s) => s.closeNewTask)
  const addTask = useStore((s) => s.addTask)
  const openDrawer = useStore((s) => s.openDrawer)

  const [name, setName] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  const column = columnId ? ws.columns.find((c) => c.id === columnId) : null
  const project = column ? ws.projects.find((p) => p.id === column.projectId) : null

  useEffect(() => {
    setName('')
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30)
    return () => window.clearTimeout(timer)
  }, [columnId])

  // 焦点不在输入框时，Esc 也能关闭
  useEffect(() => {
    if (!columnId) return undefined
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        closeNewTask()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [columnId, closeNewTask])

  if (!columnId || !column) return null

  const submit = () => {
    const title = name.trim()
    if (!title) return
    const id = addTask(columnId, title)
    closeNewTask()
    if (id) openDrawer(id)
  }

  return (
    <>
      <div className="modal-backdrop" onClick={closeNewTask} />
      <div className="newtask-dialog" role="dialog" aria-label="新建任务">
        <div className="newtask-kicker">
          {project ? `${project.name} · ` : ''}
          {column.name}
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <input
            ref={inputRef}
            className="newtask-input"
            placeholder="任务名称"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation()
                closeNewTask()
              }
            }}
            aria-label="任务名称"
            maxLength={200}
          />

          <div className="newtask-actions">
            <span className="newtask-hint">回车创建 · Esc 取消</span>
            <div className="newtask-buttons">
              <button type="button" className="btn ghost" onClick={closeNewTask}>
                取消
              </button>
              <button type="submit" className="btn primary" disabled={!name.trim()}>
                创建
              </button>
            </div>
          </div>
        </form>
      </div>
    </>
  )
}
