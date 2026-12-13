import type { Flashcard } from './types.ts'

/**
 * Written test — PRD §3.13 / spec §5.3. Pure functions; randomness is injected by the caller.
 *
 * The test only ever sees a card's text: a QuizQuestion has no box or review time and nothing
 * here returns a card, so by its types alone a quiz cannot change any card's schedule.
 *
 * Steps: answering ──submit──▶ feedback ──next──▶ answering (next question) | finished
 */

/** The only fields of a card the test may read. */
export type QuizSource = Pick<Flashcard, 'id' | 'question' | 'answer'>

export interface QuizQuestion {
  readonly id: string
  readonly question: string
  readonly answer: string
}

export interface QuizAnswer {
  readonly questionId: string
  /** what the user typed, trimmed; '' when left empty */
  readonly given: string
  readonly correct: boolean
}

export interface QuizState {
  /** shuffled once at the start and fixed for the whole test */
  readonly questions: readonly QuizQuestion[]
  /** answers[i] answers questions[i]; one per question at most */
  readonly answers: readonly QuizAnswer[]
  /** the feedback of the latest answer is on screen until the user moves on */
  readonly showingFeedback: boolean
}

export type QuizStep =
  | { kind: 'answering'; index: number; question: QuizQuestion }
  | { kind: 'feedback'; index: number; question: QuizQuestion; answer: QuizAnswer }
  | { kind: 'finished' }

export interface QuizMistake {
  readonly questionId: string
  readonly question: string
  /** trimmed; '' when left empty */
  readonly given: string
  readonly answer: string
}

export interface QuizSummary {
  readonly total: number
  readonly answered: number
  readonly correct: number
  readonly wrong: number
  /** in the order they were asked */
  readonly mistakes: readonly QuizMistake[]
}

/** New objects with the text fields only — box and review times are not copied. */
export function questionsFrom(cards: readonly QuizSource[]): QuizQuestion[] {
  return cards.map((card) => ({ id: card.id, question: card.question, answer: card.answer }))
}

/** 0..size-1 even if `random` misbehaves (returns 1, a negative number or NaN). */
function randomIndex(random: () => number, size: number): number {
  const index = Math.floor(random() * size)
  return Number.isInteger(index) ? Math.min(Math.max(index, 0), size - 1) : 0
}

/**
 * Fisher–Yates: repeatedly move a uniformly chosen item from those not placed yet to the result,
 * so every order is equally likely. `random` returns a number in [0, 1).
 * Returns a new array; `items` is not changed.
 */
export function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const pool = [...items]
  const result: T[] = []
  while (pool.length > 0) {
    result.push(...pool.splice(randomIndex(random, pool.length), 1))
  }
  return result
}

/** A line break (with the spaces around it) counts as one space: the quiz input is a single line. */
function oneLine(text: string): string {
  return text.replace(/[ \t]*(?:\r\n|\r|\n)[ \t]*/g, ' ').trim()
}

/**
 * Spec §5.3: leading/trailing whitespace is ignored, everything else must be exactly the same
 * text (letter case included). An empty answer is always wrong. A multi-line answer is matched by
 * typing its lines separated by spaces, since a line break cannot be typed in the answer field.
 */
export function checkAnswer(expected: string, given: string): boolean {
  const answer = oneLine(given)
  return answer !== '' && answer === oneLine(expected)
}

/** A test over all the given cards in random order. */
export function startQuiz(cards: readonly QuizSource[], random: () => number): QuizState {
  return { questions: shuffle(questionsFrom(cards), random), answers: [], showingFeedback: false }
}

export function quizStep(state: QuizState): QuizStep {
  if (state.showingFeedback) {
    const index = state.answers.length - 1
    const question = state.questions[index]
    const answer = state.answers[index]
    if (question && answer) return { kind: 'feedback', index, question, answer }
  }
  const index = state.answers.length
  const question = state.questions[index]
  return question ? { kind: 'answering', index, question } : { kind: 'finished' }
}

/**
 * Record the answer to the question on screen. Anything else — another question, a question
 * already answered, a second Enter — returns the same state, so one question gets one answer.
 */
export function submitAnswer(state: QuizState, questionId: string, given: string): QuizState {
  const step = quizStep(state)
  if (step.kind !== 'answering' || step.question.id !== questionId) return state
  const answer: QuizAnswer = { questionId, given: given.trim(), correct: checkAnswer(step.question.answer, given) }
  return { questions: state.questions, answers: [...state.answers, answer], showingFeedback: true }
}

/** Leave the feedback of `questionId`; ignored unless that feedback is on screen. */
export function nextQuestion(state: QuizState, questionId: string): QuizState {
  const step = quizStep(state)
  if (step.kind !== 'feedback' || step.question.id !== questionId) return state
  return { questions: state.questions, answers: state.answers, showingFeedback: false }
}

export function summarizeQuiz(state: QuizState): QuizSummary {
  const mistakes: QuizMistake[] = []
  let correct = 0
  state.answers.forEach((answer, index) => {
    if (answer.correct) {
      correct += 1
      return
    }
    const question = state.questions[index]
    if (question) {
      mistakes.push({ questionId: question.id, question: question.question, given: answer.given, answer: question.answer })
    }
  })
  const answered = state.answers.length
  return { total: state.questions.length, answered, correct, wrong: answered - correct, mistakes }
}
