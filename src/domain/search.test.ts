import { describe, expect, it } from 'vitest'
import { createBasicCard } from './cards.ts'
import { parseCloze, syncClozeCards } from './cloze.ts'
import { cardFilterParams, DEFAULT_FILTER, filterCards, isFilterActive, parseCardFilter, type CardFilter } from './search.ts'
import type { ClozeNote, Flashcard } from './types.ts'

const T0 = Date.UTC(2026, 11, 13, 8, 0)
const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE

function basic(id: string, deckId: string, question: string, answer: string, nextReviewAt: number, createdAt = T0 - DAY): Flashcard {
  return { ...createBasicCard({ id, deckId, question, answer, now: createdAt }), nextReviewAt }
}

function clozeNote(id: string, deckId: string, text: string): ClozeNote {
  return { id, deckId, text, createdAt: T0 - DAY }
}

function clozeCards(note: ClozeNote, ids: string[], nextReviewAt: number): Flashcard[] {
  const parsed = parseCloze(note.text)
  if (!parsed.ok) throw new Error(`invalid fixture: ${note.text}`)
  let next = 0
  const takeId = () => ids[next++] ?? `${note.id}-extra-${next}`
  return syncClozeCards(note, parsed.segments, [], note.createdAt, takeId).map((card) => ({ ...card, nextReviewAt }))
}

const tehran = clozeNote('n1', 'fa', 'پایتخت ایران [[تهران]] است')
const capital = clozeNote('n2', 'en', '[[Tehran]] is the capital of [[Iran]]')
const notesById = new Map([tehran, capital].map((note) => [note.id, note]))

const cards: Flashcard[] = [
  basic('paris', 'en', 'What is the CAPITAL of France?', 'Paris', T0 - DAY),
  basic('book', 'fa', 'کتاب علی', 'Ali’s book', T0 + DAY),
  basic('zwnj', 'fa', 'معنی «می‌شود» چیست؟', 'becomes', T0 + 2 * DAY),
  basic('arabic', 'fa', 'كلمه عربي', 'typed on an Arabic keyboard', T0 - MINUTE),
  basic('year', 'en', 'Which year is ۱۴۰۵?', '2026', T0),
  ...clozeCards(tehran, ['k-tehran'], T0 + 3 * DAY),
  ...clozeCards(capital, ['k-city', 'k-country'], T0 - 2 * DAY),
]

const ALL_IDS = cards.map((card) => card.id)

function search(filter: Partial<CardFilter>, now = T0): string[] {
  return filterCards(cards, notesById, { ...DEFAULT_FILTER, ...filter }, now).map((card) => card.id)
}

