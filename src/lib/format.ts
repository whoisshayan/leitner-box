/**
 * Persian display formatting. Every function tolerates bad input (NaN, out-of-range dates)
 * because Intl.DateTimeFormat#format throws a RangeError on an invalid Date.
 */

const MAX_DATE_MS = 8.64e15

const integerFormat = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 0 })
const percentFormat = new Intl.NumberFormat('fa-IR', { style: 'percent', maximumFractionDigits: 0 })
const dateTimeFormat = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' })
const timeFormat = new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit' })
const relativeFormat = new Intl.RelativeTimeFormat('fa', { numeric: 'auto' })

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

function isValidTime(ms: number): boolean {
  return Number.isFinite(ms) && Math.abs(ms) <= MAX_DATE_MS
}

export function formatNumber(value: number): string {
  return Number.isFinite(value) ? integerFormat.format(value) : '—'
}

/** `ratio` is 0..1; returns "—" when there is nothing to measure (e.g. 0 answers). */
export function formatPercent(ratio: number | null): string {
  return ratio === null || !Number.isFinite(ratio) ? '—' : percentFormat.format(ratio)
}

export function formatDateTime(ms: number): string {
  return isValidTime(ms) ? dateTimeFormat.format(ms) : '—'
}

export function formatTime(ms: number): string {
  return isValidTime(ms) ? timeFormat.format(ms) : '—'
}

/** "۵ دقیقه دیگر", "دیروز", "همین حالا", "کمتر از یک دقیقه دیگر" … */
export function formatRelative(ms: number, now: number): string {
  if (!isValidTime(ms) || !isValidTime(now)) return '—'
  const diff = ms - now
  const abs = Math.abs(diff)
  // a review 40 s ahead is not due yet, so it must not read "now" next to "0 due"
  if (abs < MINUTE) return diff > 0 ? 'کمتر از یک دقیقه دیگر' : 'همین حالا'
  if (abs < HOUR) return relativeFormat.format(Math.round(diff / MINUTE), 'minute')
  if (abs < DAY) return relativeFormat.format(Math.round(diff / HOUR), 'hour')
  return relativeFormat.format(Math.round(diff / DAY), 'day')
}

/** "۳ دقیقه و ۱۲ ثانیه" */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—'
  const totalSeconds = Math.round(ms / SECOND)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const parts: string[] = []
  if (hours > 0) parts.push(`${formatNumber(hours)} ساعت`)
  if (minutes > 0) parts.push(`${formatNumber(minutes)} دقیقه`)
  if (seconds > 0 || parts.length === 0) parts.push(`${formatNumber(seconds)} ثانیه`)
  return parts.join(' و ')
}
