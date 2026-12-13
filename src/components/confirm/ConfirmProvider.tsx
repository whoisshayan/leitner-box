import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { cx } from '../../lib/cx.ts'
import { ConfirmContext, type ConfirmOptions } from './context.ts'
import styles from './ConfirmProvider.module.css'

/**
 * One in-app confirmation dialog built on <dialog> (focus trap, Esc, backdrop for free).
 * Unlike window.confirm it does not block the event loop, so timers keep their real deadlines.
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const resolverRef = useRef<((confirmed: boolean) => void) | null>(null)
  const [request, setRequest] = useState<ConfirmOptions | null>(null)

  const confirm = useCallback(
    (options: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        resolverRef.current?.(false) // a newer request cancels an unanswered one
        resolverRef.current = resolve
        setRequest(options)
      }),
    [],
  )

  useEffect(() => {
    const dialog = dialogRef.current
    if (request && dialog && !dialog.open) dialog.showModal()
  }, [request])

  const settle = useCallback((confirmed: boolean) => {
    const resolve = resolverRef.current
    resolverRef.current = null
    if (dialogRef.current?.open) dialogRef.current.close()
    setRequest(null)
    resolve?.(confirmed)
  }, [])

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <dialog
        ref={dialogRef}
        className={styles.dialog}
        aria-labelledby="confirm-title"
        onCancel={(event) => {
          event.preventDefault()
          settle(false)
        }}
      >
        {request ? (
          <div className={styles.body}>
            <h2 id="confirm-title" className={styles.title}>
              {request.title}
            </h2>
            {request.message ? <p className={cx(styles.message, 'user-text')}>{request.message}</p> : null}
            <div className={styles.actions}>
              <button type="button" className={cx('btn', request.danger ? 'btn-danger' : 'btn-primary')} onClick={() => settle(true)} autoFocus={!request.danger}>
                {request.confirmLabel}
              </button>
              <button type="button" className="btn btn-secondary" onClick={() => settle(false)} autoFocus={request.danger}>
                {request.cancelLabel ?? 'انصراف'}
              </button>
            </div>
          </div>
        ) : null}
      </dialog>
    </ConfirmContext.Provider>
  )
}
