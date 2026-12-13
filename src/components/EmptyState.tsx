import type { ReactNode } from 'react'
import styles from './EmptyState.module.css'

interface EmptyStateProps {
  title: string
  children?: ReactNode
  /** the one thing to do next */
  action?: ReactNode
}

/** An empty screen is an invitation to act: say what is missing and offer the next step. */
export function EmptyState({ title, children, action }: EmptyStateProps) {
  return (
    <section className={styles.empty}>
      <div className={styles.slots} aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
        <span />
      </div>
      <h2 className={styles.title}>{title}</h2>
      {children ? <div className={styles.body}>{children}</div> : null}
      {action ? <div className={styles.action}>{action}</div> : null}
    </section>
  )
}
