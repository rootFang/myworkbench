import { addMonths, format } from 'date-fns'
import { useMemo, useState } from 'react'
import { PRIORITY_COLOR, WEEKDAYS } from '../lib/constants'
import { formatMonthTitle, fromISODate, monthGrid, toISODate, todayISO } from '../lib/dates'
import { sortedColumns, unscheduledCount } from '../lib/selectors'
import { useStore } from '../store/workspace'
import type { Task } from '../types'

export function CalendarView({ projectId }: { projectId: string }) {
  const ws = useStore((s) => s.ws)
  const openDrawer = useStore((s) => s.openDrawer)
  const addTask = useStore((s) => s.addTask)

  const [cursor, setCursor] = useState(() => new Date())
  const [addingDate, setAddingDate] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [expanded, setExpanded] = useState<string | null>(null)

  const columns = sortedColumns(ws, projectId)
  const targetColumn = columns.find((c) => !c.isDone) ?? columns[0]
  const unscheduled = unscheduledCount(ws, projectId)

  const byDate = useMemo(() => {
    const map = new Map<string, Task[]>()
    for (const task of ws.tasks) {
      if (task.projectId !== projectId || !task.dueDate) continue
      const list = map.get(task.dueDate) ?? []
      list.push(task)
      map.set(task.dueDate, list)
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          Number(Boolean(a.completedAt)) - Number(Boolean(b.completedAt)) ||
          (a.dueTime ?? '99:99').localeCompare(b.dueTime ?? '99:99') ||
          b.priority - a.priority,
      )
    }
    return map
  }, [ws.tasks, projectId])

  const cells = monthGrid(cursor.getFullYear(), cursor.getMonth())
  const today = todayISO()

  const submit = () => {
    if (!addingDate || !draft.trim() || !targetColumn) return
    addTask(targetColumn.id, draft, addingDate)
    setDraft('')
    setAddingDate(null)
  }

  const expandedTasks = expanded ? (byDate.get(expanded) ?? []) : []

  return (
    <div className="calendar-view">
      <div className="cal-head">
        <div className="cal-nav">
          <button type="button" aria-label="上个月" onClick={() => setCursor(addMonths(cursor, -1))}>
            ‹
          </button>
          <span className="cal-title">{formatMonthTitle(cursor)}</span>
          <button type="button" aria-label="下个月" onClick={() => setCursor(addMonths(cursor, 1))}>
            ›
          </button>
          <button type="button" className="cal-today" onClick={() => setCursor(new Date())}>
            今天
          </button>
        </div>
        {unscheduled > 0 && <span className="cal-hint">{unscheduled} 条任务未排期</span>}
      </div>

      {addingDate && (
        <form
          className="cal-add-bar"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <span className="cal-add-date">
            {format(fromISODate(addingDate), 'M月d日')} 添加任务
          </span>
          <input
            autoFocus
            value={draft}
            placeholder="任务标题，回车创建"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setDraft('')
                setAddingDate(null)
              }
            }}
          />
          <button type="submit" className="btn primary" disabled={!draft.trim()}>
            创建
          </button>
          <button type="button" className="btn ghost" onClick={() => setAddingDate(null)}>
            取消
          </button>
        </form>
      )}

      <div className="cal-weekdays">
        {WEEKDAYS.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>

      <div className="cal-grid">
        {cells.map((date) => {
          const iso = toISODate(date)
          const list = byDate.get(iso) ?? []
          const inMonth = date.getMonth() === cursor.getMonth()
          return (
            <div
              key={iso}
              className={`cal-cell${inMonth ? '' : ' muted'}${iso === today ? ' today' : ''}`}
            >
              <div className="cal-cell-head">
                <span className="cal-day">{date.getDate()}</span>
                <button
                  type="button"
                  className="cal-add"
                  title="在这一天添加任务"
                  onClick={() => {
                    setAddingDate(iso)
                    setDraft('')
                  }}
                >
                  +
                </button>
              </div>
              <div className="cal-tasks">
                {list.slice(0, 3).map((task) => (
                  <button
                    key={task.id}
                    type="button"
                    className={`cal-chip${task.completedAt ? ' done' : ''}`}
                    style={{ borderLeftColor: PRIORITY_COLOR[task.priority] }}
                    onClick={() => openDrawer(task.id)}
                    title={task.dueTime ? `${task.dueTime} ${task.title}` : task.title}
                  >
                    {task.dueTime && <em className="cal-chip-time">{task.dueTime}</em>}
                    {task.title}
                  </button>
                ))}
                {list.length > 3 && (
                  <button type="button" className="cal-more" onClick={() => setExpanded(iso)}>
                    +{list.length - 3} 更多
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {expanded && (
        <>
          <div className="modal-backdrop" onClick={() => setExpanded(null)} />
          <div className="day-panel">
            <header>
              <h3>{format(fromISODate(expanded), 'M月d日')}</h3>
              <button type="button" className="icon-btn" onClick={() => setExpanded(null)}>
                ×
              </button>
            </header>
            <div className="day-list">
              {expandedTasks.map((task) => (
                <button
                  key={task.id}
                  type="button"
                  className={`day-row${task.completedAt ? ' done' : ''}`}
                  onClick={() => {
                    setExpanded(null)
                    openDrawer(task.id)
                  }}
                >
                  <i style={{ background: PRIORITY_COLOR[task.priority] }} />
                  {task.dueTime && <em className="day-row-time">{task.dueTime}</em>}
                  <span>{task.title}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}

    </div>
  )
}
