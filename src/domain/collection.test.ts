import { describe, expect, it } from 'vitest'
import { addBasicCard, addDeck, deleteCard, deleteDeck, EMPTY_DATA, rescheduleAll, saveClozeNote, updateBasicCard } from './collection.ts'
import type { AppData, SessionAnswer, StudySession } from './types.ts'

const T0 = Date.UTC(2026, 11, 13, 8, 0)

function sessionFor(deckId: string, cardIds: string[]): StudySession {
  return { id: 's', deckId, mode: 'normal', startedAt: T0, items: cardIds.map((cardId) => ({ cardId, answer: null })) }
}

function base(): AppData {
  let data = addDeck(EMPTY_DATA, 'd', 'Deck', T0)
  data = addDeck(data, 'e', 'Other', T0)
  data = addBasicCard(data, { id: 'b1', deckId: 'd', question: ' 2+2? ', answer: ' 4 ', now: T0 })
  data = saveClozeNote(data, { noteId: 'n1', deckId: 'd', text: '[[Tehran]] is the capital of [[Iran]]', now: T0, newIds: ['k1', 'k2'] })
  data = addBasicCard(data, { id: 'x1', deckId: 'e', question: 'q', answer: 'a', now: T0 })
  return data
}

describe('cards', () => {
  it('creates trimmed basic cards in box 1, due now', () => {
    const card = base().cards.find((entry) => entry.id === 'b1')
    expect(card).toMatchObject({ kind: 'basic', question: '2+2?', answer: '4', box: 1, nextReviewAt: T0, lastReviewedAt: null })
  })

  it('does not add a card to a missing deck', () => {
    const data = base()
    expect(addBasicCard(data, { id: 'z', deckId: 'missing', question: 'q', answer: 'a', now: T0 })).toBe(data)
  })

  it('editing text keeps the schedule', () => {
    const data = base()
    const moved: AppData = { ...data, cards: data.cards.map((card) => (card.id === 'b1' ? { ...card, box: 3, nextReviewAt: T0 + 99 } : card)) }
    const edited = updateBasicCard(moved, 'b1', 'new q', 'new a')
    expect(edited.cards.find((card) => card.id === 'b1')).toMatchObject({ question: 'new q', answer: 'new a', box: 3, nextReviewAt: T0 + 99 })
  })
})

describe('deleteDeck', () => {
  it('removes the deck with its cards, notes and unfinished session only', () => {
    const data = { ...base(), session: sessionFor('d', ['b1', 'k1', 'k2']) }
    const after = deleteDeck(data, 'd')
    expect(after.decks.map((deck) => deck.id)).toEqual(['e'])
    expect(after.cards.map((card) => card.id)).toEqual(['x1'])
    expect(after.notes).toEqual([])
    expect(after.session).toBeNull()
  })

  it('keeps a session that belongs to another deck', () => {
    const data = { ...base(), session: sessionFor('e', ['x1']) }
    expect(deleteDeck(data, 'd').session?.deckId).toBe('e')
  })
})

