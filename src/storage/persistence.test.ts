import { describe, expect, it } from 'vitest'
import type { AppData } from '../domain/types.ts'
import { loadState, saveState, STORAGE_KEYS, writeKey, type KeyValueStore } from './persistence.ts'

const NOW = Date.UTC(2026, 11, 13, 12, 0)
const DAY = 86_400_000

class MemoryStore implements KeyValueStore {
  readonly values = new Map<string, string>()
  constructor(initial: Record<string, string> = {}) {
    for (const [key, value] of Object.entries(initial)) this.values.set(key, value)
  }
  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }
  removeItem(key: string): void {
    this.values.delete(key)
  }
}

class FullStore extends MemoryStore {
  override setItem(): void {
    throw new DOMException('quota', 'QuotaExceededError')
  }
}

let counter = 0
const ctx = {
  now: NOW,
  newId: () => {
    counter += 1
    return `gen${counter}`
  },
}

const DECK = { id: 'd1', name: 'Words', createdAt: NOW - DAY }
const CARD = { kind: 'basic', id: 'c1', deckId: 'd1', question: 'q', answer: 'a', box: 2, nextReviewAt: NOW + DAY, lastReviewedAt: NOW - DAY, createdAt: NOW - 2 * DAY }

function storeWith(data: unknown): MemoryStore {
  return new MemoryStore({ [STORAGE_KEYS.data]: JSON.stringify(data) })
}

function loadData(data: unknown) {
  return loadState(storeWith(data), ctx)
}

describe('loadState: empty and unavailable storage', () => {
  it('first run: defaults, no issues, no backup', () => {
    const store = new MemoryStore()
    const report = loadState(store, ctx)
    expect(report.issues).toEqual([])
    expect(report.state.data.decks).toEqual([])
    expect(report.state.settings.intervalUnit).toBe('day')
    expect(store.values.has(STORAGE_KEYS.backup)).toBe(false)
  })

  it('no localStorage at all: runs in memory and says so', () => {
    const report = loadState(null, ctx)
    expect(report.available).toBe(false)
    expect(report.issues).toEqual([])
  })

  it('getItem throwing (corrupted browser storage) is reported, not thrown', () => {
    const broken: KeyValueStore = {
      getItem: () => {
        throw new Error('broken')
      },
      setItem: () => undefined,
      removeItem: () => undefined,
    }
    expect(() => loadState(broken, ctx)).not.toThrow()
  })
})

describe('loadState: corrupted JSON', () => {
  it.each([
    ['truncated JSON', '{"decks":[{"id":"d1"'],
    ['array instead of object', '[]'],
    ['a string', '"[]"'],
    ['null', 'null'],
    ['a number', '42'],
  ])('%s → empty data, issue, raw backup', (_label, raw) => {
    const store = new MemoryStore({
      [STORAGE_KEYS.data]: raw,
      [STORAGE_KEYS.settings]: JSON.stringify({ intervalUnit: 'minute' }),
    })
    const report = loadState(store, ctx)
    expect(report.state.data.cards).toEqual([])
    expect(report.issues.length).toBeGreaterThan(0)
    expect(report.state.settings.intervalUnit).toBe('minute')
    const backup = store.values.get(STORAGE_KEYS.backup)
    expect(backup).toBeDefined()
    expect(JSON.parse(backup ?? '{}').raw[STORAGE_KEYS.data]).toBe(raw)
  })
})

