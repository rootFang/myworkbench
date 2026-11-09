import { addMonths, format } from 'date-fns'
import { useState } from 'react'
import { WEEKDAYS } from '../lib/constants'
import { formatMonthTitle, fromISODate, monthGrid, toISODate, todayISO } from '../lib/dates'
import {
  dayKind,
  entryFor,
  entryMinutes,
  formatDuration,
  monthStats,
  weekdayOf,
} from '../lib/worktime'
import { useStore } from '../store/workspace'
import type { DayKind } from '../types'
import { TimePicker } from './TimePicker'
import './timesheet.css'

function DayDialog({ date, onClose }: { date: string; onClose: () => void }) {
  const timesheet = useStore((s) => s.ws.timesheet)
  const upsert = useStore((s) => s.upsertWorkEntry)
  const remove = useStore((s) => s.deleteWorkEntry)
  const setOverride = useStore((s) => s.setDayOverride)

  const entry = entryFor(timesheet, date)
  const override = timesheet.overrides[date]
  const kind = dayKind(timesheet, date)
  const weekday = weekdayOf(date)

  const [start, setStart] = useState(entry?.start ?? '')
  const [end, setEnd] = useState(entry?.end ?? '')
  const [note, setNote] = useState(entry?.note ?? '')

  const minutes = entryMinutes({ start: start || null, end: end || null }, timesheet.rules, weekday)
  const invalid = Boolean(start && end && end <= start)

  const save = () => {
    upsert(date, { start: start || null, end: end || null, note })
    onClose()
  }

  const removeEntry = () => {
    remove(date)
    onClose()
  }

  return (
    <>
      <div className="modal-backdrop" onClick={onClose} />
      <div className="ts-dialog" role="dialog" aria-label="打卡记录">
        <header className="ts-dialog-head">
          <div className="ts-dialog-title">
            <h3>{format(fromISODate(date), 'M月d日')}</h3>
            <span className="muted">周{WEEKDAYS[weekday - 1]}</span>
            <span className={`ts-badge ${kind}`}>{kind === 'workday' ? '工作日' : '休息日'}</span>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            ×
          </button>
        </header>

        <div className="ts-dialog-body">
          <div className="ts-kind-row">
            <span className="field-label">这天算</span>
            <div className="segmented">
              {(
                [
                  ['auto', '默认'],
                  ['workday', '工作日'],
                  ['rest', '休息日'],
                ] as Array<[DayKind | 'auto', string]>
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className={(override ?? 'auto') === value ? 'on' : ''}
                  onClick={() => setOverride(date, value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="ts-time-row">
            <label>
              <span className="field-label">上班</span>
              <TimePicker value={start || null} defaultTime="08:00" onChange={setStart} />
            </label>
            <label>
              <span className="field-label">下班</span>
              <TimePicker value={end || null} defaultTime="17:30" onChange={setEnd} />
            </label>
          </div>

          <label className="field">
            <span className="field-label">备注</span>
            <input
              className="ts-note"
              value={note}
              placeholder="可选，如：外勤 / 半天假"
              onChange={(event) => setNote(event.target.value)}
            />
          </label>

          <div className={`ts-preview${invalid ? ' invalid' : ''}`}>
            {invalid
              ? '下班时间需要晚于上班时间'
              : minutes > 0
                ? `${formatDuration(minutes)} · ${kind === 'workday' ? '计入工时' : '计入加班'}`
                : '还没有完整的打卡时间'}
          </div>
        </div>

        <footer className="ts-dialog-foot">
          {entry && (
            <button type="button" className="btn danger-ghost" onClick={removeEntry}>
              删除记录
            </button>
          )}
          <button type="button" className="btn ghost" onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn primary" onClick={save} disabled={invalid}>
            保存
          </button>
        </footer>
      </div>
    </>
  )
}

export function TimesheetView() {
  const timesheet = useStore((s) => s.ws.timesheet)
  const [cursor, setCursor] = useState(() => new Date())
  const [editing, setEditing] = useState<string | null>(null)

  const today = todayISO()
  const stats = monthStats(timesheet, cursor.getFullYear(), cursor.getMonth(), today)
  const cells = monthGrid(cursor.getFullYear(), cursor.getMonth())
  const dailyTarget = timesheet.rules.dailyHours * 60

  const gap =
    stats.gapMinutes > 0
      ? formatDuration(stats.gapMinutes)
      : stats.gapMinutes < 0
        ? `超出 ${formatDuration(-stats.gapMinutes)}`
        : '持平'

  return (
    <div className="ts-view">
      <header className="ts-head">
        <div className="ts-nav">
          <button type="button" aria-label="上个月" onClick={() => setCursor(addMonths(cursor, -1))}>
            ‹
          </button>
          <span className="ts-title">{formatMonthTitle(cursor)}</span>
          <button type="button" aria-label="下个月" onClick={() => setCursor(addMonths(cursor, 1))}>
            ›
          </button>
          <button type="button" className="ts-today" onClick={() => setCursor(new Date())}>
            今天
          </button>
        </div>
        <span className="ts-hint">工作日 8:00 起算 · 12:30–14:00 不计 · 周五至周日不扣 17:30–18:00</span>
      </header>

      <div className="ts-summary">
        <div className="ts-chip">
          <span className="ts-chip-label">应出勤</span>
          <strong>
            {stats.elapsedWorkdays} / {stats.monthWorkdays} 天
          </strong>
        </div>
        <div className="ts-chip">
          <span className="ts-chip-label">实际工时</span>
          <strong>{formatDuration(stats.workMinutes)}</strong>
        </div>
        <div className={`ts-chip${stats.gapMinutes > 0 ? ' warn' : ''}`}>
          <span className="ts-chip-label">缺口</span>
          <strong>{gap}</strong>
        </div>
        <div className="ts-chip">
          <span className="ts-chip-label">加班</span>
          <strong>
            {formatDuration(stats.overtimeMinutes)}
            {stats.overtimeDays > 0 ? ` · ${stats.overtimeDays} 天` : ''}
          </strong>
        </div>
      </div>

      <div className="ts-weekdays">
        {WEEKDAYS.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>

      <div className="ts-grid">
        {cells.map((date) => {
          const iso = toISODate(date)
          const inMonth = date.getMonth() === cursor.getMonth()
          const entry = entryFor(timesheet, iso)
          const kind = dayKind(timesheet, iso)
          const minutes = entry ? entryMinutes(entry, timesheet.rules, weekdayOf(iso)) : 0
          const level =
            kind === 'rest'
              ? minutes > 0
                ? 'overtime'
                : 'rest'
              : minutes === 0
                ? 'empty'
                : minutes >= dailyTarget
                  ? 'full'
                  : 'partial'

          return (
            <button
              key={iso}
              type="button"
              className={`ts-cell ${level}${inMonth ? '' : ' out'}${iso === today ? ' today' : ''}`}
              onClick={() => setEditing(iso)}
            >
              <span className="ts-date">{date.getDate()}</span>
              {inMonth && (
                <span className="ts-value">
                  {kind === 'rest'
                    ? minutes > 0
                      ? `加 ${formatDuration(minutes)}`
                      : '休'
                    : minutes > 0
                      ? formatDuration(minutes)
                      : '—'}
                </span>
              )}
              {inMonth && entry?.note && <span className="ts-note-dot" title={entry.note} />}
            </button>
          )
        })}
      </div>

      {editing && <DayDialog key={editing} date={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
