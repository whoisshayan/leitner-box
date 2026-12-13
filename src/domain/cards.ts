import { initialSchedule, isDue } from './leitner.ts'
import type { BasicCard, BoxNumber, Flashcard, Timestamp } from './types.ts'

export interface NewBasicCard {
  id: string
  deckId: string
  question: string
  answer: string
  now: Timestamp
}

/** A new card is always in box 1 and due immediately. */
export function createBasicCard({ id, deckId, question, answer, now }: NewBasicCard): BasicCard {
  return { kind: 'basic', id, deckId, question: question.trim(), answer: answer.trim(), ...initialSchedule(now), createdAt: now }
}

/** Editing the text never touches the schedule. */
export function editBasicCard(card: BasicCard, question: string, answer: string): BasicCard {
  return { ...card, question: question.trim(), answer: answer.trim() }
}

/** Review order: oldest review time first; ties broken by creation time, then id (deterministic). */
export function compareForReview(a: Flashcard, b: Flashcard): number {
  return a.nextReviewAt - b.nextReviewAt || a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

/** Due cards of one deck in review order. */
export function dueCardsOf(cards: readonly Flashcard[], deckId: string, now: Timestamp): Flashcard[] {
  return cards.filter((card) => card.deckId === deckId && isDue(card, now)).sort(compareForReview)
}

/** Earliest upcoming review time among `cards`, or null when there are none. */
export function soonestReview(cards: readonly Flashcard[]): Timestamp | null {
  let soonest: Timestamp | null = null
  for (const card of cards) {
    if (soonest === null || card.nextReviewAt < soonest) soonest = card.nextReviewAt
  }
  return soonest
}

export interface DeckStats {
  total: number
  due: number
  byBox: Record<BoxNumber, number>
  /** earliest review time in the deck, null for an empty deck */
  nextReviewAt: Timestamp | null
}

function emptyStats(): DeckStats {
  return { total: 0, due: 0, byBox: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }, nextReviewAt: null }
}

/** Per-deck counts in one pass. Keyed by deck id in a Map (ids are untrusted strings). */
export function statsByDeck(cards: readonly Flashcard[], now: Timestamp): Map<string, DeckStats> {
  const stats = new Map<string, DeckStats>()
  for (const card of cards) {
    const deck = stats.get(card.deckId) ?? emptyStats()
    deck.total += 1
    if (isDue(card, now)) deck.due += 1
    deck.byBox[card.box] += 1
    if (deck.nextReviewAt === null || card.nextReviewAt < deck.nextReviewAt) deck.nextReviewAt = card.nextReviewAt
    stats.set(card.deckId, deck)
  }
  return stats
}

export function statsOf(stats: ReadonlyMap<string, DeckStats>, deckId: string): DeckStats {
  return stats.get(deckId) ?? emptyStats()
}

