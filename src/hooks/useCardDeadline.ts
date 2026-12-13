import { useEffect, useState } from 'react'

const isVisible = () => document.visibilityState === 'visible'

/**
 * Deadline for ONE card of a timed session (`durationMs` null = untimed: no deadline, no listeners).
 * Mount it in a component keyed by session + card, so every card starts with a fresh deadline and
 * nothing survives a card change or leaving the page.
 *
 * - The deadline is a wall-clock timestamp; remaining time is always `deadline - Date.now()`,
 *   never a count of ticks (background tabs throttle timers).
 * - A card that appears while the tab is hidden gets no deadline until the tab is visible.
 * - Expiry is a single setTimeout, re-checked on visibilitychange/pageshow because timers in
 *   hidden or frozen tabs can fire late. `onExpire(deadline)` records the timeout AT the deadline.
 */
export function useCardDeadline(durationMs: number | null, onExpire: (deadline: number) => void): number | null {
  const [deadline, setDeadline] = useState<number | null>(() => (durationMs !== null && isVisible() ? Date.now() + durationMs : null))

  // start the clock once the card is actually seen
  useEffect(() => {
    if (durationMs === null || deadline !== null) return
    const onVisible = () => {
      if (isVisible()) setDeadline(Date.now() + durationMs)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [deadline, durationMs])

  useEffect(() => {
    if (deadline === null) return
    let done = false
    let timer = 0
    const check = () => {
      if (done) return
      const left = deadline - Date.now()
      if (left > 0) {
        // woke up early (clock adjustments, clamping): wait for the rest
        window.clearTimeout(timer)
        timer = window.setTimeout(check, left)
        return
      }
      done = true
      onExpire(deadline)
    }
    timer = window.setTimeout(check, Math.max(0, deadline - Date.now()))
    const onVisible = () => {
      if (isVisible()) check()
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('pageshow', check)
    return () => {
      done = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('pageshow', check)
    }
  }, [deadline, onExpire])

  return deadline
}

/** Wall-clock "now" refreshed a few times per second while `active` — for the countdown display only. */
export function useTicker(active: boolean, everyMs = 250): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setNow(Date.now()), everyMs)
    return () => window.clearInterval(timer)
  }, [active, everyMs])
  return now
}
