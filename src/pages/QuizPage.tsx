import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type MouseEvent } from 'react'
import { Link, useParams } from 'react-router'
import { EmptyState } from '../components/EmptyState.tsx'
import { PageHeader } from '../components/PageHeader.tsx'
import {
  nextQuestion,
  quizStep,
  startQuiz,
  submitAnswer,
  summarizeQuiz,
  type QuizAnswer,
  type QuizState,
  type QuizStep,
} from '../domain/quiz.ts'
import { LIMITS } from '../domain/validation.ts'
import { useDocumentTitle } from '../hooks/useDocumentTitle.ts'
import { cx } from '../lib/cx.ts'
import { formatNumber, formatPercent } from '../lib/format.ts'
import { useAppState } from '../state/hooks.ts'
import { NotFoundPage } from './NotFoundPage.tsx'
import styles from './QuizPage.module.css'

/**
 * Written test (PRD §3.13). All quiz state lives in this page and is never dispatched to the app
 * store, so the test cannot change a card's box or review time.
 */
export function QuizPage() {
  const { deckId = '' } = useParams()
  const { data } = useAppState()
  const deck = data.decks.find((candidate) => candidate.id === deckId)
  if (!deck) return <NotFoundPage subject="این مجموعه" />
  // keyed: another deck's quiz starts from its own start screen
  return <QuizView key={deck.id} deckId={deck.id} deckName={deck.name} />
}

function QuizView({ deckId, deckName }: { deckId: string; deckName: string }) {
  useDocumentTitle(`آزمون ${deckName}`)
  const { data } = useAppState()
  const deckCards = useMemo(() => data.cards.filter((card) => card.deckId === deckId), [data.cards, deckId])
  const [quiz, setQuiz] = useState<QuizState | null>(null)
  const deckPath = `/decks/${encodeURIComponent(deckId)}`

  // Math.random is read here, when the user presses the button, never during render.
  const start = () => setQuiz(deckCards.length > 0 ? startQuiz(deckCards, Math.random) : null)
  const submit = useCallback((questionId: string, given: string) => {
    setQuiz((current) => (current === null ? null : submitAnswer(current, questionId, given)))
  }, [])
  const next = useCallback((questionId: string) => {
    setQuiz((current) => (current === null ? null : nextQuestion(current, questionId)))
  }, [])

  const step = quiz === null ? null : quizStep(quiz)

  return (
    <>
      <PageHeader
        title="آزمون نوشتاری"
        back={<Link to={deckPath}>بازگشت به مجموعه</Link>}
        description={
          <>
            مجموعه «
            <bdi className="user-text" dir="auto">
              {deckName}
            </bdi>
            »
          </>
        }
      />
      {quiz === null || step === null ? (
        deckCards.length === 0 ? (
          <EmptyState
            title="این مجموعه کارتی ندارد"
            action={
              <Link to={deckPath} className="btn btn-primary">
                افزودن کارت به مجموعه
              </Link>
            }
          >
            آزمون از کارت‌های همین مجموعه ساخته می‌شود. چند کارت بسازید و دوباره برگردید.
          </EmptyState>
        ) : (
          <StartScreen count={deckCards.length} onStart={start} />
        )
      ) : step.kind === 'finished' ? (
        <Results quiz={quiz} deckPath={deckPath} onRestart={start} />
      ) : (
        <QuestionScreen key={step.question.id} quiz={quiz} step={step} onSubmit={submit} onNext={next} />
      )}
    </>
  )
}

