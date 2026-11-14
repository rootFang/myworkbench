import { addMonths, format } from 'date-fns'
import { useMemo, useState } from 'react'
import { DEFAULT_DUE_TIME, PRIORITY_COLOR, WEEKDAYS } from '../lib/constants'
import { formatMonthTitle, fromISODate, monthGrid, toISODate, todayISO } from '../lib/dates'
import { projectedOccurrences } from '../lib/recurrence'
import { repeatSummary } from '../lib/repeat'
import { sortedColumns, unscheduledCount } from '../lib/selectors'
import { useStore } from '../store/workspace'
import type { Task } from '../types'

interface CalendarItem {
  task: Task
  projected: boolean
  summary: string
}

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
  const today = todayISO()

  const cells = useMemo(
    () => monthGrid(cursor.getFullYear(), cursor.getMonth()),
    [cursor],
  )

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarItem[]>()
    for (const task of ws.tasks) {
      if (task.projectId !== projectId || !task.dueDate) continue
      const list = map.get(task.dueDate) ?? []
      list.push({ task, projected: false, summary: '' })
      map.set(task.dueDate, list)
    }

    const start = cells[0] ? toISODate(cells[0]) : today
    const end = cells[cells.length - 1] ? toISODate(cells[cells.length - 1]) : today
    for (const occurrence of projectedOccurrences(ws, projectId, start, end, today)) {
      const list = map.get(occurrence.date) ?? []
      list.push({ task: occurrence.task, projected: true, summary: occurrence.summary })
      map.set(occurrence.date, list)
    }

    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          Number(a.projected) - Number(b.projected) ||
          Number(Boolean(a.task.completedAt)) - Number(Boolean(b.task.completedAt)) ||
          (a.task.dueTime ?? '99:99').localeCompare(b.task.dueTime ?? '99:99') ||
          b.task.priority - a.task.priority,
      )
    }
    return map
  }, [ws, projectId, cells, today])

  const submit = () => {
    if (!addingDate || !draft.trim() || !targetColumn) return
    addTask(targetColumn.id, draft, addingDate, DEFAULT_DUE_TIME)
    setDraft('')
    setAddingDate(null)
  }

  const expandedItems = expanded ? (byDate.get(expanded) ?? []) : []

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
                {list.slice(0, 3).map((item) => (
                  <button
                    key={`${item.task.id}-${item.projected ? 'p' : 'r'}`}
                    type="button"
                    className={`cal-chip${item.projected ? ' projected' : ''}${
                      !item.projected && item.task.completedAt ? ' done' : ''
                    }`}
                    style={{ borderLeftColor: PRIORITY_COLOR[item.task.priority] }}
                    onClick={() => openDrawer(item.task.id)}
                    title={
                      item.projected
                        ? `重复任务 · ${item.summary}（当前 ${item.task.dueDate ?? ''}）`
                        : item.task.dueTime
                          ? `${item.task.dueTime} ${item.task.title}`
                          : item.task.title
                    }
                  >
                    {item.projected ? (
                      <em className="cal-chip-repeat">↻</em>
                    ) : (
                      item.task.dueTime && <em className="cal-chip-time">{item.task.dueTime}</em>
                    )}
                    {item.task.title}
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
              {expandedItems.map((item) => (
                <button
                  key={`${item.task.id}-${item.projected ? 'p' : 'r'}`}
                  type="button"
                  className={`day-row${item.projected ? ' projected' : ''}${
                    !item.projected && item.task.completedAt ? ' done' : ''
                  }`}
                  onClick={() => {
                    setExpanded(null)
                    openDrawer(item.task.id)
                  }}
                >
                  <i style={{ background: PRIORITY_COLOR[item.task.priority] }} />
                  {item.projected ? (
                    <em className="day-row-time">↻ {repeatSummary(item.task.repeat)}</em>
                  ) : (
                    item.task.dueTime && <em className="day-row-time">{item.task.dueTime}</em>
                  )}
                  <span>{item.task.title}</span>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
