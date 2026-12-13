import { describe, expect, it } from 'vitest'
import { createBasicCard } from './cards.ts'
import {
  checkAnswer,
  nextQuestion,
  questionsFrom,
  quizStep,
  shuffle,
  startQuiz,
  submitAnswer,
  summarizeQuiz,
  type QuizState,
} from './quiz.ts'
import type { Flashcard } from './types.ts'

const T0 = Date.UTC(2026, 11, 13, 8, 0)

/** A random source that returns `values` in turn, then keeps returning the last one. */
function sequence(...values: number[]): () => number {
  let calls = 0
  return () => {
    const value = values[Math.min(calls, values.length - 1)] ?? 0
    calls += 1
    return value
  }
}

/** Deterministic pseudo-random numbers in [0, 1) (a linear congruential generator). */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32
    return state / 2 ** 32
  }
}

/** random() value that makes shuffle pick item `index` out of `size` remaining ones */
function pick(index: number, size: number): number {
  return (index + 0.5) / size
}

/** Cards c1..cN with question qN / answer aN — full Flashcards, with a box and a review time. */
function cards(count: number): Flashcard[] {
  return Array.from({ length: count }, (_, i) =>
    createBasicCard({ id: `c${i + 1}`, deckId: 'd', question: `q${i + 1}`, answer: `a${i + 1}`, now: T0 }),
  )
}

/** a test over c1..cN in their original order (random always picks the first remaining card) */
function inOrder(count: number): QuizState {
  return startQuiz(cards(count), () => 0)
}

describe('questionsFrom', () => {
  it('copies only id, question and answer — never the box or review times', () => {
    const [question] = questionsFrom(cards(1))
    expect(question).toEqual({ id: 'c1', question: 'q1', answer: 'a1' })
    expect(Object.keys(question ?? {}).sort()).toEqual(['answer', 'id', 'question'])
  })

  it('starts a test whose questions carry no schedule fields', () => {
    const quiz = startQuiz(cards(3), seeded(7))
    for (const question of quiz.questions) {
      expect(Object.keys(question).sort()).toEqual(['answer', 'id', 'question'])
    }
  })
})

describe('shuffle', () => {
  const items = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']

  it('returns a permutation of the items in a new array without changing the input', () => {
    const copy = [...items]
    const result = shuffle(items, seeded(42))
    expect(result).not.toBe(items)
    expect([...result].sort()).toEqual(items)
    expect(items).toEqual(copy)
  })

  it('is deterministic for a fixed random source', () => {
    expect(shuffle(items, seeded(42))).toEqual(shuffle(items, seeded(42)))
    expect(shuffle(items, () => 0)).toEqual(items)
    expect(shuffle(items, () => 0.999)).toEqual([...items].reverse())
    expect(shuffle(['a', 'b', 'c'], sequence(pick(2, 3), pick(0, 2)))).toEqual(['c', 'a', 'b'])
  })

  it('can produce every order, each from exactly one sequence of picks', () => {
    const orders = new Set<string>()
    for (let first = 0; first < 3; first += 1) {
      for (let second = 0; second < 2; second += 1) {
        orders.add(shuffle(['a', 'b', 'c'], sequence(pick(first, 3), pick(second, 2), 0)).join(''))
      }
    }
    expect(orders).toEqual(new Set(['abc', 'acb', 'bac', 'bca', 'cab', 'cba']))
  })

  it('keeps every item even if random() returns out-of-range values', () => {
    for (const bad of [1, 5, -1, Number.NaN]) {
      expect([...shuffle(items, () => bad)].sort()).toEqual(items)
    }
    expect(shuffle([], () => 0.5)).toEqual([])
  })
})

describe('checkAnswer', () => {
  it.each([
    ['Paris', 'Paris', true],
    ['Paris', '  Paris \n', true],
    ['  Paris ', 'Paris', true],
    ['تهران', ' تهران ', true],
    ['Paris', 'paris', false],
    ['Paris', 'PARIS', false],
    ['New York', 'New  York', false],
    ['Paris', 'Pari', false],
  ])('expected %j, given %j → %s', (expected, given, result) => {
    expect(checkAnswer(expected, given)).toBe(result)
  })

  it('counts an empty or whitespace-only answer as wrong', () => {
    expect(checkAnswer('Paris', '')).toBe(false)
    expect(checkAnswer('Paris', '   \t')).toBe(false)
    expect(checkAnswer('', '')).toBe(false)
  })
})

