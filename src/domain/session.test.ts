import { describe, expect, it } from 'vitest'
import { addBasicCard, addDeck, deleteCard, EMPTY_DATA } from './collection.ts'
import {
  addToHistory,
  answerCard,
  cardsById,
  createSession,
  currentCardId,
  HISTORY_LIMIT,
  planStart,
  redoAnswer,
  resolveTimedOutcome,
  successRate,
  summarize,
  tally,
  undoAnswer,
} from './session.ts'
import type { AppData, BoxNumber, SessionMode, SessionSummary } from './types.ts'

const T0 = Date.UTC(2026, 11, 13, 8, 0)
const MIN = 60_000

/** deck "d" with cards c1..cN created one millisecond apart (so c1 is the oldest). */
function deckWithCards(count: number): AppData {
  let data = addDeck(EMPTY_DATA, 'd', 'Deck', T0)
  for (let i = 1; i <= count; i += 1) {
    data = addBasicCard(data, { id: `c${i}`, deckId: 'd', question: `q${i}`, answer: `a${i}`, now: T0 + i })
  }
  return data
}

function started(count: number, mode: SessionMode = 'normal'): AppData {
  const data = deckWithCards(count)
  const session = createSession(data, 's1', 'd', mode, T0 + 100)
  if (!session) throw new Error('expected a session')
  return { ...data, session }
}

function answer(data: AppData, cardId: string, outcome: 'correct' | 'wrong' | 'timeout', at = T0 + 200): AppData | null {
  return answerCard(data, { sessionId: 's1', cardId, outcome, at, unit: 'minute' })
}

function must(data: AppData | null): AppData {
  if (!data) throw new Error('expected a change')
  return data
}

describe('planStart', () => {
  it('distinguishes empty deck, nothing due, resume, replace and start', () => {
    const empty = addDeck(EMPTY_DATA, 'd', 'Deck', T0)
    expect(planStart(empty, 'd', T0).kind).toBe('empty-deck')

    const data = deckWithCards(2)
    expect(planStart(data, 'd', T0 + 10).kind).toBe('start')
    expect(planStart(data, 'd', T0)).toEqual({ kind: 'no-due', nextReviewAt: T0 + 1 })

    const withSession = started(2)
    expect(planStart(withSession, 'd', T0 + 10).kind).toBe('resume')
    const second = addBasicCard(addDeck(withSession, 'e', 'Other', T0), { id: 'x', deckId: 'e', question: 'q', answer: 'a', now: T0 })
    expect(planStart(second, 'e', T0 + 10).kind).toBe('replace')
  })

  it('checks due cards before asking to replace another session', () => {
    const data = addBasicCard(addDeck(started(1), 'e', 'Other', T0), { id: 'x', deckId: 'e', question: 'q', answer: 'a', now: T0 + 5 * MIN })
    expect(planStart(data, 'e', T0 + MIN).kind).toBe('no-due')
  })
})

describe('createSession / currentCardId', () => {
  it('queues due cards oldest review first and starts at the first one', () => {
    const data = deckWithCards(3)
    const shuffled = { ...data, cards: [...data.cards].reverse() }
    const session = createSession(shuffled, 's1', 'd', 'normal', T0 + 10)
    expect(session?.items.map((item) => item.cardId)).toEqual(['c1', 'c2', 'c3'])
    if (session) expect(currentCardId(session, cardsById(shuffled.cards))).toBe('c1')
  })

  it('returns null when nothing is due', () => {
    expect(createSession(deckWithCards(1), 's1', 'd', 'normal', T0)).toBeNull()
  })
})

describe('answerCard', () => {
  it('moves the card per the Leitner table and advances to the next card', () => {
    const data = must(answer(started(2), 'c1', 'correct'))
    const card = data.cards.find((entry) => entry.id === 'c1')
    expect(card).toMatchObject({ box: 2, nextReviewAt: T0 + 200 + 2 * MIN, lastReviewedAt: T0 + 200 })
    expect(data.session && currentCardId(data.session, cardsById(data.cards))).toBe('c2')
  })

  it('ignores a second answer for the same card (double click)', () => {
    const once = must(answer(started(2), 'c1', 'correct'))
    expect(answer(once, 'c1', 'correct')).toBeNull()
    expect(answer(once, 'c1', 'wrong')).toBeNull()
  })

  it('ignores answers for a card that is not current, or for another session', () => {
    const data = started(2)
    expect(answer(data, 'c2', 'correct')).toBeNull()
    expect(answerCard(data, { sessionId: 'old', cardId: 'c1', outcome: 'correct', at: T0, unit: 'day' })).toBeNull()
    expect(answerCard({ ...data, session: null }, { sessionId: 's1', cardId: 'c1', outcome: 'wrong', at: T0, unit: 'day' })).toBeNull()
  })

  it('accepts timeouts only in timed sessions and treats them as wrong', () => {
    expect(answer(started(1, 'normal'), 'c1', 'timeout')).toBeNull()
    const timed = must(answer(started(1, 'timed'), 'c1', 'timeout'))
    expect(timed.cards[0]).toMatchObject({ box: 1, nextReviewAt: T0 + 200 + MIN })
  })

  it('leaves unanswered cards untouched', () => {
    const before = started(3)
    const after = must(answer(before, 'c1', 'wrong'))
    expect(after.cards.slice(1)).toEqual(before.cards.slice(1))
  })

  it('skips cards deleted during the session', () => {
    const data = deleteCard(started(3), 'c1', T0)
    expect(data.session && currentCardId(data.session, cardsById(data.cards))).toBe('c2')
  })
})

