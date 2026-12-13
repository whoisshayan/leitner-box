import { useContext } from 'react'
import { ConfirmContext, type ConfirmFn } from './context.ts'

/** `if (await confirm({ title, confirmLabel, danger: true })) …` */
export function useConfirm(): ConfirmFn {
  const confirm = useContext(ConfirmContext)
  if (!confirm) throw new Error('useConfirm must be used inside <ConfirmProvider>')
  return confirm
}
