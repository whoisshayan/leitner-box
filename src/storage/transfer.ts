import { normalizeText } from '../domain/text.ts'
import type { AppData, ClozeNote, Deck, Flashcard, Timestamp } from '../domain/types.ts'
import { uniqueName } from '../domain/validation.ts'
import { isRecord, isUnknownArray, parseJson } from './guards.ts'
import { parseCollection, problemOf, type Collection, type ParseContext } from './parse.ts'

/** JSON export / import of decks and cards (PRD §3.9). */

export const EXPORT_FORMAT = 'leitner-box'
export const EXPORT_VERSION = 1
/** Well below the ~5 MB localStorage quota, and small enough to parse without freezing the tab. */
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024

export interface ExportFile {
  format: 'leitner-box'
  version: 1
  exportedAt: Timestamp
  decks: Deck[]
  notes: ClozeNote[]
  cards: Flashcard[]
}

export function buildExport(data: AppData, now: Timestamp): ExportFile {
  return { format: EXPORT_FORMAT, version: EXPORT_VERSION, exportedAt: now, decks: data.decks, notes: data.notes, cards: data.cards }
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

/** Named by the user's LOCAL date: in Tehran an export at 01:00 must not carry yesterday's (UTC) date. */
export function exportFileName(now: Timestamp): string {
  const date = new Date(now)
  return `leitner-box-${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}.json`
}

export type ImportResult = { ok: true; collection: Collection } | { ok: false; errors: string[] }

const MAX_REPORTED_ERRORS = 6

const TOO_LARGE = 'فایل بزرگ‌تر از ۲ مگابایت است؛ فایلی کوچک‌تر انتخاب کنید.'

/** Size check in bytes, so the page can reject a large file (File.size) before reading it at all. */
export function importSizeError(bytes: number): string | null {
  return bytes > MAX_IMPORT_BYTES ? TOO_LARGE : null
}

/** UTF-8 size of already-read text. Persian letters take 2 bytes but only 1 UTF-16 unit of `length`. */
function byteLength(text: string): number {
  // every UTF-16 unit is at least one byte: skip encoding text that is too large anyway
  if (text.length > MAX_IMPORT_BYTES) return text.length
  return new TextEncoder().encode(text).byteLength
}

/**
 * Validate a file completely, independent of the current data. Any repair the storage loader would
 * make (missing box, duplicate id, orphan card, broken cloze text…) rejects the whole file here.
 */
export function parseImport(text: string, ctx: ParseContext): ImportResult {
  const sizeError = importSizeError(byteLength(text))
  if (sizeError) return { ok: false, errors: [sizeError] }
  const json = parseJson(text)
  if (!json.ok) return { ok: false, errors: ['فایل JSON معتبر نیست.'] }
  const raw = json.value
  if (!isRecord(raw) || raw.format !== EXPORT_FORMAT) {
    return { ok: false, errors: ['این فایل خروجی جعبه لایتنر نیست.'] }
  }
  if (raw.version !== EXPORT_VERSION) return { ok: false, errors: ['نسخه این فایل پشتیبانی نمی‌شود.'] }
  if (!isUnknownArray(raw.decks) || !isUnknownArray(raw.notes) || !isUnknownArray(raw.cards)) {
    return { ok: false, errors: ['فایل باید فهرست‌های decks، notes و cards را داشته باشد.'] }
  }

  const issues: string[] = []
  const collection = parseCollection(raw, ctx, issues)
  if (issues.length > 0) {
    const extra = issues.length - MAX_REPORTED_ERRORS
    // report what is wrong in the file, not how loading would have repaired it
    const errors = issues.slice(0, MAX_REPORTED_ERRORS).map(problemOf)
    if (extra > 0) errors.push(`و ${extra.toLocaleString('fa-IR')} مشکل دیگر.`)
    return { ok: false, errors }
  }
  return { ok: true, collection }
}

/** "Replace everything": the unfinished session pointed at the old data, so it goes too. */
export function replaceWithImport(incoming: Collection): AppData {
  return { ...incoming, session: null }
}

/**
 * "Add to current data": every imported deck, note and card gets a new id (references are
 * remapped), and deck names that clash with existing ones get a numeric suffix. Re-importing
 * your own export therefore always works. The unfinished session is untouched.
 */
export function mergeImport(current: AppData, incoming: Collection, newId: () => string): AppData {
  const deckIds = new Map<string, string>()
  const noteIds = new Map<string, string>()
  const taken = new Set(current.decks.map((deck) => normalizeText(deck.name)))

  const decks = incoming.decks.map((deck) => {
    const id = newId()
    deckIds.set(deck.id, id)
    const name = uniqueName(deck.name, taken)
    taken.add(normalizeText(name))
    return { ...deck, id, name }
  })
  const remapDeck = (deckId: string): string => deckIds.get(deckId) ?? deckId

  const notes = incoming.notes.map((note) => {
    const id = newId()
    noteIds.set(note.id, id)
    return { ...note, id, deckId: remapDeck(note.deckId) }
  })

  const cards = incoming.cards.map((card): Flashcard => {
    const base = { ...card, id: newId(), deckId: remapDeck(card.deckId) }
    return base.kind === 'cloze' ? { ...base, noteId: noteIds.get(base.noteId) ?? base.noteId } : base
  })

  return {
    decks: [...current.decks, ...decks],
    notes: [...current.notes, ...notes],
    cards: [...current.cards, ...cards],
    session: current.session,
  }
}