describe('loadState: card repairs', () => {
  it('card without a box goes back to box 1 and is due now (spec §3.2 console test)', () => {
    const { question, answer, deckId, id } = CARD
    const report = loadData({ decks: [DECK], cards: [{ id, deckId, question, answer }] })
    expect(report.state.data.cards).toEqual([
      { kind: 'basic', id, deckId, question, answer, box: 1, nextReviewAt: NOW, lastReviewedAt: null, createdAt: NOW },
    ])
    expect(report.issues.length).toBeGreaterThan(0)
  })

  it.each([['3'], [0], [6], [2.5], [null], [-1]])('box %j is invalid → box 1, due now', (box) => {
    const card = loadData({ decks: [DECK], cards: [{ ...CARD, box }] }).state.data.cards[0]
    expect(card).toMatchObject({ box: 1, nextReviewAt: NOW, lastReviewedAt: null })
  })

  it.each([
    ['missing', undefined],
    ['string', 'tomorrow'],
    ['negative', -5],
    ['beyond Date range', 1e20],
  ])('nextReviewAt %s → keeps box, due now', (_label, nextReviewAt) => {
    const card = loadData({ decks: [DECK], cards: [{ ...CARD, nextReviewAt }] }).state.data.cards[0]
    expect(card).toMatchObject({ box: 2, nextReviewAt: NOW })
  })

  it('Infinity from JSON (1e400) is rejected', () => {
    const store = new MemoryStore({
      [STORAGE_KEYS.data]: `{"decks":[${JSON.stringify(DECK)}],"cards":[{"kind":"basic","id":"c1","deckId":"d1","question":"q","answer":"a","box":3,"nextReviewAt":1e400,"lastReviewedAt":null,"createdAt":1}]}`,
    })
    expect(loadState(store, ctx).state.data.cards[0]?.nextReviewAt).toBe(NOW)
  })

  it('a review time further away than 16 days is clamped', () => {
    const card = loadData({ decks: [DECK], cards: [{ ...CARD, nextReviewAt: NOW + 400 * DAY }] }).state.data.cards[0]
    expect(card?.nextReviewAt).toBe(NOW + 16 * DAY)
  })

  it('missing kind with question and answer is a basic card', () => {
    const { kind: _kind, ...withoutKind } = CARD
    expect(loadData({ decks: [DECK], cards: [withoutKind] }).state.data.cards[0]?.kind).toBe('basic')
  })

  it.each([
    ['unknown kind', { ...CARD, kind: 'image' }],
    ['empty question', { ...CARD, question: '   ' }],
    ['answer not a string', { ...CARD, answer: 42 }],
    ['orphan (deck missing)', { ...CARD, deckId: 'nope' }],
    ['not an object', 'card'],
  ])('%s → card dropped', (_label, card) => {
    const report = loadData({ decks: [DECK], cards: [card] })
    expect(report.state.data.cards).toEqual([])
    expect(report.issues.length).toBeGreaterThan(0)
  })

  it('duplicate card ids keep the first card', () => {
    const report = loadData({ decks: [DECK], cards: [CARD, { ...CARD, question: 'second' }] })
    expect(report.state.data.cards.map((card) => card.question)).toEqual(['q'])
  })

  it('an invalid card id gets a fresh one', () => {
    const card = loadData({ decks: [DECK], cards: [{ ...CARD, id: 'bad id/with#chars' }] }).state.data.cards[0]
    expect(card?.id).toMatch(/^gen\d+$/)
  })

  it('drops unknown fields instead of keeping raw objects', () => {
    const card = loadData({ decks: [DECK], cards: [{ ...CARD, junk: 'x'.repeat(100) }] }).state.data.cards[0]
    expect(card && 'junk' in card).toBe(false)
  })
})

describe('loadState: decks', () => {
  it('renames duplicate deck names instead of dropping their cards', () => {
    const report = loadData({ decks: [DECK, { ...DECK, id: 'd2', name: ' words ' }], cards: [{ ...CARD, deckId: 'd2' }] })
    expect(report.state.data.decks.map((deck) => deck.name)).toEqual(['Words', 'words (۲)'])
    expect(report.state.data.cards).toHaveLength(1)
  })

  it('handles prototype-like ids harmlessly', () => {
    const decks = [
      { id: '__proto__', name: 'A', createdAt: 1 },
      { id: 'constructor', name: 'B', createdAt: 1 },
    ]
    const report = loadData({ decks, cards: [{ ...CARD, deckId: 'constructor' }] })
    expect(report.state.data.decks.map((deck) => deck.id)).toEqual(['__proto__', 'constructor'])
    expect(report.state.data.cards[0]?.deckId).toBe('constructor')
    expect(report.issues).toEqual([])
  })
})

