import { useSyncExternalStore } from 'react'

/**
 * Display clock (due counts, "in 5 minutes") as a tiny external store.
 *
 * It ticks every few seconds while something is subscribed and when the tab becomes visible.
 * Action creators call `touchClock(now)` with the same timestamp they put in the action, so a
 * card created a moment ago (due "now") is never compared against a stale clock.
 * Event handlers still read Date.now() themselves at the moment the user acts.
 */

const TICK_MS = 10_000

let current = Date.now()
const listeners = new Set<() => void>()
let stop: (() => void) | null = null

export function touchClock(now: number = Date.now()): void {
  if (now <= current) return
  current = now
  for (const listener of listeners) listener()
}

function start(): () => void {
  const tick = () => touchClock()
  const timer = window.setInterval(tick, TICK_MS)
  const onVisible = () => {
    if (document.visibilityState === 'visible') tick()
  }
  document.addEventListener('visibilitychange', onVisible)
  return () => {
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisible)
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!stop) {
    touchClock()
    stop = start()
  }
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0 && stop) {
      stop()
      stop = null
    }
  }
}

const getSnapshot = () => current

export function useNow(): number {
  return useSyncExternalStore(subscribe, getSnapshot)
}
