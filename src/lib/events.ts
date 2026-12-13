import type { MouseEvent } from 'react'

/**
 * For submit buttons whose form resets or whose button is swapped in place after a click: the second
 * click of a double click must not submit again (an empty draft, or the next question unseen).
 * Keyboard activation has detail 0 and is never blocked.
 */
export function preventRepeatClick(event: MouseEvent<HTMLButtonElement>): void {
  if (event.detail > 1) event.preventDefault()
}
