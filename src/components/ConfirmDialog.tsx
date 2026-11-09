import { useEffect, useState } from 'react'
import { useStore } from '../store/workspace'

export function ConfirmDialog() {
  const state = useStore((s) => s.confirm)
  const closeConfirm = useStore((s) => s.closeConfirm)
  const [text, setText] = useState('')

  useEffect(() => {
    setText('')
    if (state?.requireText) {
      const timer = window.setTimeout(() => {
        document.querySelector<HTMLInputElement>('.confirm-input')?.focus()
      }, 40)
      return () => window.clearTimeout(timer)
    }
    return undefined
  }, [state])

  if (!state) return null
  const blocked = Boolean(state.requireText) && text.trim() !== state.requireText

  return (
    <>
      <div className="modal-backdrop" onClick={closeConfirm} />
      <div className="confirm-dialog" role="alertdialog" aria-label={state.title}>
        <h3>{state.title}</h3>
        <p>{state.message}</p>
        {state.requireText && (
          <label className="confirm-require">
            <span>
              请输入「{state.requireText}」以确认
            </span>
            <input
              className="confirm-input"
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
          </label>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={closeConfirm}>
            取消
          </button>
          <button
            type="button"
            className={`btn ${state.danger ? 'danger' : 'primary'}`}
            disabled={blocked}
            onClick={() => {
              state.onConfirm()
              closeConfirm()
            }}
          >
            {state.confirmText ?? '确认'}
          </button>
        </div>
      </div>
    </>
  )
}
