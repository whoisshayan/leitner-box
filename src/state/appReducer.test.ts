import { describe, expect, it } from 'vitest'
import { DEFAULT_STATE } from '../storage/persistence.ts'
import { appReducer, initialAppState, type AppAction, type AppState } from './appReducer.ts'

const T0 = Date.UTC(2026, 11, 13, 9, 0)

function run(state: AppState, ...actions: AppAction[]): AppState {
  return actions.reduce(appReducer, state)
}

/** Deck "d" with three cards created 1 ms apart, nothing answered yet. */
function seeded(): AppState {
  return run(
    initialAppState(DEFAULT_STATE),
    { type: 'deck/add', id: 'd', name: 'Words', now: T0 },
    { type: 'card/add', input: { id: 'c1', deckId: 'd', question: 'one', answer: '1', now: T0 + 1 } },
    { type: 'card/add', input: { id: 'c2', deckId: 'd', question: 'two', answer: '2', now: T0 + 2 } },
    { type: 'card/add', input: { id: 'c3', deckId: 'd', question: 'three', answer: '3', now: T0 + 3 } },
  )
}

const start = (mode: 'normal' | 'timed' = 'normal'): AppAction => ({
  type: 'session/start',
  sessionId: 's1',
  deckId: 'd',
  mode,
  now: T0 + 10,
  replaceExisting: false,
})

const answer = (cardId: string, outcome: 'correct' | 'wrong' | 'timeout' = 'correct'): AppAction => ({
  type: 'session/answer',
  sessionId: 's1',
  cardId,
  outcome,
  at: T0 + 20,
})

function box(state: AppState, cardId: string) {
  return state.data.cards.find((card) => card.id === cardId)?.box
}

describe('decks and cards', () => {
  it('rejects invalid input even if a form let it through', () => {
    const state = seeded()
    expect(run(state, { type: 'deck/add', id: 'x', name: ' WORDS ', now: T0 })).toBe(state)
    expect(run(state, { type: 'deck/add', id: 'x', name: '   ', now: T0 })).toBe(state)
    expect(run(state, { type: 'card/add', input: { id: 'c9', deckId: 'd', question: ' ', answer: 'a', now: T0 } })).toBe(state)
    expect(run(state, { type: 'card/update', id: 'c1', question: 'q', answer: '' })).toBe(state)
  })

  it('deleting a deck removes its unfinished session', () => {
    const state = run(seeded(), start(), { type: 'deck/delete', id: 'd' })
    expect(state.data.session).toBeNull()
    expect(state.data.cards).toEqual([])
  })
})

describe('study session', () => {
  it('a duplicated answer dispatch (double click) changes nothing the second time', () => {
    const once = run(seeded(), start(), answer('c1'))
    expect(appReducer(once, answer('c1'))).toBe(once)
    expect(box(once, 'c1')).toBe(2)
  })

  it('only one unfinished session: a second start is ignored unless replacing', () => {
    const state = run(seeded(), start(), { type: 'deck/add', id: 'e', name: 'Other', now: T0 }, {
      type: 'card/add',
      input: { id: 'x', deckId: 'e', question: 'q', answer: 'a', now: T0 },
    })
    const ignored = run(state, { type: 'session/start', sessionId: 's2', deckId: 'e', mode: 'normal', now: T0 + 30, replaceExisting: false })
    expect(ignored).toBe(state)

    const replaced = run(state, answer('c1'), { type: 'session/start', sessionId: 's2', deckId: 'e', mode: 'normal', now: T0 + 30, replaceExisting: true })
    expect(replaced.data.session?.id).toBe('s2')
    expect(replaced.history[0]).toMatchObject({ id: 's1', correct: 1, endedEarly: true })
  })

  it('finishing records the result once and closes the session', () => {
    const state = run(seeded(), start(), answer('c1'), answer('c2', 'wrong'), answer('c3'))
    const finished = run(state, { type: 'session/finish', sessionId: 's1', now: T0 + 60_000 })
    expect(finished.data.session).toBeNull()
    expect(finished.history).toHaveLength(1)
    expect(finished.history[0]).toMatchObject({ correct: 2, wrong: 1, boxChanged: 2, endedEarly: false })
    expect(run(finished, { type: 'session/finish', sessionId: 's1', now: T0 + 70_000 })).toBe(finished)
  })

  it('uses the interval unit from settings', () => {
    const state = run(seeded(), { type: 'settings/interval-unit', unit: 'minute' }, start(), answer('c1'))
    expect(state.data.cards.find((card) => card.id === 'c1')?.nextReviewAt).toBe(T0 + 20 + 2 * 60_000)
  })
})

describe('undo / redo', () => {
  it('undo restores the card and stats, redo re-applies, a new answer clears redo', () => {
    const base = run(seeded(), start())
    const answered = run(base, answer('c1'))
    const undone = run(answered, { type: 'session/undo', sessionId: 's1' })
    expect(undone.data).toEqual(base.data)
    expect(undone.undo.redo).toHaveLength(1)

    const redone = run(undone, { type: 'session/redo', sessionId: 's1' })
    expect(redone.data).toEqual(answered.data)

    const branched = run(undone, answer('c1', 'wrong'))
    expect(branched.undo.redo).toEqual([])
    expect(run(branched, { type: 'session/redo', sessionId: 's1' })).toBe(branched)
  })

  it('undoes several answers in reverse order', () => {
    const state = run(seeded(), start(), answer('c1'), answer('c2'), { type: 'session/undo', sessionId: 's1' }, { type: 'session/undo', sessionId: 's1' })
    expect(box(state, 'c1')).toBe(1)
    expect(box(state, 'c2')).toBe(1)
    expect(state.undo.undo).toEqual([])
  })

  it('is not available in timed mode', () => {
    const state = run(seeded(), start('timed'), answer('c1'))
    expect(state.undo.undo).toEqual([])
    expect(run(state, { type: 'session/undo', sessionId: 's1' })).toBe(state)
  })

  it('history is cleared by finishing, reloading (hydrate) and deleting cards', () => {
    const answered = run(seeded(), start(), answer('c1'))
    expect(answered.undo.undo).toEqual(['c1'])
    expect(run(answered, { type: 'session/finish', sessionId: 's1', now: T0 + 99 }).undo.undo).toEqual([])
    expect(run(answered, { type: 'storage/hydrate', persisted: answered }).undo.undo).toEqual([])
    expect(run(answered, { type: 'card/delete', id: 'c3', now: T0 }).undo.undo).toEqual([])
  })

  it('text edits keep the history', () => {
    const answered = run(seeded(), start(), answer('c1'))
    expect(run(answered, { type: 'card/update', id: 'c1', question: 'uno', answer: '1' }).undo.undo).toEqual(['c1'])
  })
})

describe('settings', () => {
  it('switching the unit reschedules reviewed cards', () => {
    const answered = run(seeded(), start(), answer('c1'))
    const minutes = run(answered, { type: 'settings/interval-unit', unit: 'minute' })
    expect(minutes.data.cards.find((card) => card.id === 'c1')?.nextReviewAt).toBe(T0 + 20 + 2 * 60_000)
    expect(run(minutes, { type: 'settings/interval-unit', unit: 'minute' })).toBe(minutes)
  })
})
