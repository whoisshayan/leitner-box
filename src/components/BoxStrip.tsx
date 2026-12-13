import { BOXES } from '../domain/leitner.ts'
import type { BoxNumber } from '../domain/types.ts'
import { cx } from '../lib/cx.ts'
import { formatNumber } from '../lib/format.ts'
import styles from './BoxStrip.module.css'

interface BoxStripProps {
  byBox: Readonly<Record<BoxNumber, number>>
  compact?: boolean
}

/**
 * The deck as a physical Leitner box: five compartments, each wider than the last
 * (later boxes hold cards for longer), showing how many cards sit in each.
 */
export function BoxStrip({ byBox, compact = false }: BoxStripProps) {
  const label = BOXES.map((box) => `جعبه ${formatNumber(box)}: ${formatNumber(byBox[box])}`).join('، ')
  return (
    <div className={cx(styles.strip, compact && styles.compact)} role="img" aria-label={label}>
      {BOXES.map((box) => (
        <div key={box} className={cx(styles.slot, byBox[box] > 0 && styles.filled)} data-box={box}>
          <span className={styles.count}>{formatNumber(byBox[box])}</span>
          {compact ? null : <span className={styles.name}>جعبه {formatNumber(box)}</span>}
        </div>
      ))}
    </div>
  )
}
