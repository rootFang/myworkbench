import { useEffect, useRef, useState } from 'react'

const HOURS = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, '0'))
const MINUTES = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0'))

interface Props {
  value: string | null
  /** 打开选择器时的默认时间，如 08:00 / 17:30 */
  defaultTime: string
  onChange: (value: string) => void
  disabled?: boolean
}

function scrollToActive(container: HTMLDivElement | null) {
  if (!container) return
  const active = container.querySelector<HTMLElement>('.on')
  if (!active) return
  container.scrollTop = active.offsetTop - container.clientHeight / 2 + active.clientHeight / 2
}

export function TimePicker({ value, defaultTime, onChange, disabled = false }: Props) {
  const [open, setOpen] = useState(false)
  const [hour, setHour] = useState('08')
  const [minute, setMinute] = useState('00')
  const rootRef = useRef<HTMLDivElement>(null)
  const hourRef = useRef<HTMLDivElement>(null)
  const minuteRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    scrollToActive(hourRef.current)
    scrollToActive(minuteRef.current)
  }, [open])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [open])

  const openPicker = () => {
    if (disabled) return
    const [h, m] = (value ?? defaultTime).split(':')
    setHour(h ?? '08')
    setMinute(m ?? '00')
    setOpen(true)
  }

  const confirm = (nextHour = hour, nextMinute = minute) => {
    onChange(`${nextHour}:${nextMinute}`)
    setOpen(false)
  }

  return (
    <div className="time-picker" ref={rootRef}>
      <button
        type="button"
        className={`time-field${value ? '' : ' is-empty'}`}
        disabled={disabled}
        title={disabled ? '先选择日期' : undefined}
        onClick={() => {
          if (!open) openPicker()
        }}
        onDoubleClick={() => {
          if (open) confirm()
          else openPicker()
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && open) confirm()
          if (event.key === 'Escape') setOpen(false)
        }}
      >
        {value ?? '--:--'}
      </button>

      {open && (
        <div className="time-pop">
          <div className="time-cols">
            <div className="time-col" ref={hourRef}>
              {HOURS.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={item === hour ? 'on' : ''}
                  onClick={() => setHour(item)}
                >
                  {item}
                </button>
              ))}
            </div>
            <div className="time-col" ref={minuteRef}>
              {MINUTES.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={item === minute ? 'on' : ''}
                  onClick={() => {
                    setMinute(item)
                    confirm(hour, item)
                  }}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
          <div className="time-pop-foot">
            <span className="time-preview">
              {hour}:{minute}
            </span>
            {value ? (
              <button
                type="button"
                className="time-clear"
                onClick={() => {
                  onChange('')
                  setOpen(false)
                }}
              >
                清除
              </button>
            ) : (
              <span className="time-hint">点分钟确认</span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
