import { addMonths, format } from 'date-fns'
import { useMemo, useState } from 'react'
import { PRIORITY_COLOR, WEEKDAYS } from '../lib/constants'
import { addDaysISO, formatMonthTitle, fromISODate, monthGrid, toISODate, todayISO } from '../lib/dates'
import { projectedOccurrences } from '../lib/recurrence'
import { repeatSummary } from '../lib/repeat'
import { buildDayBlocks, calendarPlacements, calendarSortTime, calendarTimeLabel, type CalendarMarker } from '../lib/schedule'
import { sortedColumns, unscheduledCount } from '../lib/selectors'
import { useStore } from '../store/workspace'
import type { Task } from '../types'

interface CalendarItem {
  task: Task
  projected: boolean
  summary: string
  /** 跨天任务在开始日/结束日的标记 */
  marker: CalendarMarker
}

const DAY_HOURS = [8, 10, 12, 14, 16, 18]
const WEEKDAY_SHORT = ['日', '一', '二', '三', '四', '五', '六']

function dayTitle(iso: string): string {
  const date = fromISODate(iso)
  return `${format(date, 'M月d日')} 周${WEEKDAY_SHORT[date.getDay()]}`
}

function DayTimeline({
  date,
  tasks,
  onOpen,
  onAdd,
}: {
  date: string
  tasks: Task[]
  onOpen: (taskId: string) => void
  onAdd: () => void
}) {
  const blocks = useMemo(() => buildDayBlocks(tasks, date), [tasks, date])

  return (
    <div className="day-view">
      <div className="day-view-head">
        <span className="day-range">08:00–18:00 · 只显示工作时段</span>
        <span className="day-count">{blocks.length} 个任务</span>
        <button type="button" className="btn ghost" onClick={onAdd}>
          + 添加任务
        </button>
      </div>
      <div className="day-timeline">
        <div className="day-hours">
          {DAY_HOURS.map((hour) => (
            <span key={hour} style={{ top: `${((hour - 8) / 10) * 100}%` }}>
              {String(hour).padStart(2, '0')}:00
            </span>
          ))}
        </div>
        <div className="day-track">
          {Array.from({ length: 11 }, (_, index) => (
            <i key={index} className="day-line" style={{ top: `${(index / 10) * 100}%` }} />
          ))}
          {blocks.length === 0 && (
            <div className="day-empty">这一天没有安排在 08:00–18:00 的任务。</div>
          )}
          {blocks.map((block) => {
            const top = (block.startMin / 600) * 100
            const height = ((block.endMin - block.startMin) / 600) * 100
            const left = (block.column / block.columns) * 100
            const width = 100 / block.columns
            const marker =
              block.crossDay && !block.task.repeat
                ? block.task.startDate === date
                  ? 'start'
                  : block.task.dueDate === date
                    ? 'end'
                    : 'span'
                : null
            const markerText =
              marker === 'start'
                ? '开始'
                : marker === 'end'
                  ? '结束'
                  : marker === 'span'
                    ? '跨天'
                    : null
            return (
              <button
                key={block.task.id}
                type="button"
                className={`day-block${block.task.completedAt ? ' done' : ''}`}
                style={{
                  top: `${top}%`,
                  height: `${Math.max(height, 5)}%`,
                  left: `calc(${left}% + 2px)`,
                  width: `calc(${width}% - 4px)`,
                  borderLeftColor: PRIORITY_COLOR[block.task.priority],
                }}
                onClick={() => onOpen(block.task.id)}
                title={`${block.task.title} · ${block.startLabel}–${block.endLabel}`}
              >
                <span className="day-block-time">
                  {markerText && <em className={`day-block-mark ${marker}`}>{markerText}</em>}
                  {block.startLabel}–{block.endLabel}
                </span>
                <span className="day-block-title">{block.task.title}</span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export function CalendarView({ projectId }: { projectId: string }) {
  const ws = useStore((s) => s.ws)
  const openDrawer = useStore((s) => s.openDrawer)
  const openComposer = useStore((s) => s.openComposer)

  const [cursor, setCursor] = useState(() => new Date())
  const [mode, setMode] = useState<'month' | 'day'>('month')
  const [selectedDay, setSelectedDay] = useState(todayISO)
  const [expanded, setExpanded] = useState<string | null>(null)

  const columns = sortedColumns(ws, projectId)
  const targetColumn = columns.find((c) => !c.isDone) ?? columns[0]
  const unscheduled = unscheduledCount(ws, projectId)
  const today = todayISO()
  const projectTasks = ws.tasks.filter((task) => task.projectId === projectId)

  const cells = useMemo(
    () => monthGrid(cursor.getFullYear(), cursor.getMonth()),
    [cursor],
  )

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarItem[]>()
    for (const task of ws.tasks) {
      if (task.projectId !== projectId) continue
      for (const placement of calendarPlacements(task)) {
        const list = map.get(placement.date) ?? []
        list.push({ task, projected: false, summary: '', marker: placement.marker })
        map.set(placement.date, list)
      }
    }

    const start = cells[0] ? toISODate(cells[0]) : today
    const end = cells[cells.length - 1] ? toISODate(cells[cells.length - 1]) : today
    for (const occurrence of projectedOccurrences(ws, projectId, start, end, today)) {
      const list = map.get(occurrence.date) ?? []
      list.push({ task: occurrence.task, projected: true, summary: occurrence.summary, marker: null })
      map.set(occurrence.date, list)
    }

    for (const list of map.values()) {
      list.sort((a, b) => {
        const ta = a.projected
          ? (a.task.dueTime ?? '99:99')
          : calendarSortTime(a.task, a.marker)
        const tb = b.projected
          ? (b.task.dueTime ?? '99:99')
          : calendarSortTime(b.task, b.marker)
        if (ta !== tb) return ta.localeCompare(tb)
        return (
          Number(a.projected) - Number(b.projected) ||
          Number(Boolean(a.task.completedAt)) - Number(Boolean(b.task.completedAt)) ||
          b.task.priority - a.task.priority
        )
      })
    }
    return map
  }, [ws, projectId, cells, today])

  const shift = (delta: number) => {
    if (mode === 'month') setCursor(addMonths(cursor, delta))
    else setSelectedDay(addDaysISO(selectedDay, delta))
  }

  const goToday = () => {
    setCursor(new Date())
    setSelectedDay(today)
  }

  const expandedItems = expanded ? (byDate.get(expanded) ?? []) : []

  return (
    <div className="calendar-view">
      <div className="cal-head">
        <div className="cal-nav">
          <button type="button" aria-label="上一页" onClick={() => shift(-1)}>
            ‹
          </button>
          <span className="cal-title">
            {mode === 'month' ? formatMonthTitle(cursor) : dayTitle(selectedDay)}
          </span>
          <button type="button" aria-label="下一页" onClick={() => shift(1)}>
            ›
          </button>
          <button type="button" className="cal-today" onClick={goToday}>
            今天
          </button>
          <div className="cal-mode" role="group" aria-label="日历视图">
            <button
              type="button"
              className={mode === 'month' ? 'on' : ''}
              onClick={() => setMode('month')}
            >
              月
            </button>
            <button
              type="button"
              className={mode === 'day' ? 'on' : ''}
              onClick={() => setMode('day')}
            >
              日
            </button>
          </div>
        </div>
        {unscheduled > 0 && <span className="cal-hint">{unscheduled} 条任务未排期</span>}
      </div>

      {mode === 'month' ? (
        <>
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
                    <button
                      type="button"
                      className="cal-day"
                      title="打开这一天的日视图"
                      onClick={() => {
                        setSelectedDay(iso)
                        setMode('day')
                      }}
                    >
                      {date.getDate()}
                    </button>
                    <button
                      type="button"
                      className="cal-add"
                      title="在这一天添加任务"
                      onClick={() => {
                        if (targetColumn) openComposer(targetColumn.id, iso)
                      }}
                    >
                      +
                    </button>
                  </div>
                  <div className="cal-tasks">
                    {list.slice(0, 3).map((item) => {
                      const markerText =
                        item.marker === 'start' ? '开始' : item.marker === 'end' ? '结束' : null
                      const time = item.projected
                        ? null
                        : calendarTimeLabel(item.task, item.marker)
                      return (
                        <button
                          key={`${item.task.id}-${item.projected ? 'p' : 'r'}-${item.marker ?? 'one'}`}
                          type="button"
                          className={`cal-chip${item.projected ? ' projected' : ''}${
                            !item.projected && item.task.completedAt ? ' done' : ''
                          }`}
                          style={{ borderLeftColor: PRIORITY_COLOR[item.task.priority] }}
                          onClick={() => openDrawer(item.task.id)}
                          title={
                            item.projected
                              ? `重复任务 · ${item.summary}（当前 ${item.task.dueDate ?? ''}）`
                              : `${markerText ? `${markerText} ` : ''}${time ?? ''} ${item.task.title}`.trim()
                          }
                        >
                          {item.projected ? (
                            <em className="cal-chip-repeat">↻</em>
                          ) : (
                            <>
                              {markerText && (
                                <em className={`cal-chip-mark ${item.marker}`}>{markerText}</em>
                              )}
                              {time && <em className="cal-chip-time">{time}</em>}
                            </>
                          )}
                          {item.task.title}
                        </button>
                      )
                    })}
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
        </>
      ) : (
        <DayTimeline
          date={selectedDay}
          tasks={projectTasks}
          onOpen={openDrawer}
          onAdd={() => {
            if (targetColumn) openComposer(targetColumn.id, selectedDay)
          }}
        />
      )}

      {expanded && mode === 'month' && (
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
              {expandedItems.map((item) => {
                const markerText =
                  item.marker === 'start' ? '开始' : item.marker === 'end' ? '结束' : null
                const time = item.projected
                  ? item.task.dueTime
                  : calendarTimeLabel(item.task, item.marker)
                return (
                  <button
                    key={`${item.task.id}-${item.projected ? 'p' : 'r'}-${item.marker ?? 'one'}`}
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
                      <>
                        {markerText && (
                          <em className={`day-row-mark ${item.marker}`}>{markerText}</em>
                        )}
                        {time && <em className="day-row-time">{time}</em>}
                      </>
                    )}
                    <span>{item.task.title}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
