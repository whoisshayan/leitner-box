import { CLOZE_PLACEHOLDER, type ClozeSegment } from '../domain/cloze.ts'
import { cx } from '../lib/cx.ts'
import styles from './ClozeText.module.css'

interface ClozeTextProps {
  segments: readonly ClozeSegment[]
  /** this blank is shown as […] (the question side of its card) */
  hiddenKey?: string | null
  /** this blank is shown filled in and emphasised (the answer side of its card) */
  revealedKey?: string | null
  /**
   * How the remaining blanks look. Default: highlighted when no blank is hidden or revealed
   * (the overview of a note), plain text inside a card, where only that card's blank matters (PRD §3.11).
   */
  otherBlanks?: 'highlight' | 'plain'
  className?: string
}

/**
 * A cloze note's sentence rendered from its parsed segments. Generic: the deck page shows every blank
 * highlighted, a card shows its own blank as […] on the question side and filled in on the answer side.
 * The root is a block-level <span> so it can sit inside a <p>, a heading or a button.
 */
export function ClozeText({ segments, hiddenKey = null, revealedKey = null, otherBlanks, className }: ClozeTextProps) {
  const others = otherBlanks ?? (hiddenKey === null && revealedKey === null ? 'highlight' : 'plain')

  return (
    <span className={cx(styles.text, 'user-text', className)} dir="auto">
      {segments.map((segment, index) => {
        const key = `${index}-${segment.kind}`
        if (segment.kind === 'text') return <span key={key}>{segment.text}</span>
        if (segment.key === hiddenKey) {
          return (
            <mark key={key} className={cx(styles.blank, styles.hidden)}>
              <span aria-hidden="true">{CLOZE_PLACEHOLDER}</span>
              <span className="visually-hidden">جای خالی</span>
            </mark>
          )
        }
        if (segment.key === revealedKey) {
          return (
            <mark key={key} className={cx(styles.blank, styles.revealed)}>
              {segment.answer}
            </mark>
          )
        }
        if (others === 'plain') return <span key={key}>{segment.answer}</span>
        return (
          <mark key={key} className={styles.blank}>
            {segment.answer}
          </mark>
        )
      })}
    </span>
  )
}
