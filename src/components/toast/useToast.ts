import { useContext } from 'react'
import { ToastContext, type NotifyFn } from './context.ts'

/** Short confirmation or problem message that does not need its own place on the page. */
export function useToast(): NotifyFn {
  const notify = useContext(ToastContext)
  if (!notify) throw new Error('useToast must be used inside <ToastProvider>')
  return notify
}