function StartScreen({ count, onStart }: { count: number; onStart: () => void }) {
  return (
    <section className={cx('panel', styles.start)} aria-labelledby="quiz-start-title">
      <h2 id="quiz-start-title" className={styles.startTitle}>
        {formatNumber(count)} سوال به ترتیب تصادفی
      </h2>
      <p>هر بار سوال یک کارت را می‌بینید. پاسخ را بنویسید و با Enter ثبت کنید تا نتیجه و پاسخ درست را ببینید.</p>
      <p className="muted">
        فاصله‌های اول و آخر پاسخ حساب نمی‌شود، ولی بقیه متن، حتی بزرگی و کوچکی حروف انگلیسی، باید دقیقا مثل پاسخ کارت باشد. پاسخ خالی غلط است.
      </p>
      <p className="muted">این آزمون فقط تمرین است و جعبه و زمان مرور هیچ کارتی را تغییر نمی‌دهد.</p>
      <div className={styles.actions}>
        <button type="button" className="btn btn-primary" onClick={onStart}>
          شروع آزمون
        </button>
      </div>
    </section>
  )
}

interface QuestionScreenProps {
  quiz: QuizState
  step: Exclude<QuizStep, { kind: 'finished' }>
  onSubmit: (questionId: string, given: string) => void
  onNext: (questionId: string) => void
}

/** One question: answer it, see the feedback, move on. Keyed by question, so the draft starts empty. */
function QuestionScreen({ quiz, step, onSubmit, onNext }: QuestionScreenProps) {
  const [draft, setDraft] = useState('')
  const inputId = useId()
  const questionTextId = useId()
  const hintId = useId()
  const feedbackId = useId()
  const { question } = step
  const total = quiz.questions.length
  const tally = useMemo(() => summarizeQuiz(quiz), [quiz])
  const feedbackFor = step.kind === 'feedback' ? question.id : null

  // Enter on the input or the focused button already submits the form. This covers Enter after a
  // click on the page moved focus to <body> while the feedback is shown.
  useEffect(() => {
    if (feedbackFor === null) return
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Enter' || event.repeat || event.target !== document.body) return
      event.preventDefault()
      onNext(feedbackFor)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [feedbackFor, onNext])

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (step.kind === 'answering') onSubmit(question.id, draft)
    else onNext(question.id)
  }

  // Holding Enter down must not submit the answer and then skip its feedback.
  const ignoreHeldEnter = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === 'Enter' && event.repeat) event.preventDefault()
  }

  // "ثبت پاسخ" and "سوال بعد" swap in the same spot, so the second click of a double click would
  // skip the feedback or submit the next question empty. Keyboard activation has detail 0.
  const ignoreDoubleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail > 1) event.preventDefault()
  }

  return (
    <form className={styles.quiz} onSubmit={handleSubmit} onKeyDown={ignoreHeldEnter} noValidate>
      <div className={styles.progress}>
        <p>
          سوال {formatNumber(step.index + 1)} از {formatNumber(total)}
        </p>
        <p className={styles.tally}>
          <span className="badge badge-success">درست {formatNumber(tally.correct)}</span>
          <span className="badge badge-danger">غلط {formatNumber(tally.wrong)}</span>
        </p>
      </div>

      <article className={styles.card}>
        <p id={questionTextId} className={cx(styles.question, 'user-text')} dir="auto">
          {question.question}
        </p>
        {step.kind === 'answering' ? (
          <div className="field">
            <label className="field-label" htmlFor={inputId}>
              پاسخ شما
            </label>
            {/* not <TextField>: a case-sensitive answer needs mobile auto-capitalize/correct turned off */}
            <input
              id={inputId}
              className="input"
              type="text"
              dir="auto"
              value={draft}
              onChange={(event) => setDraft(event.currentTarget.value)}
              maxLength={LIMITS.cardText}
              autoFocus
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="done"
              // focus lands here on every question, so a screen reader must hear the question too
              aria-describedby={`${questionTextId} ${hintId}`}
            />
            <span id={hintId} className="field-hint">
              با Enter ثبت می‌شود. فاصله اول و آخر مهم نیست؛ بزرگی و کوچکی حروف مهم است.
            </span>
          </div>
        ) : (
          <Feedback id={feedbackId} answer={step.answer} expected={question.answer} />
        )}
      </article>

      <div className={styles.actions}>
        {/* different keys: the "next" button is a fresh element, so autoFocus moves focus onto it */}
        {step.kind === 'answering' ? (
          <button key="submit" type="submit" className="btn btn-primary" onClick={ignoreDoubleClick}>
            ثبت پاسخ
          </button>
        ) : (
          <button
            key="next"
            type="submit"
            className="btn btn-primary"
            autoFocus
            aria-describedby={feedbackId}
            onClick={ignoreDoubleClick}
          >
            {step.index === total - 1 ? 'دیدن نتیجه' : 'سوال بعد'}
          </button>
        )}
      </div>
    </form>
  )
}

