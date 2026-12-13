import { EMPTY_DATA } from '../domain/collection.ts'
import type { AppData, SessionSummary, Settings } from '../domain/types.ts'
import { parseJson } from './guards.ts'
import { DEFAULT_SETTINGS, parseAppData, parseHistory, parseSettings, type Issues, type ParseContext } from './parse.ts'

/**
 * localStorage layout (PRD §3.3):
 * - data: decks + cloze notes + cards + unfinished session. They reference each other, so they are
 *   written with ONE setItem — an answer can never be half-saved (card moved, slot not filled).
 * - settings and history: independent; a problem there cannot touch the cards.
 * - backup: raw strings of all keys, saved whenever loading had to repair or drop something.
 */
export const STORAGE_KEYS = {
  data: 'leitner:v1:data',
  settings: 'leitner:v1:settings',
  history: 'leitner:v1:history',
  backup: 'leitner:v1:backup',
} satisfies Record<string, string>

const DATA_KEYS = [STORAGE_KEYS.data, STORAGE_KEYS.settings, STORAGE_KEYS.history]

/** The subset of the Storage API we use — lets tests pass an in-memory fake. */
export interface KeyValueStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** window.localStorage, or null when the browser blocks it (reading the property itself can throw). */
export function browserStore(): KeyValueStore | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export interface PersistedState {
  data: AppData
  settings: Settings
  history: SessionSummary[]
}

export const DEFAULT_STATE: PersistedState = { data: EMPTY_DATA, settings: DEFAULT_SETTINGS, history: [] }

export interface LoadReport {
  state: PersistedState
  /** repairs and drops, in Persian; empty when the stored data was clean (or absent) */
  issues: Issues
  /** false when localStorage cannot be read at all — the app then runs in memory only */
  available: boolean
}

type RawRead = { kind: 'missing' } | { kind: 'value'; raw: string } | { kind: 'error' }

function read(store: KeyValueStore, key: string): RawRead {
  try {
    const raw = store.getItem(key)
    return raw === null ? { kind: 'missing' } : { kind: 'value', raw }
  } catch {
    return { kind: 'error' }
  }
}

/** Read → JSON → parse one key. A missing key (first run) is not an error. */
function loadKey<T>(store: KeyValueStore, key: string, fallback: T, label: string, parse: (raw: unknown) => T, issues: Issues): T {
  const result = read(store, key)
  if (result.kind === 'missing') return fallback
  if (result.kind === 'error') {
    issues.push(`خواندن ${label} از حافظه مرورگر ممکن نشد.`)
    return fallback
  }
  const json = parseJson(result.raw)
  if (!json.ok) {
    issues.push(`${label} ذخیره‌شده JSON ناقص یا خراب بود و کنار گذاشته شد.`)
    return fallback
  }
  return parse(json.value)
}

export interface BackupSnapshot {
  savedAt: number
  issues: Issues
  raw: Record<string, string | null>
}

/** Load everything once at startup (outside React, so StrictMode cannot run it twice). */
export function loadState(store: KeyValueStore | null, ctx: ParseContext): LoadReport {
  if (!store) {
    // nothing was invalid; `available: false` drives a lasting warning in the UI instead
    return { state: DEFAULT_STATE, issues: [], available: false }
  }
  const issues: Issues = []
  const data = loadKey(store, STORAGE_KEYS.data, EMPTY_DATA, 'داده‌ها', (raw) => parseAppData(raw, ctx, issues), issues)
  const settings = loadKey(store, STORAGE_KEYS.settings, DEFAULT_SETTINGS, 'تنظیمات', (raw) => parseSettings(raw, issues), issues)
  const history = loadKey(store, STORAGE_KEYS.history, [], 'تاریخچه جلسات', (raw) => parseHistory(raw, issues), issues)

  if (issues.length > 0) {
    const raw: Record<string, string | null> = {}
    for (const key of DATA_KEYS) {
      const value = read(store, key)
      raw[key] = value.kind === 'value' ? value.raw : null
    }
    const snapshot: BackupSnapshot = { savedAt: ctx.now, issues, raw }
    if (!writeKey(store, STORAGE_KEYS.backup, snapshot)) {
      issues.push('ذخیره نسخه پشتیبان داده خراب ممکن نشد.')
    }
  }
  return { state: { data, settings, history }, issues, available: true }
}

/**
 * Write one key; skipped when the stored string is already identical (this also stops two tabs
 * from echoing each other's `storage` events). Any exception — quota, SecurityError, disabled
 * storage — is reported as `false`, without matching browser-specific error names.
 */
export function writeKey(store: KeyValueStore | null, key: string, value: unknown): boolean {
  if (!store) return false
  try {
    const json = JSON.stringify(value)
    if (store.getItem(key) !== json) store.setItem(key, json)
    return true
  } catch {
    return false
  }
}

export function saveState(store: KeyValueStore | null, state: PersistedState): boolean {
  const results = [
    writeKey(store, STORAGE_KEYS.data, state.data),
    writeKey(store, STORAGE_KEYS.settings, state.settings),
    writeKey(store, STORAGE_KEYS.history, state.history),
  ]
  return results.every(Boolean)
}

export function readBackup(store: KeyValueStore | null): string | null {
  if (!store) return null
  const result = read(store, STORAGE_KEYS.backup)
  return result.kind === 'value' ? result.raw : null
}

export function removeBackup(store: KeyValueStore | null): void {
  try {
    store?.removeItem(STORAGE_KEYS.backup)
  } catch {
    // nothing to do: the backup simply stays
  }
}

/** True when a `storage` event concerns our data (null key = localStorage.clear()). */
export function isOwnKey(key: string | null): boolean {
  return key === null || DATA_KEYS.includes(key)
}

/** All our raw keys as one JSON document — offered as a download when data is broken. */
export function rawSnapshot(store: KeyValueStore | null): string {
  const raw: Record<string, string | null> = {}
  for (const key of [...DATA_KEYS, STORAGE_KEYS.backup]) {
    const value: RawRead = store ? read(store, key) : { kind: 'missing' }
    raw[key] = value.kind === 'value' ? value.raw : null
  }
  return JSON.stringify(raw, null, 2)
}

/** Remove decks, cards, session, settings and history (the backup key stays). */
export function clearStoredData(store: KeyValueStore | null): void {
  for (const key of DATA_KEYS) {
    try {
      store?.removeItem(key)
    } catch {
      // storage blocked: nothing was stored either
    }
  }
}