describe('tally and summary', () => {
  it('counts correct, wrong, timeouts and box changes', () => {
    let data = started(3, 'timed')
    data = must(answer(data, 'c1', 'correct'))
    data = must(answer(data, 'c2', 'wrong'))
    data = must(answer(data, 'c3', 'timeout'))
    const session = data.session
    if (!session) throw new Error('session expected')
    const counts = tally(session, cardsById(data.cards))
    expect(counts).toEqual({ answered: 3, total: 3, correct: 1, wrong: 2, timedOut: 1, boxChanged: 1 })

    const summary = summarize(session, cardsById(data.cards), 'Deck', T0 + 5 * MIN)
    expect(summary).toMatchObject({ id: 's1', correct: 1, wrong: 2, timedOut: 1, boxChanged: 1, endedEarly: false })
    expect(summary.endedAt - summary.startedAt).toBe(5 * MIN - 100)
  })

  it('marks an early end and keeps the total meaningful', () => {
    const data = must(answer(started(3), 'c1', 'correct'))
    const session = data.session
    if (!session) throw new Error('session expected')
    expect(summarize(session, cardsById(data.cards), 'Deck', T0 + MIN)).toMatchObject({ totalCards: 3, endedEarly: true })
  })

  it('never divides by zero', () => {
    expect(successRate({ correct: 0, wrong: 0 })).toBeNull()
    expect(successRate({ correct: 3, wrong: 1 })).toBe(0.75)
  })

  it('records each session once and keeps the newest results', () => {
    const base: Omit<SessionSummary, 'id' | 'endedAt'> = { deckId: 'd', deckName: 'D', mode: 'normal', startedAt: 0, totalCards: 1, correct: 1, wrong: 0, timedOut: 0, boxChanged: 1, endedEarly: false }
    let history = addToHistory([], { ...base, id: 'a', endedAt: 1 })
    history = addToHistory(history, { ...base, id: 'a', endedAt: 1 })
    expect(history).toHaveLength(1)
    for (let i = 0; i < HISTORY_LIMIT + 5; i += 1) history = addToHistory(history, { ...base, id: `s${i}`, endedAt: 10 + i })
    expect(history).toHaveLength(HISTORY_LIMIT)
    expect(history[0]?.id).toBe(`s${HISTORY_LIMIT + 4}`)
  })
})

describe('undo / redo', () => {
  it('undo restores the card schedule and the stats; redo re-applies the same result', () => {
    const start = started(2)
    const answered = must(answer(start, 'c1', 'correct'))
    const undone = undoAnswer(answered, 's1', 'c1')
    if (!undone) throw new Error('undo expected')
    expect(undone.data.cards).toEqual(start.cards)
    expect(undone.data.session).toEqual(start.session)

    const redone = must(redoAnswer(undone.data, 's1', 'c1', undone.answer))
    expect(redone).toEqual(answered)
  })

  it('is refused in timed sessions', () => {
    const answered = must(answer(started(2, 'timed'), 'c1', 'correct'))
    expect(undoAnswer(answered, 's1', 'c1')).toBeNull()
  })

  it('refuses to undo a card whose schedule changed elsewhere, or that was deleted', () => {
    const answered = must(answer(started(2), 'c1', 'correct'))
    const lastBox: BoxNumber = 5
    const moved = { ...answered, cards: answered.cards.map((card) => (card.id === 'c1' ? { ...card, box: lastBox } : card)) }
    expect(undoAnswer(moved, 's1', 'c1')).toBeNull()
    expect(undoAnswer(deleteCard(answered, 'c1', T0), 's1', 'c1')).toBeNull()
  })

  it('refuses to redo once another card is current', () => {
    const answered = must(answer(started(2), 'c1', 'correct'))
    const undone = undoAnswer(answered, 's1', 'c1')
    if (!undone) throw new Error('undo expected')
    const skipped = deleteCard(undone.data, 'c1', T0)
    expect(redoAnswer(skipped, 's1', 'c1', undone.answer)).toBeNull()
  })
})

describe('resolveTimedOutcome', () => {
  it('turns a click at or after the deadline into a timeout recorded at the deadline', () => {
    expect(resolveTimedOutcome('correct', 1000, 2000)).toEqual({ outcome: 'correct', at: 1000 })
    expect(resolveTimedOutcome('correct', 2000, 2000)).toEqual({ outcome: 'timeout', at: 2000 })
    expect(resolveTimedOutcome('wrong', 2600, 2000)).toEqual({ outcome: 'timeout', at: 2000 })
    expect(resolveTimedOutcome('correct', 9999, null)).toEqual({ outcome: 'correct', at: 9999 })
  })
})