function Feedback({ id, answer, expected }: { id: string; answer: QuizAnswer; expected: string }) {
  return (
    <div id={id} className={cx(styles.feedback, answer.correct ? styles.feedbackCorrect : styles.feedbackWrong)}>
      <p className={styles.verdict}>{answer.correct ? 'درست' : 'غلط'}</p>
      <dl className={styles.answers}>
        {answer.correct ? null : (
          <div>
            <dt>پاسخ شما</dt>
            <GivenAnswer given={answer.given} />
          </div>
        )}
        <div>
          <dt>پاسخ درست</dt>
          <dd className="user-text" dir="auto">
            {expected}
          </dd>
        </div>
      </dl>
    </div>
  )
}

function GivenAnswer({ given }: { given: string }) {
  if (given === '') return <dd className="muted">(خالی)</dd>
  return (
    <dd className="user-text" dir="auto">
      {given}
    </dd>
  )
}

function Results({ quiz, deckPath, onRestart }: { quiz: QuizState; deckPath: string; onRestart: () => void }) {
  const summary = useMemo(() => summarizeQuiz(quiz), [quiz])
  const titleRef = useRef<HTMLHeadingElement>(null)

  // Start keyboard and screen-reader users at the result instead of on a removed button.
  useEffect(() => {
    titleRef.current?.focus()
  }, [])

  return (
    <div className={styles.results}>
      <section className="panel stack" aria-labelledby="quiz-result-title">
        <h2 id="quiz-result-title" ref={titleRef} tabIndex={-1} className={styles.resultTitle}>
          نتیجه آزمون
        </h2>
        <dl className={styles.score}>
          <div className={styles.scoreCorrect}>
            <dt>درست</dt>
            <dd>{formatNumber(summary.correct)}</dd>
          </div>
          <div className={styles.scoreWrong}>
            <dt>غلط</dt>
            <dd>{formatNumber(summary.wrong)}</dd>
          </div>
          <div>
            <dt>موفقیت</dt>
            <dd>{formatPercent(summary.answered === 0 ? null : summary.correct / summary.answered)}</dd>
          </div>
        </dl>
        <div className="row">
          {/* the second click of a double click on "دیدن نتیجه" must not throw this result away */}
          <button type="button" className="btn btn-primary" onClick={(event) => {
              if (event.detail <= 1) onRestart()
            }}
          >
            آزمون دوباره
          </button>
          <Link to={deckPath} className="btn btn-secondary">
            بازگشت به مجموعه
          </Link>
        </div>
      </section>

      <section className="stack" aria-labelledby="quiz-mistakes-title">
        <h3 id="quiz-mistakes-title">پاسخ‌های غلط</h3>
        {summary.mistakes.length === 0 ? (
          <p className="muted">همه پاسخ‌ها درست بود؛ اشتباهی برای مرور نمانده است.</p>
        ) : (
          <ul className={styles.mistakes}>
            {summary.mistakes.map((mistake) => (
              <li key={mistake.questionId} className={styles.mistake}>
                <p className={cx(styles.mistakeQuestion, 'user-text')} dir="auto">
                  {mistake.question}
                </p>
                <dl className={styles.answers}>
                  <div>
                    <dt>پاسخ شما</dt>
                    <GivenAnswer given={mistake.given} />
                  </div>
                  <div>
                    <dt>پاسخ درست</dt>
                    <dd className="user-text" dir="auto">
                      {mistake.answer}
                    </dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
