import type { ReactNode } from 'react'
import styles from './PageHeader.module.css'

interface PageHeaderProps {
  title: string
  /** one short line under the title */
  description?: ReactNode
  /** buttons/links aligned to the end of the header */
  actions?: ReactNode
  /** e.g. a "back to decks" link above the title */
  back?: ReactNode
}

export function PageHeader({ title, description, actions, back }: PageHeaderProps) {
  return (
    <header className={styles.header}>
      {back ? <div className={styles.back}>{back}</div> : null}
      <div className={styles.main}>
        <div className={styles.text}>
          <h1 className="user-text" dir="auto">
            {title}
          </h1>
          {description ? <p className={styles.description}>{description}</p> : null}
        </div>
        {actions ? <div className={styles.actions}>{actions}</div> : null}
      </div>
    </header>
  )
}