describe('quiz steps', () => {
  it('goes answering → feedback → next question → … → finished', () => {
    let quiz = inOrder(2)
    expect(quizStep(quiz)).toMatchObject({ kind: 'answering', index: 0, question: { id: 'c1' } })

    quiz = submitAnswer(quiz, 'c1', ' a1 ')
    expect(quizStep(quiz)).toMatchObject({ kind: 'feedback', index: 0, answer: { questionId: 'c1', given: 'a1', correct: true } })

    quiz = nextQuestion(quiz, 'c1')
    expect(quizStep(quiz)).toMatchObject({ kind: 'answering', index: 1, question: { id: 'c2' } })

    quiz = submitAnswer(quiz, 'c2', 'A2')
    expect(quizStep(quiz)).toMatchObject({ kind: 'feedback', index: 1, answer: { correct: false } })

    quiz = nextQuestion(quiz, 'c2')
    expect(quizStep(quiz)).toEqual({ kind: 'finished' })
  })

  it('records one answer per question: a second submit or a stale id changes nothing', () => {
    const quiz = inOrder(2)
    expect(submitAnswer(quiz, 'c2', 'a2')).toBe(quiz)

    const answered = submitAnswer(quiz, 'c1', 'wrong')
    expect(submitAnswer(answered, 'c1', 'a1')).toBe(answered)
    expect(submitAnswer(answered, 'c2', 'a2')).toBe(answered)
    expect(nextQuestion(answered, 'c2')).toBe(answered)

    const moved = nextQuestion(answered, 'c1')
    expect(nextQuestion(moved, 'c1')).toBe(moved)
    expect(moved.answers).toHaveLength(1)
  })

  it('ignores answers after the end and treats a test without questions as finished', () => {
    const finished = nextQuestion(submitAnswer(inOrder(1), 'c1', 'a1'), 'c1')
    expect(submitAnswer(finished, 'c1', 'a1')).toBe(finished)
    expect(quizStep(startQuiz([], () => 0))).toEqual({ kind: 'finished' })
  })
})

describe('summarizeQuiz', () => {
  it('counts correct and wrong answers and lists every mistake with question, given and correct answer', () => {
    let quiz = inOrder(4)
    const given = ['a1', '  ', 'A3', ' a4 ']
    given.forEach((text, index) => {
      const id = `c${index + 1}`
      quiz = nextQuestion(submitAnswer(quiz, id, text), id)
    })

    expect(summarizeQuiz(quiz)).toEqual({
      total: 4,
      answered: 4,
      correct: 2,
      wrong: 2,
      mistakes: [
        { questionId: 'c2', question: 'q2', given: '', answer: 'a2' },
        { questionId: 'c3', question: 'q3', given: 'A3', answer: 'a3' },
      ],
    })
  })

  it('follows the shuffled order and counts only answered questions', () => {
    let quiz = startQuiz(cards(3), sequence(pick(2, 3), pick(0, 2)))
    expect(quiz.questions.map((question) => question.id)).toEqual(['c3', 'c1', 'c2'])
    quiz = submitAnswer(quiz, 'c3', 'nope')

    expect(summarizeQuiz(quiz)).toEqual({
      total: 3,
      answered: 1,
      correct: 0,
      wrong: 1,
      mistakes: [{ questionId: 'c3', question: 'q3', given: 'nope', answer: 'a3' }],
    })
  })
})

describe('checkAnswer with multi-line answers', () => {
  it('accepts the lines of a multi-line answer typed with spaces, still case-sensitive', () => {
    expect(checkAnswer('line one\nline two', 'line one line two')).toBe(true)
    expect(checkAnswer('a \r\n b', ' a b ')).toBe(true)
    expect(checkAnswer('Line one\nline two', 'line one line two')).toBe(false)
  })
})
