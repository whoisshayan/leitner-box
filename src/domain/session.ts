import { dueCardsOf, soonestReview } from './cards.ts'
import { resultOf, scheduleAfterAnswer } from './leitner.ts'
import type {
  AnswerOutcome,
  AnswerResult,
  AppData,
  CardSchedule,
  Flashcard,
  IntervalUnit,
  SessionAnswer,
  SessionMode,
  SessionSummary,
  StudySession,
  Timestamp,
} from './types.ts'

/**
 * Study session state machine — PRD §3.6 / §3.7 / §3.12. All functions are pure.
 *
 * Phases (the "answer revealed" flag is UI state on top of `question`):
 *   question ──reveal──▶ answer ──answer──▶ question (next card) | finished
 * A function that cannot apply returns null, so a stale click, a late timeout or a
 * second click on the same card changes nothing.
 */

/** Seconds per card in timed mode, and when the warning starts. */
export const TIMED_SECONDS = 15
export const WARNING_SECONDS = 5

export type StartPlan =
  /** this deck already has the unfinished session */
  | { kind: 'resume' }
  | { kind: 'empty-deck' }
  | { kind: 'no-due'; nextReviewAt: Timestamp }
  /** another deck has an unfinished session: it must be ended (with the user's consent) first */
  | { kind: 'replace'; current: StudySession }
  | { kind: 'start' }

/** Decide what "study this deck" means right now. Checks run before any confirmation is asked. */
export function planStart(data: AppData, deckId: string, now: Timestamp): StartPlan {
  if (data.session?.deckId === deckId) return { kind: 'resume' }
  const deckCards = data.cards.filter((card) => card.deckId === deckId)
  if (deckCards.length === 0) return { kind: 'empty-deck' }
  if (dueCardsOf(deckCards, deckId, now).length === 0) {
    return { kind: 'no-due', nextReviewAt: soonestReview(deckCards) ?? now }
  }
  if (data.session) return { kind: 'replace', current: data.session }
  return { kind: 'start' }
}

/** A new session over the deck's due cards (oldest review first), or null if none are due. */
export function createSession(data: AppData, id: string, deckId: string, mode: SessionMode, now: Timestamp): StudySession | null {
  const due = dueCardsOf(data.cards, deckId, now)
  if (due.length === 0) return null
  return { id, deckId, mode, startedAt: now, items: due.map((card) => ({ cardId: card.id, answer: null })) }
}

export function cardsById(cards: readonly Flashcard[]): Map<string, Flashcard> {
  return new Map(cards.map((card) => [card.id, card]))
}

/** The card to show: first unanswered item whose card still exists. null = nothing left. */
export function currentCardId(session: StudySession, cards: ReadonlyMap<string, Flashcard>): string | null {
  for (const item of session.items) {
    if (item.answer === null && cards.has(item.cardId)) return item.cardId
  }
  return null
}

export interface SessionTally {
  answered: number
  /** answered + remaining cards that still exist */
  total: number
  correct: number
  /** includes timeouts */
  wrong: number
  timedOut: number
  boxChanged: number
}

/** Session statistics are always derived from the items, so Undo restores them automatically. */
export function tally(session: StudySession, cards: ReadonlyMap<string, Flashcard>): SessionTally {
  const result: SessionTally = { answered: 0, total: 0, correct: 0, wrong: 0, timedOut: 0, boxChanged: 0 }
  for (const { cardId, answer } of session.items) {
    if (answer === null) {
      if (cards.has(cardId)) result.total += 1
      continue
    }
    result.total += 1
    result.answered += 1
    if (answer.outcome === 'correct') result.correct += 1
    else result.wrong += 1
    if (answer.outcome === 'timeout') result.timedOut += 1
    if (answer.before.box !== answer.after.box) result.boxChanged += 1
  }
  return result
}

/** In timed mode a click that arrives at or after the deadline counts as a timeout, recorded at the deadline. */
export function resolveTimedOutcome(
  choice: AnswerResult,
  at: Timestamp,
  deadline: Timestamp | null,
): { outcome: AnswerOutcome; at: Timestamp } {
  if (deadline !== null && at >= deadline) return { outcome: 'timeout', at: deadline }
  return { outcome: choice, at }
}

function scheduleOf(card: CardSchedule): CardSchedule {
  return { box: card.box, nextReviewAt: card.nextReviewAt, lastReviewedAt: card.lastReviewedAt }
}

function sameSchedule(a: CardSchedule, b: CardSchedule): boolean {
  return a.box === b.box && a.nextReviewAt === b.nextReviewAt && a.lastReviewedAt === b.lastReviewedAt
}

