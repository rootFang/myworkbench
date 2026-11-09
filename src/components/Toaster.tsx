import { useStore } from '../store/workspace'

export function Toaster() {
  const toast = useStore((s) => s.toast)
  if (!toast) return null
  return (
    <div className={`toast ${toast.tone}`} role="status" key={toast.id}>
      {toast.message}
    </div>
  )
}
