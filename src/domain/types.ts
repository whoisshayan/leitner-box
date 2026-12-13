/**
 * Domain model. Every shape that is persisted, imported or exported is declared here.
 * All times are epoch milliseconds so they survive JSON unchanged.
 */

export type BoxNumber = 1 | 2 | 3 | 4 | 5

/** Input to the Leitner rules. */
export type AnswerResult = 'correct' | 'wrong'

/**
 * What happened to a card in a session. A timeout is a wrong answer that is also
 * counted as "timed out" — one field, so "correct but timed out" cannot exist.
 */
export type AnswerOutcome = 'correct' | 'wrong' | 'timeout'

export type IntervalUnit = 'day' | 'minute'

export type SessionMode = 'normal' | 'timed'

/** Milliseconds since the Unix epoch. */
export type Timestamp = number

export interface Deck {
  id: string
  name: string
  createdAt: Timestamp
}

/** The part of a card owned by the Leitner rules. */
export interface CardSchedule {
  box: BoxNumber
  nextReviewAt: Timestamp
  /** null until the card is answered for the first time; lets a unit switch recompute nextReviewAt */
  lastReviewedAt: Timestamp | null
}

interface CardBase extends CardSchedule {
  id: string
  deckId: string
  question: string
  answer: string
  createdAt: Timestamp
}

export interface BasicCard extends CardBase {
  kind: 'basic'
}

/**
 * One card per blank of a ClozeNote. `question`/`answer` are generated from the note text by
 * src/domain/cloze.ts and regenerated on load/import, so they cannot drift from it.
 */
export interface ClozeCard extends CardBase {
  kind: 'cloze'
  noteId: string
  /** normalized content of the blank this card hides; unique within its note */
  blankKey: string
}

export type Flashcard = BasicCard | ClozeCard

/** Source text of a group of cloze cards, stored once. */
export interface ClozeNote {
  id: string
  deckId: string
  /** e.g. "پایتخت ایران [[تهران]] است" */
  text: string
  createdAt: Timestamp
}

export interface SessionAnswer {
  outcome: AnswerOutcome
  answeredAt: Timestamp
  /** schedule before/after the answer: Undo restores `before`, Redo re-applies `after` */
  before: CardSchedule
  after: CardSchedule
}

/** One slot per card, so a card can never be answered twice in a session. */
export interface SessionItem {
  cardId: string
  answer: SessionAnswer | null
}

/**
 * The unfinished study session (at most one). The current card is derived: the first item
 * without an answer whose card still exists. "Answer revealed" and the timed-mode deadline are
 * UI state and are not persisted, so a reload shows the same card question-side with a fresh timer.
 */
export interface StudySession {
  id: string
  deckId: string
  mode: SessionMode
  startedAt: Timestamp
  /** due cards at start, oldest review time first; fixed for the whole session */
  items: SessionItem[]
}

/** Result of a finished session, kept in history so the result page survives reloads. */
export interface SessionSummary {
  /** equals the StudySession id, so recording a result twice cannot duplicate it */
  id: string
  deckId: string
  /** snapshot, so history stays readable after the deck is deleted */
  deckName: string
  mode: SessionMode
  startedAt: Timestamp
  endedAt: Timestamp
  /** answered + unanswered cards that still existed when the session ended */
  totalCards: number
  correct: number
  /** includes timeouts */
  wrong: number
  /** subset of `wrong` */
  timedOut: number
  boxChanged: number
  /** the user pressed "end session" before answering every card */
  endedEarly: boolean
}

export interface Settings {
  intervalUnit: IntervalUnit
}

/** Everything under the `leitner:v1:data` key. One key → one atomic write for related records. */
export interface AppData {
  decks: Deck[]
  notes: ClozeNote[]
  cards: Flashcard[]
  session: StudySession | null
}