/** Replace only the schedule fields of one card; text edits made meanwhile are kept. */
function withSchedule(cards: readonly Flashcard[], cardId: string, schedule: CardSchedule): Flashcard[] {
  return cards.map((card) => (card.id === cardId ? { ...card, ...schedule } : card))
}

function withItemAnswer(session: StudySession, cardId: string, answer: SessionAnswer | null): StudySession {
  return { ...session, items: session.items.map((item) => (item.cardId === cardId ? { ...item, answer } : item)) }
}

export interface AnswerInput {
  sessionId: string
  cardId: string
  outcome: AnswerOutcome
  at: Timestamp
  unit: IntervalUnit
}

/**
 * Record an answer for the current card: moves the card per the Leitner table and fills its slot,
 * in one new AppData. Returns null (no change) when the session is gone or different, the card is
 * not the current one, or a timeout arrives in a normal session.
 */
export function answerCard(data: AppData, input: AnswerInput): AppData | null {
  const session = data.session
  if (!session || session.id !== input.sessionId) return null
  if (input.outcome === 'timeout' && session.mode !== 'timed') return null
  const byId = cardsById(data.cards)
  if (currentCardId(session, byId) !== input.cardId) return null
  const card = byId.get(input.cardId)
  if (!card) return null

  const before = scheduleOf(card)
  const after = scheduleAfterAnswer(before, resultOf(input.outcome), input.at, input.unit)
  const answer: SessionAnswer = { outcome: input.outcome, answeredAt: input.at, before, after }
  return { ...data, cards: withSchedule(data.cards, card.id, after), session: withItemAnswer(session, card.id, answer) }
}

/** Undo the answer of `cardId` (normal mode only). The card must still hold exactly the answer's result. */
export function undoAnswer(data: AppData, sessionId: string, cardId: string): { data: AppData; answer: SessionAnswer } | null {
  const session = data.session
  if (!session || session.id !== sessionId || session.mode !== 'normal') return null
  const item = session.items.find((entry) => entry.cardId === cardId)
  const card = data.cards.find((entry) => entry.id === cardId)
  if (!item?.answer || !card || !sameSchedule(scheduleOf(card), item.answer.after)) return null
  return {
    data: { ...data, cards: withSchedule(data.cards, cardId, item.answer.before), session: withItemAnswer(session, cardId, null) },
    answer: item.answer,
  }
}

/** Re-apply an undone answer exactly as it was recorded (normal mode only, the card must be current again). */
export function redoAnswer(data: AppData, sessionId: string, cardId: string, answer: SessionAnswer): AppData | null {
  const session = data.session
  if (!session || session.id !== sessionId || session.mode !== 'normal') return null
  const byId = cardsById(data.cards)
  const card = byId.get(cardId)
  if (!card || currentCardId(session, byId) !== cardId || !sameSchedule(scheduleOf(card), answer.before)) return null
  return { ...data, cards: withSchedule(data.cards, cardId, answer.after), session: withItemAnswer(session, cardId, answer) }
}

export function summarize(
  session: StudySession,
  cards: ReadonlyMap<string, Flashcard>,
  deckName: string,
  endedAt: Timestamp,
): SessionSummary {
  const counts = tally(session, cards)
  return {
    id: session.id,
    deckId: session.deckId,
    deckName,
    mode: session.mode,
    startedAt: session.startedAt,
    endedAt: Math.max(endedAt, session.startedAt),
    totalCards: counts.total,
    correct: counts.correct,
    wrong: counts.wrong,
    timedOut: counts.timedOut,
    boxChanged: counts.boxChanged,
    endedEarly: currentCardId(session, cards) !== null,
  }
}

/** correct ÷ answered, or null when nothing was answered (shown as "—", never NaN). */
export function successRate(result: Pick<SessionSummary, 'correct' | 'wrong'>): number | null {
  const answered = result.correct + result.wrong
  return answered === 0 ? null : result.correct / answered
}

export const HISTORY_LIMIT = 100

/** Newest first; equal end times ordered by id, so the order never depends on insertion order. */
export function compareHistory(a: SessionSummary, b: SessionSummary): number {
  return b.endedAt - a.endedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

/** Insert or replace by id (finalizing twice is harmless), newest first, capped. */
export function addToHistory(history: readonly SessionSummary[], summary: SessionSummary): SessionSummary[] {
  return [summary, ...history.filter((entry) => entry.id !== summary.id)].sort(compareHistory).slice(0, HISTORY_LIMIT)
}
