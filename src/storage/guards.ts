/**
 * The only place untrusted data (localStorage, imported files) is narrowed from `unknown`.
 * JSON.parse returns `any` and Array.isArray narrows `unknown` to `any[]` — both are wrapped
 * here so `any` never leaks into the rest of the code.
 */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isUnknownArray(value: unknown): value is unknown[] {
  return Array.isArray(value)
}

export type JsonResult = { ok: true; value: unknown } | { ok: false }

export function parseJson(text: string): JsonResult {
  try {
    const value: unknown = JSON.parse(text)
    return { ok: true, value }
  } catch {
    return { ok: false }
  }
}

/** Largest value a JavaScript Date can represent; anything outside makes Intl formatting throw. */
const MAX_DATE_MS = 8.64e15

export function isTimestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_DATE_MS
}

export function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}

/** Ids end up in URLs (#/decks/:id) and as Map keys: keep them to a safe alphabet. */
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/

export function isId(value: unknown): value is string {
  return typeof value === 'string' && ID_PATTERN.test(value)
}
