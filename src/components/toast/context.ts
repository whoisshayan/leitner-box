import { createContext } from 'react'

export type ToastTone = 'info' | 'success' | 'error'

export type NotifyFn = (message: string, tone?: ToastTone) => void

export const ToastContext = createContext<NotifyFn | null>(null)
