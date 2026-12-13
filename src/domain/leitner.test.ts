import { describe, expect, it } from 'vitest'
import { initialSchedule, isDue, nextBox, rescheduleForUnit, resultOf, scheduleAfterAnswer } from './leitner.ts'
import type { AnswerResult, BoxNumber, IntervalUnit } from './types.ts'

/**
 * The Leitner table from PRD §3.4. This table is the specification:
 * do NOT edit it to make the implementation pass.
 *
 * [current box, answer, expected new box, expected interval in units]
 */
const LEITNER_TABLE: ReadonlyArray<readonly [BoxNumber, AnswerResult, BoxNumber, number]> = [
  [1, 'correct', 2, 2],
  [1, 'wrong', 1, 1],
  [2, 'correct', 3, 4],
  [2, 'wrong', 1, 1],
  [3, 'correct', 4, 8],
  [3, 'wrong', 1, 1],
  [4, 'correct', 5, 16],
  [4, 'wrong', 1, 1],
  [5, 'correct', 5, 16],
  [5, 'wrong', 1, 1],
]

const UNIT_MS: ReadonlyArray<readonly [IntervalUnit, number]> = [
  ['day', 86_400_000],
  ['minute', 60_000],
]

const ANSWERED_AT = Date.UTC(2026, 11, 13, 9, 30)

describe('Leitner table', () => {
  for (const [unit, unitMs] of UNIT_MS) {
    describe(`intervals in ${unit}s`, () => {
      it.each(LEITNER_TABLE)(
        'box %i + %s → box %i, next review after %i units',
        (box, result, expectedBox, expectedUnits) => {
          const next = scheduleAfterAnswer({ box, nextReviewAt: 0, lastReviewedAt: null }, result, ANSWERED_AT, unit)
          expect(next.box).toBe(expectedBox)
          expect(next.nextReviewAt - ANSWERED_AT).toBe(expectedUnits * unitMs)
        },
      )
    })
  }

  it('nextBox agrees with the table', () => {
    for (const [box, result, expectedBox] of LEITNER_TABLE) {
      expect(nextBox(box, result)).toBe(expectedBox)
    }
  })

  it('does not depend on the previous review time', () => {
    const late = scheduleAfterAnswer({ box: 2, nextReviewAt: ANSWERED_AT - 10 * 86_400_000, lastReviewedAt: null }, 'correct', ANSWERED_AT, 'day')
    const early = scheduleAfterAnswer({ box: 2, nextReviewAt: ANSWERED_AT, lastReviewedAt: ANSWERED_AT - 86_400_000 }, 'correct', ANSWERED_AT, 'day')
    expect(late).toEqual(early)
  })
})

describe('new cards and due-ness', () => {
  it('a new card is in box 1 and due immediately', () => {
    const schedule = initialSchedule(ANSWERED_AT)
    expect(schedule.box).toBe(1)
    expect(isDue(schedule, ANSWERED_AT)).toBe(true)
  })

  it('a card is due exactly at its review time, not before', () => {
    expect(isDue({ box: 3, nextReviewAt: ANSWERED_AT, lastReviewedAt: null }, ANSWERED_AT - 1)).toBe(false)
    expect(isDue({ box: 3, nextReviewAt: ANSWERED_AT, lastReviewedAt: null }, ANSWERED_AT)).toBe(true)
    expect(isDue({ box: 3, nextReviewAt: ANSWERED_AT, lastReviewedAt: null }, ANSWERED_AT + 1)).toBe(true)
  })
})

describe('outcomes and unit switching', () => {
  it('a timeout follows the wrong-answer row', () => {
    expect(resultOf('timeout')).toBe('wrong')
    expect(resultOf('wrong')).toBe('wrong')
    expect(resultOf('correct')).toBe('correct')
  })

  it('records when the card was reviewed', () => {
    const next = scheduleAfterAnswer(initialSchedule(0), 'correct', ANSWERED_AT, 'minute')
    expect(next.lastReviewedAt).toBe(ANSWERED_AT)
  })

  it('switching to minutes re-derives the review time from the last review', () => {
    const inDays = scheduleAfterAnswer({ box: 3, nextReviewAt: 0, lastReviewedAt: null }, 'correct', ANSWERED_AT, 'day')
    const inMinutes = rescheduleForUnit(inDays, 'minute')
    expect(inMinutes.box).toBe(4)
    expect(inMinutes.nextReviewAt).toBe(ANSWERED_AT + 8 * 60_000)
    expect(rescheduleForUnit(inMinutes, 'day')).toEqual(inDays)
  })

  it('leaves never-reviewed cards due', () => {
    const fresh = initialSchedule(ANSWERED_AT)
    expect(rescheduleForUnit(fresh, 'minute')).toBe(fresh)
  })
})