describe('filterCards: query', () => {
  it.each(['', '   ', '\n\t', '‌'])('an empty or whitespace-only query %j matches every card', (query) => {
    expect(search({ query }).sort()).toEqual([...ALL_IDS].sort())
  })

  it.each(['capital of france', 'CAPITAL OF FRANCE', 'pArIs', '  what   is the capital '])('English is case-insensitive: %j', (query) => {
    expect(search({ query })).toEqual(['paris'])
  })

  it('matches the question or the answer', () => {
    expect(search({ query: 'France' })).toEqual(['paris'])
    expect(search({ query: 'becomes' })).toEqual(['zwnj'])
  })

  it('treats Arabic ي/ك the same as Persian ی/ک in both directions', () => {
    // Arabic letters in the query, Persian letters in the card
    expect(search({ query: 'كتاب علي' })).toEqual(['book'])
    // Persian letters in the query, Arabic letters in the card
    expect(search({ query: 'کلمه عربی' })).toEqual(['arabic'])
  })

  it('treats the zero-width non-joiner (نیم‌فاصله) as a space', () => {
    expect(search({ query: 'می شود' })).toEqual(['zwnj'])
    expect(search({ query: 'می‌شود' })).toEqual(['zwnj'])
  })

  it('treats Persian and ASCII digits alike', () => {
    expect(search({ query: '1405' })).toEqual(['year'])
    expect(search({ query: '۲۰۲۶' })).toEqual(['year'])
  })

  it('finds a cloze card by its full note text with the blanks filled in', () => {
    // question is «پایتخت ایران […] است» and answer is «تهران» — only the full text contains both words
    expect(search({ query: 'ایران تهران' })).toEqual(['k-tehran'])
    // k-country reads «Tehran is the capital of […]» / «Iran»: only its full sentence contains "capital of iran"
    expect(search({ query: 'capital of iran' })).toEqual(['k-city', 'k-country'])
  })

  it('finds a cloze card by its answer', () => {
    expect(search({ query: 'تهران' })).toEqual(['k-tehran'])
    expect(search({ query: 'IRAN' })).toEqual(['k-city', 'k-country'])
  })

  it('does not match the [[ ]] markers of the note text', () => {
    expect(search({ query: '[[' })).toEqual([])
    expect(search({ query: ']]' })).toEqual([])
  })

  it('still searches the question and answer when the note is missing', () => {
    const found = filterCards(cards, new Map(), { ...DEFAULT_FILTER, query: 'tehran' }, T0).map((card) => card.id)
    expect(found).toEqual(['k-city', 'k-country'])
    // only the full note text has both words, and it is unknown here
    expect(filterCards(cards, new Map(), { ...DEFAULT_FILTER, query: 'ایران تهران' }, T0)).toEqual([])
  })

  it('returns an empty list when nothing matches', () => {
    expect(search({ query: 'no such text' })).toEqual([])
  })
})

describe('filterCards: status and deck', () => {
  it('"due" keeps cards whose review time has arrived (including exactly now)', () => {
    expect(search({ status: 'due' })).toEqual(['k-city', 'k-country', 'paris', 'arabic', 'year'])
  })

  it('"not-due" keeps the cards that are waiting', () => {
    expect(search({ status: 'not-due' })).toEqual(['book', 'zwnj', 'k-tehran'])
  })

  it('"due" and "not-due" split the whole list', () => {
    expect([...search({ status: 'due' }), ...search({ status: 'not-due' })].sort()).toEqual([...ALL_IDS].sort())
  })

  it('uses the given clock', () => {
    expect(search({ status: 'due' }, T0 + DAY)).toContain('book')
    expect(search({ status: 'not-due' }, T0 - 3 * DAY)).toHaveLength(ALL_IDS.length)
  })

  it('keeps only the chosen deck', () => {
    expect(search({ deckId: 'fa' })).toEqual(['arabic', 'book', 'zwnj', 'k-tehran'])
    expect(search({ deckId: 'missing' })).toEqual([])
  })
})

describe('filterCards: combination and order', () => {
  it('applies query, status and deck together', () => {
    // "capital" matches paris (en, due), k-city and k-country (en, due) — not-due removes all of them
    expect(search({ query: 'capital' })).toEqual(['k-city', 'k-country', 'paris'])
    expect(search({ query: 'capital', status: 'not-due' })).toEqual([])
    expect(search({ query: 'capital', deckId: 'fa' })).toEqual([])
    expect(search({ query: 'capital of france', status: 'due', deckId: 'en' })).toEqual(['paris'])
    // Persian deck, waiting cards, query typed with Arabic letters
    expect(search({ query: 'كتاب', status: 'not-due', deckId: 'fa' })).toEqual(['book'])
    expect(search({ query: 'كتاب', status: 'due', deckId: 'fa' })).toEqual([])
  })

  it('sorts by review time, then creation time, then id', () => {
    const tied: Flashcard[] = [
      basic('c', 'en', 'q', 'a', T0, T0 - 1),
      basic('b', 'en', 'q', 'a', T0, T0 - 2),
      basic('a', 'en', 'q', 'a', T0, T0 - 1),
      basic('first', 'en', 'q', 'a', T0 - 1, T0),
    ]
    expect(filterCards(tied, new Map(), DEFAULT_FILTER, T0).map((card) => card.id)).toEqual(['first', 'b', 'a', 'c'])
  })

  it('never changes the full list it was given', () => {
    const before = cards.map((card) => card.id)
    const result = filterCards(cards, notesById, { ...DEFAULT_FILTER, query: 'capital' }, T0)
    expect(result).not.toBe(cards)
    expect(cards.map((card) => card.id)).toEqual(before)
    // clearing the filter brings every card back
    expect(filterCards(cards, notesById, DEFAULT_FILTER, T0)).toHaveLength(cards.length)
  })
})