describe('loadState: cloze notes', () => {
  const note = { id: 'n1', deckId: 'd1', text: '[[Tehran]] is in [[Iran]]', createdAt: 1 }
  const clozeCard = { ...CARD, kind: 'cloze', id: 'k1', noteId: 'n1', blankKey: 'tehran', question: 'stale', answer: 'stale' }

  it('regenerates faces and creates cards for blanks that have none', () => {
    const report = loadData({ decks: [DECK], notes: [note], cards: [clozeCard] })
    const cards = report.state.data.cards
    expect(cards.find((card) => card.id === 'k1')).toMatchObject({ question: '[…] is in Iran', answer: 'Tehran', box: 2 })
    expect(cards).toHaveLength(2)
    expect(report.issues).toHaveLength(1)
  })

  it('drops cards of unknown blanks and notes with invalid text', () => {
    const report = loadData({
      decks: [DECK],
      notes: [note, { ...note, id: 'n2', text: 'broken [[' }],
      cards: [{ ...clozeCard, blankKey: 'paris' }, { ...clozeCard, id: 'k9', noteId: 'n2' }],
    })
    expect(report.state.data.notes.map((entry) => entry.id)).toEqual(['n1'])
    expect(report.state.data.cards.every((card) => card.kind === 'cloze' && card.noteId === 'n1')).toBe(true)
  })
})

describe('loadState: session', () => {
  const session = {
    id: 's1',
    deckId: 'd1',
    mode: 'normal',
    startedAt: NOW - 1000,
    items: [
      { cardId: 'c1', answer: { outcome: 'correct', answeredAt: NOW - 500, before: { box: 1, nextReviewAt: 0, lastReviewedAt: null }, after: { box: 2, nextReviewAt: NOW + DAY, lastReviewedAt: NOW - 500 } } },
      { cardId: 'c2', answer: null },
    ],
  }
  const cards = [CARD, { ...CARD, id: 'c2', box: 1 }]

  it('resumes a valid session unchanged', () => {
    const report = loadData({ decks: [DECK], cards, session })
    expect(report.issues).toEqual([])
    expect(report.state.data.session?.items).toHaveLength(2)
  })

  it('drops a session whose deck is gone', () => {
    const report = loadData({ decks: [DECK], cards, session: { ...session, deckId: 'gone' } })
    expect(report.state.data.session).toBeNull()
  })

  it('removes duplicate slots and keeps a malformed answer as answered', () => {
    const items = [{ cardId: 'c1', answer: { outcome: 'banana' } }, { cardId: 'c1', answer: null }, { cardId: 'c2', answer: null }]
    const loaded = loadData({ decks: [DECK], cards, session: { ...session, items } }).state.data.session
    expect(loaded?.items.map((item) => item.cardId)).toEqual(['c1', 'c2'])
    expect(loaded?.items[0]?.answer?.outcome).toBe('wrong')
  })

  it('reports unanswered slots of missing cards (normal edits prune them) and an emptied session', () => {
    const report = loadData({ decks: [DECK], cards: [], session: { ...session, items: [{ cardId: 'c2', answer: null }] } })
    expect(report.state.data.session).toBeNull()
    expect(report.issues).toHaveLength(2)
  })
})

describe('settings and history', () => {
  it('falls back per field and drops bad history entries', () => {
    const good = { id: 'h1', deckId: 'd1', deckName: 'D', mode: 'normal', startedAt: 1, endedAt: 2, totalCards: 2, correct: 1, wrong: 1, timedOut: 0, boxChanged: 1, endedEarly: false }
    const store = new MemoryStore({
      [STORAGE_KEYS.settings]: JSON.stringify({ intervalUnit: 'hour' }),
      [STORAGE_KEYS.history]: JSON.stringify([good, { ...good, id: 'h2', correct: 9 }, 'junk']),
    })
    const report = loadState(store, ctx)
    expect(report.state.settings.intervalUnit).toBe('day')
    expect(report.state.history.map((entry) => entry.id)).toEqual(['h1'])
  })
})

