import { useStore } from '../store/workspace'

export function Toaster() {
  const toast = useStore((s) => s.toast)
  if (!toast) return null
  return (
    <div className={`toast ${toast.tone}`} role="status" key={toast.id}>
      <span>{toast.message}</span>
      {toast.action && (
        <button type="button" className="toast-action" onClick={toast.action.onClick}>
          {toast.action.label}
        </button>
      )}
    </div>
  )
}