describe('parseCardFilter', () => {
  const deckIds = new Set(['en', 'fa'])
  const raw = { query: null, status: null, deckId: null }

  it('uses the defaults when the params are missing', () => {
    expect(parseCardFilter(raw, deckIds)).toEqual(DEFAULT_FILTER)
  })

  it('keeps valid values (the query as typed)', () => {
    expect(parseCardFilter({ query: '  Tehran ', status: 'not-due', deckId: 'fa' }, deckIds)).toEqual({
      query: '  Tehran ',
      status: 'not-due',
      deckId: 'fa',
    })
    expect(parseCardFilter({ ...raw, status: 'due' }, deckIds).status).toBe('due')
    expect(parseCardFilter({ ...raw, status: 'all' }, deckIds).status).toBe('all')
  })

  it.each(['', 'DUE', 'overdue', 'not_due', ' due', 'toString', '__proto__'])('an unknown status %j falls back to "all"', (status) => {
    expect(parseCardFilter({ ...raw, status }, deckIds).status).toBe('all')
  })

  it.each(['', 'missing', 'EN', '__proto__', 'constructor'])('a deck id that does not exist (%j) falls back to every deck', (deckId) => {
    expect(parseCardFilter({ ...raw, deckId }, deckIds).deckId).toBeNull()
  })

  it('falls back field by field, keeping the valid ones', () => {
    expect(parseCardFilter({ query: 'x', status: 'bogus', deckId: 'en' }, deckIds)).toEqual({ query: 'x', status: 'all', deckId: 'en' })
    expect(parseCardFilter({ query: 'x', status: 'due', deckId: 'gone' }, new Set())).toEqual({ query: 'x', status: 'due', deckId: null })
  })
})

describe('cardFilterParams', () => {
  it('writes nothing for the default filter', () => {
    expect(cardFilterParams(DEFAULT_FILTER)).toEqual({})
    expect(cardFilterParams({ ...DEFAULT_FILTER, query: '  ‌ ' })).toEqual({})
  })

  it('writes only the values that differ from the default', () => {
    expect(cardFilterParams({ query: 'tehran', status: 'all', deckId: null })).toEqual({ q: 'tehran' })
    expect(cardFilterParams({ query: '', status: 'due', deckId: 'fa' })).toEqual({ status: 'due', deck: 'fa' })
  })

  it.each<CardFilter>([
    DEFAULT_FILTER,
    { query: 'کتاب علی & co?', status: 'not-due', deckId: 'fa' },
    { query: 'a=b#c', status: 'due', deckId: null },
    { query: '', status: 'all', deckId: 'en' },
  ])('round-trips through URLSearchParams: %j', (filter) => {
    const params = new URLSearchParams(cardFilterParams(filter))
    const parsed = parseCardFilter({ query: params.get('q'), status: params.get('status'), deckId: params.get('deck') }, new Set(['en', 'fa']))
    expect(parsed).toEqual(filter)
  })
})

describe('isFilterActive', () => {
  it('is false only for the default filter', () => {
    expect(isFilterActive(DEFAULT_FILTER)).toBe(false)
    expect(isFilterActive({ ...DEFAULT_FILTER, query: '   ' })).toBe(false)
    expect(isFilterActive({ ...DEFAULT_FILTER, query: 'x' })).toBe(true)
    expect(isFilterActive({ ...DEFAULT_FILTER, status: 'due' })).toBe(true)
    expect(isFilterActive({ ...DEFAULT_FILTER, deckId: 'en' })).toBe(true)
  })
})
