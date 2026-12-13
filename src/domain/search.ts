import { compareForReview } from './cards.ts'
import { clozePlainText, parseCloze } from './cloze.ts'
import { isDue } from './leitner.ts'
import { normalizeText } from './text.ts'
import type { ClozeNote, Flashcard, Timestamp } from './types.ts'

/**
 * Search and filters of the "all cards" page — PRD §3.8.
 *
 * The filter lives in the URL, so it arrives as untrusted strings: `parseCardFilter` turns them into
 * a valid filter (anything unknown falls back to the default) and `cardFilterParams` writes one back.
 * `filterCards` never changes its input; the page derives the result from the full card list.
 */

export type StatusFilter = 'all' | 'due' | 'not-due'

export interface CardFilter {
  /** raw text of the search box; matched after normalizeText, so case, ي/ك and نیم‌فاصله do not matter */
  query: string
  status: StatusFilter
  /** null = every deck */
  deckId: string | null
}

export const STATUS_FILTERS: readonly StatusFilter[] = ['all', 'due', 'not-due']

export const DEFAULT_FILTER: Readonly<CardFilter> = { query: '', status: 'all', deckId: null }

/** Names of the URL search params, e.g. `#/cards?q=tehran&status=due&deck=abc`. */
export const FILTER_PARAMS = { query: 'q', status: 'status', deckId: 'deck' } satisfies Record<keyof CardFilter, string>

/** Raw values as read from the URL; `null` when a param is missing. */
export interface RawCardFilter {
  query: string | null
  status: string | null
  deckId: string | null
}

export function isStatusFilter(value: string | null): value is StatusFilter {
  return value === 'all' || value === 'due' || value === 'not-due'
}

/** Untrusted URL values → a valid filter. An unknown status or a deck that does not exist falls back to the default. */
export function parseCardFilter(raw: RawCardFilter, deckIds: ReadonlySet<string>): CardFilter {
  return {
    query: raw.query ?? DEFAULT_FILTER.query,
    status: isStatusFilter(raw.status) ? raw.status : DEFAULT_FILTER.status,
    deckId: raw.deckId !== null && deckIds.has(raw.deckId) ? raw.deckId : DEFAULT_FILTER.deckId,
  }
}

/** Filter → URL search params. Default values are left out, so a cleared filter is a clean `#/cards`. */
export function cardFilterParams(filter: CardFilter): Record<string, string> {
  const params: Record<string, string> = {}
  if (normalizeText(filter.query) !== '') params[FILTER_PARAMS.query] = filter.query
  if (filter.status !== DEFAULT_FILTER.status) params[FILTER_PARAMS.status] = filter.status
  if (filter.deckId !== null) params[FILTER_PARAMS.deckId] = filter.deckId
  return params
}

/** True when the filter differs from the default, i.e. it may be hiding cards. */
export function isFilterActive(filter: CardFilter): boolean {
  return normalizeText(filter.query) !== '' || filter.status !== DEFAULT_FILTER.status || filter.deckId !== DEFAULT_FILTER.deckId
}

function matchesStatus(card: Flashcard, status: StatusFilter, now: Timestamp): boolean {
  if (status === 'all') return true
  return isDue(card, now) === (status === 'due')
}

/**
 * Cards that pass all three filters, in review order (oldest review time first).
 *
 * The query matches the question or the answer. A cloze card also matches its full note text with
 * every blank filled in, so "ایران تهران" finds the card of «پایتخت ایران [[تهران]] است».
 * An empty or whitespace-only query matches every card.
 */
export function filterCards(
  cards: readonly Flashcard[],
  notesById: ReadonlyMap<string, ClozeNote>,
  filter: CardFilter,
  now: Timestamp,
): Flashcard[] {
  const needle = normalizeText(filter.query)
  // one note serves several cards (one per blank): parse and normalize its text once per call
  const noteTexts = new Map<string, string>()

  const noteText = (noteId: string): string => {
    const cached = noteTexts.get(noteId)
    if (cached !== undefined) return cached
    const note = notesById.get(noteId)
    let text = ''
    if (note) {
      const parsed = parseCloze(note.text)
      text = normalizeText(parsed.ok ? clozePlainText(parsed.segments) : note.text)
    }
    noteTexts.set(noteId, text)
    return text
  }

  const matchesQuery = (card: Flashcard): boolean => {
    if (needle === '') return true
    if (normalizeText(card.question).includes(needle) || normalizeText(card.answer).includes(needle)) return true
    return card.kind === 'cloze' && noteText(card.noteId).includes(needle)
  }

  return cards
    .filter(
      (card) =>
        (filter.deckId === null || card.deckId === filter.deckId) && matchesStatus(card, filter.status, now) && matchesQuery(card),
    )
    .sort(compareForReview)
}