describe('saving', () => {
  it('repairs are stable: load → save → load reports nothing new', () => {
    const store = storeWith({ decks: [DECK, { ...DECK, id: 'd2' }], cards: [{ id: 'c1', deckId: 'd1', question: 'q', answer: 'a' }] })
    const first = loadState(store, ctx)
    expect(first.issues.length).toBeGreaterThan(0)
    expect(saveState(store, first.state)).toBe(true)
    const second = loadState(store, ctx)
    expect(second.issues).toEqual([])
    expect(second.state).toEqual(first.state)
  })

  it('a full or blocked storage reports failure instead of throwing', () => {
    const data: AppData = { decks: [], notes: [], cards: [], session: null }
    expect(writeKey(new FullStore(), STORAGE_KEYS.data, data)).toBe(false)
    expect(writeKey(null, STORAGE_KEYS.data, data)).toBe(false)
  })
})

describe('review regressions: a repaired state loads cleanly the second time', () => {
  function reload(store: MemoryStore) {
    const first = loadState(store, ctx)
    saveState(store, first.state)
    return { first, second: loadState(store, ctx) }
  }

  it('duplicate 60-character deck names are renamed within the limit, once', () => {
    const long = 'x'.repeat(60)
    const { first, second } = reload(storeWith({ decks: [{ ...DECK, id: 'a', name: long }, { ...DECK, id: 'b', name: long }], cards: [] }))
    expect(first.issues).toHaveLength(1)
    expect(second.issues).toEqual([])
    expect(second.state.data.decks.every((deck) => deck.name.length <= 60)).toBe(true)
  })

  it('a last-review time in the future is reported and cleared', () => {
    const report = loadData({ decks: [DECK], cards: [{ ...CARD, lastReviewedAt: NOW + DAY }] })
    expect(report.state.data.cards[0]?.lastReviewedAt).toBeNull()
    expect(report.issues).toHaveLength(1)
  })

  it('history: first of duplicate ids wins, overflow is reported, equal end times keep a stable order', () => {
    const entry = { deckId: 'd1', deckName: 'Words', mode: 'normal', startedAt: NOW - DAY, endedAt: NOW, totalCards: 1, correct: 1, wrong: 0, timedOut: 0, boxChanged: 1, endedEarly: false }
    const many = Array.from({ length: 105 }, (_, i) => ({ ...entry, id: `h${i}`, endedAt: NOW - i }))
    const store = new MemoryStore({
      [STORAGE_KEYS.history]: JSON.stringify([{ ...entry, id: 'dup', deckName: 'first' }, { ...entry, id: 'dup', deckName: 'second' }, ...many]),
    })
    const { first, second } = reload(store)
    expect(first.state.history.find((summary) => summary.id === 'dup')?.deckName).toBe('first')
    expect(first.state.history).toHaveLength(100)
    expect(first.issues).toHaveLength(2)
    expect(second.issues).toEqual([])
    expect(second.state.history.map((summary) => summary.id)).toEqual(first.state.history.map((summary) => summary.id))
  })

  it('an answer slot pointing at a missing card with a broken answer is reported when dropped', () => {
    const session = { id: 's1', deckId: 'd1', mode: 'normal', startedAt: NOW - DAY, items: [{ cardId: 'gone', answer: { outcome: 'correct' } }, { cardId: 'c1', answer: null }] }
    const report = loadData({ decks: [DECK], cards: [CARD], session })
    expect(report.state.data.session?.items).toEqual([{ cardId: 'c1', answer: null }])
    expect(report.issues).toHaveLength(1)
  })
})
