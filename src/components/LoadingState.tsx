import styles from './LoadingState.module.css'

/** Shown while a page chunk or a file is loading. */
export function LoadingState({ label = 'در حال بارگذاری…' }: { label?: string }) {
  return (
    <div className={styles.loading} role="status" aria-live="polite">
      <span className={styles.cards} aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      <span>{label}</span>
    </div>
  )
}
