import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { cx } from '../../lib/cx.ts'
import { ToastContext, type ToastTone } from './context.ts'
import styles from './ToastProvider.module.css'

interface Toast {
  id: number
  message: string
  tone: ToastTone
}

const VISIBLE_MS = 6000
const MAX_TOASTS = 3

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(1)

  const notify = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = nextId.current++
    setToasts((current) => [...current.slice(-(MAX_TOASTS - 1)), { id, message, tone }])
  }, [])

  const dismiss = useCallback((id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)), [])

  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className={styles.region} role="status" aria-live="polite">
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(toast.id), VISIBLE_MS)
    return () => window.clearTimeout(timer)
  }, [toast.id, onDismiss])

  return (
    <div className={cx(styles.toast, styles[toast.tone])}>
      <span className="user-text">{toast.message}</span>
      <button type="button" className={styles.close} onClick={() => onDismiss(toast.id)} aria-label="بستن پیام">
        ×
      </button>
    </div>
  )
}