describe('cloze notes', () => {
  it('creates one card per blank with generated faces', () => {
    const cloze = base().cards.filter((card) => card.kind === 'cloze')
    expect(cloze.map((card) => [card.id, card.question, card.answer])).toEqual([
      ['k1', '[…] is the capital of Iran', 'Tehran'],
      ['k2', 'Tehran is the capital of […]', 'Iran'],
    ])
  })

  it('ignores invalid text', () => {
    const data = base()
    expect(saveClozeNote(data, { noteId: 'n1', deckId: 'd', text: 'no blanks', now: T0, newIds: [] })).toBe(data)
  })

  it('editing keeps id/box/review time of surviving blanks and only adds/removes the changed ones', () => {
    let data = base()
    data = { ...data, cards: data.cards.map((card) => (card.id === 'k1' ? { ...card, box: 4, nextReviewAt: T0 + 777 } : card)) }
    const edited = saveClozeNote(data, { noteId: 'n1', deckId: 'd', text: 'The capital is [[Tehran]], in [[Asia]]', now: T0 + 5, newIds: ['k3'] })
    const cloze = edited.cards.filter((card) => card.kind === 'cloze')
    expect(cloze.map((card) => card.id).sort()).toEqual(['k1', 'k3'])
    expect(cloze.find((card) => card.id === 'k1')).toMatchObject({ box: 4, nextReviewAt: T0 + 777, question: 'The capital is […], in Asia' })
    expect(cloze.find((card) => card.id === 'k3')).toMatchObject({ box: 1, nextReviewAt: T0 + 5, answer: 'Asia' })
    expect(edited.notes[0]?.text).toBe('The capital is [[Tehran]], in [[Asia]]')
  })

  it('deleting one cloze card turns its blank into text and keeps the sibling', () => {
    const after = deleteCard(base(), 'k1', T0)
    expect(after.notes[0]?.text).toBe('Tehran is the capital of [[Iran]]')
    expect(after.cards.filter((card) => card.kind === 'cloze').map((card) => card.id)).toEqual(['k2'])
  })

  it('deleting the last cloze card deletes the note', () => {
    const after = deleteCard(deleteCard(base(), 'k1', T0), 'k2', T0)
    expect(after.notes).toEqual([])
    expect(after.cards.some((card) => card.kind === 'cloze')).toBe(false)
  })
})

describe('rescheduleAll', () => {
  it('re-derives reviewed cards for the new unit and leaves new cards due', () => {
    const data = base()
    // b1 was answered correctly from box 1 at T0+10 in day mode → box 2, due in 2 days
    const answered: AppData = {
      ...data,
      cards: data.cards.map((card) => (card.id === 'b1' ? { ...card, box: 2, nextReviewAt: T0 + 10 + 2 * 86_400_000, lastReviewedAt: T0 + 10 } : card)),
    }
    const minutes = rescheduleAll(answered, 'minute')
    expect(minutes.cards.find((card) => card.id === 'b1')?.nextReviewAt).toBe(T0 + 10 + 2 * 60_000)
    expect(minutes.cards.find((card) => card.id === 'k1')?.nextReviewAt).toBe(T0)
  })
})

describe('review regressions', () => {
  it('deleting one cloze card keeps the sibling card (id, box, review time) even with brackets in answers', () => {
    let data = addDeck(EMPTY_DATA, 'p', 'Python', T0)
    data = saveClozeNote(data, { noteId: 'n', deckId: 'p', text: 'first item: [[arr[0] ]], size: [[len(arr)]]', now: T0, newIds: ['k1', 'k2'] })
    data = { ...data, cards: data.cards.map((card) => (card.id === 'k1' ? { ...card, box: 4, nextReviewAt: T0 + 8 } : card)) }
    const after = deleteCard(data, 'k2', T0 + 1)
    expect(after.cards).toEqual([expect.objectContaining({ id: 'k1', box: 4, nextReviewAt: T0 + 8, answer: 'arr[0]' })])
    expect(after.notes[0]?.text).toBe('first item: [[arr[0] ]], size: len(arr)')
  })

  it('a session whose remaining cards are all deleted before any answer is discarded', () => {
    const data = { ...base(), session: sessionFor('d', ['b1']) }
    expect(deleteCard(data, 'b1', T0).session).toBeNull()
  })

  it('answered slots survive card deletion; only unanswered slots of missing cards go', () => {
    const answered: SessionAnswer = { outcome: 'correct', answeredAt: T0, before: { box: 1, nextReviewAt: T0, lastReviewedAt: null }, after: { box: 2, nextReviewAt: T0 + 2, lastReviewedAt: T0 } }
    const session: StudySession = { ...sessionFor('d', ['k1', 'k2']), items: [{ cardId: 'b1', answer: answered }, { cardId: 'k1', answer: null }, { cardId: 'k2', answer: null }] }
    const after = deleteCard({ ...base(), session }, 'b1', T0)
    expect(after.session?.items.map((item) => item.cardId)).toEqual(['b1', 'k1', 'k2'])
    const noCloze = deleteCard(deleteCard({ ...base(), session }, 'k1', T0), 'k2', T0)
    expect(noCloze.session?.items.map((item) => item.cardId)).toEqual(['b1'])
  })
})
