import type { ReactNode } from 'react'
import { cx } from '../lib/cx.ts'
import styles from './Notice.module.css'

type Tone = 'error' | 'warning' | 'info' | 'success'

interface NoticeProps {
  tone: Tone
  title?: string
  children?: ReactNode
  onDismiss?: () => void
  /** extra controls (e.g. "download backup") */
  actions?: ReactNode
}

/** Inline message box. Errors are announced immediately; other tones politely. */
export function Notice({ tone, title, children, onDismiss, actions }: NoticeProps) {
  return (
    <div className={cx(styles.notice, styles[tone])} role={tone === 'error' ? 'alert' : 'status'}>
      <div className={styles.content}>
        {title ? <p className={styles.title}>{title}</p> : null}
        {children ? <div className={styles.body}>{children}</div> : null}
        {actions ? <div className="row">{actions}</div> : null}
      </div>
      {onDismiss ? (
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDismiss}>
          بستن
        </button>
      ) : null}
    </div>
  )
}
