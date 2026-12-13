import type { AnswerOutcome, AnswerResult, BoxNumber, CardSchedule, IntervalUnit, Timestamp } from './types.ts'

/**
 * Leitner rules — the single source of truth for box transitions (PRD §3.4).
 *
 * | box | correct → box / interval | wrong → box / interval |
 * |  1  |        2 / 2             |        1 / 1           |
 * |  2  |        3 / 4             |        1 / 1           |
 * |  3  |        4 / 8             |        1 / 1           |
 * |  4  |        5 / 16            |        1 / 1           |
 * |  5  |        5 / 16            |        1 / 1           |
 *
 * The interval always belongs to the NEW box.
 */

export const BOXES: readonly BoxNumber[] = [1, 2, 3, 4, 5]

export const FIRST_BOX: BoxNumber = 1

/** Review interval of each box, in units (days, or minutes in test mode). */
export const BOX_INTERVALS: Readonly<Record<BoxNumber, number>> = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 16 }

/** Where a correct answer sends a card. Box 5 is the last box, so it stays there. */
const PROMOTED: Readonly<Record<BoxNumber, BoxNumber>> = { 1: 2, 2: 3, 3: 4, 4: 5, 5: 5 }

const UNIT_MS: Readonly<Record<IntervalUnit, number>> = {
  day: 24 * 60 * 60 * 1000,
  minute: 60 * 1000,
}

export function isBoxNumber(value: unknown): value is BoxNumber {
  return value === 1 || value === 2 || value === 3 || value === 4 || value === 5
}

export function nextBox(box: BoxNumber, result: AnswerResult): BoxNumber {
  return result === 'correct' ? PROMOTED[box] : FIRST_BOX
}

export function intervalMs(box: BoxNumber, unit: IntervalUnit): number {
  return BOX_INTERVALS[box] * UNIT_MS[unit]
}

/** A timed-out card follows the "wrong" row of the table. */
export function resultOf(outcome: AnswerOutcome): AnswerResult {
  return outcome === 'correct' ? 'correct' : 'wrong'
}

/** New schedule after answering a card at `answeredAt`. */
export function scheduleAfterAnswer(
  current: CardSchedule,
  result: AnswerResult,
  answeredAt: Timestamp,
  unit: IntervalUnit,
): CardSchedule {
  const box = nextBox(current.box, result)
  return { box, nextReviewAt: answeredAt + intervalMs(box, unit), lastReviewedAt: answeredAt }
}

/**
 * Re-derive the review time after the day/minute setting changes, so test mode applies to cards
 * that were already reviewed. Never-reviewed cards keep their (immediate) review time.
 */
export function rescheduleForUnit(current: CardSchedule, unit: IntervalUnit): CardSchedule {
  if (current.lastReviewedAt === null) return current
  return { ...current, nextReviewAt: current.lastReviewedAt + intervalMs(current.box, unit) }
}

/** Every new card starts in box 1 and is due immediately (spec §2.2). */
export function initialSchedule(now: Timestamp): CardSchedule {
  return { box: FIRST_BOX, nextReviewAt: now, lastReviewedAt: null }
}

/** Longest possible interval; stored review times further away than this are corrupt. */
export const MAX_INTERVAL_MS = intervalMs(5, 'day')

/** Due = the review time has arrived or passed. */
export function isDue(card: CardSchedule, now: Timestamp): boolean {
  return card.nextReviewAt <= now
}
