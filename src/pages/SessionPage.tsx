import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useConfirm } from '../components/confirm/useConfirm.ts'
import { ClozeText } from '../components/ClozeText.tsx'
import { EmptyState } from '../components/EmptyState.tsx'
import { parseCloze, type ClozeSegment } from '../domain/cloze.ts'
import { cardsById, currentCardId, resolveTimedOutcome, tally, TIMED_SECONDS, WARNING_SECONDS, type SessionTally } from '../domain/session.ts'
import type { AnswerResult, Flashcard, StudySession } from '../domain/types.ts'
import { useCardDeadline, useTicker } from '../hooks/useCardDeadline.ts'
import { useDocumentTitle } from '../hooks/useDocumentTitle.ts'
import { cx } from '../lib/cx.ts'
import { formatNumber } from '../lib/format.ts'
import { isActivatable, shouldIgnoreShortcut } from '../lib/keyboard.ts'
import { useAppActions, useAppState } from '../state/hooks.ts'
import styles from './SessionPage.module.css'

/** A second click of a double click, or a click this soon after a card appears, must not reveal it. */
const REVEAL_GUARD_MS = 300
const TIMED_MS = TIMED_SECONDS * 1000

export function SessionPage() {
  useDocumentTitle('جلسه مطالعه')
  const { data } = useAppState()
  const session = data.session
  if (!session) {
    return (
      <EmptyState
        title="جلسه فعالی ندارید"
        action={
          <Link to="/study" className="btn btn-primary">
            رفتن به جلسات مطالعه
          </Link>
        }
      >
        از صفحه جلسات مطالعه یا صفحه یک مجموعه، مرور را شروع کنید.
      </EmptyState>
    )
  }
  return <ActiveSession session={session} />
}

function ActiveSession({ session }: { session: StudySession }) {
  const { data, undo: history } = useAppState()
  const actions = useAppActions()
  const confirm = useConfirm()
  const navigate = useNavigate()

  const cards = useMemo(() => cardsById(data.cards), [data.cards])
  const counts = useMemo(() => tally(session, cards), [session, cards])
  const cardId = currentCardId(session, cards)
  const card = cardId === null ? undefined : cards.get(cardId)
  const deckName = data.decks.find((deck) => deck.id === session.deckId)?.name ?? ''

  const showResult = useCallback(() => {
    actions.finishSession(session.id)
    navigate(`/study/results/${encodeURIComponent(session.id)}`, { replace: true })
  }, [actions, navigate, session.id])

  // Undo/Redo: normal sessions only (the reducer refuses them in timed mode as well)
  const undoable = session.mode === 'normal'
  const canUndo = undoable && history.undo.length > 0
  const canRedo = undoable && history.redo.length > 0
  const undo = useCallback(() => actions.undo(session.id), [actions, session.id])
  const redo = useCallback(() => actions.redo(session.id), [actions, session.id])

  useEffect(() => {
    if (!undoable) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnoreShortcut(event) || !event.ctrlKey) return
      if (event.code === 'KeyZ' && !event.shiftKey) {
        event.preventDefault()
        undo()
      } else if (event.code === 'KeyY' || (event.code === 'KeyZ' && event.shiftKey)) {
        event.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [undoable, undo, redo])

  const endEarly = async () => {
    const confirmed = await confirm({
      title: 'جلسه همین حالا پایان یابد؟',
      message: 'نتیجه تا همین کارت ثبت می‌شود و کارت‌های پاسخ‌داده‌نشده دست نمی‌خورند.',
      confirmLabel: 'پایان جلسه',
    })
    if (confirmed) showResult()
  }

  return (
    <div className={styles.page}>
      <SessionBar deckName={deckName} session={session} counts={counts} finished={!card} onEnd={() => void endEarly()} />
      {card ? (
        <StudyCard key={`${session.id}:${card.id}`} session={session} card={card} />
      ) : (
        <section className={cx('panel', styles.finished)} aria-labelledby="finished-title">
          <h1 id="finished-title" className={styles.finishedTitle}>
            همه کارت‌های این جلسه مرور شد
          </h1>
          <p className="muted">
            {formatNumber(counts.correct)} درست و {formatNumber(counts.wrong)} غلط. با «مشاهده نتیجه» جلسه در تاریخچه ثبت می‌شود.
          </p>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={showResult} autoFocus>
              مشاهده نتیجه
            </button>
            {canUndo ? (
              <button type="button" className="btn btn-secondary" onClick={undo}>
                بازگردانی آخرین پاسخ
              </button>
            ) : null}
          </div>
        </section>
      )}
      <div className={styles.history} role="group" aria-label="بازگردانی پاسخ">
        <button type="button" className="btn btn-ghost btn-sm" onClick={undo} disabled={!canUndo} aria-keyshortcuts="Control+Z">
          بازگردانی <kbd>Ctrl+Z</kbd>
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={redo} disabled={!canRedo} aria-keyshortcuts="Control+Y">
          انجام دوباره <kbd>Ctrl+Y</kbd>
        </button>
        {undoable ? null : <span className={styles.historyNote}>در مرور زمان‌دار بازگردانی ممکن نیست.</span>}
      </div>
    </div>
  )
}

interface SessionBarProps {
  deckName: string
  session: StudySession
  counts: SessionTally
  finished: boolean
  onEnd: () => void
}

function SessionBar({ deckName, session, counts, finished, onEnd }: SessionBarProps) {
  const position = finished ? counts.total : Math.min(counts.answered + 1, counts.total)
  return (
    <header className={styles.bar}>
      <div className={styles.title}>
        <p className={cx(styles.deck, 'user-text')} dir="auto">
          {deckName}
        </p>
        <p className={styles.mode}>{session.mode === 'timed' ? `مرور زمان‌دار، ${formatNumber(TIMED_SECONDS)} ثانیه برای هر کارت` : 'مرور'}</p>
      </div>
      <dl className={styles.stats}>
        <div>
          <dt>کارت</dt>
          <dd>
            {formatNumber(position)} از {formatNumber(counts.total)}
          </dd>
        </div>
        <div className={styles.correct}>
          <dt>درست</dt>
          <dd>{formatNumber(counts.correct)}</dd>
        </div>
        <div className={styles.wrong}>
          <dt>غلط</dt>
          <dd>{formatNumber(counts.wrong)}</dd>
        </div>
      </dl>
      <div className={styles.barActions}>
        <Link to="/study" className="btn btn-ghost btn-sm" title="جلسه می‌ماند و بعدا از همین کارت ادامه می‌دهید">
          خروج موقت
        </Link>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onEnd}>
          پایان جلسه
        </button>
      </div>
    </header>
  )
}

/**
 * One card of the session. Keyed by session + card id, so "revealed", the deadline and every
 * listener belong to exactly this card and are reset/cleaned up when the next card appears.
 */
function StudyCard({ session, card }: { session: StudySession; card: Flashcard }) {
  const actions = useAppActions()
  const { data } = useAppState()
  // a cloze card is shown as its sentence: its own blank as […], then filled in on the answer side
  const noteText = card.kind === 'cloze' ? data.notes.find((note) => note.id === card.noteId)?.text : undefined
  const segments = useMemo<ClozeSegment[] | null>(() => {
    if (noteText === undefined) return null
    const parsed = parseCloze(noteText)
    return parsed.ok ? parsed.segments : null
  }, [noteText])
  const blankKey = card.kind === 'cloze' ? card.blankKey : null
  const [revealed, setRevealed] = useState(false)
  const shownAt = useRef(Number.POSITIVE_INFINITY)
  const cardRef = useRef<HTMLDivElement>(null)
  const timed = session.mode === 'timed'

  const onExpire = useCallback(
    (deadline: number) => actions.answer(session.id, card.id, 'timeout', deadline),
    [actions, session.id, card.id],
  )
  const deadline = useCardDeadline(timed ? TIMED_MS : null, onExpire)

  useEffect(() => {
    shownAt.current = performance.now()
    // keyboard focus on the card, never on an answer button (Space would "click" it)
    cardRef.current?.focus({ preventScroll: true })
  }, [])

  const reveal = useCallback((clickCount: number) => {
    if (clickCount > 1 || performance.now() - shownAt.current < REVEAL_GUARD_MS) return
    setRevealed(true)
  }, [])

  const respond = useCallback(
    (choice: AnswerResult) => {
      // the moment the user acted; in timed mode a click at/after the deadline is a timeout at the deadline
      const at = Date.now()
      const result = timed ? resolveTimedOutcome(choice, at, deadline) : { outcome: choice, at }
      actions.answer(session.id, card.id, result.outcome, result.at)
    },
    [actions, session.id, card.id, timed, deadline],
  )

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (shouldIgnoreShortcut(event) || event.ctrlKey) return
      if (event.code === 'Space') {
        if (isActivatable(event.target)) return
        event.preventDefault()
        if (!revealed) reveal(1)
        return
      }
      if (!revealed) return
      if (event.code === 'Digit1' || event.code === 'Numpad1') {
        event.preventDefault()
        respond('wrong')
      } else if (event.code === 'Digit2' || event.code === 'Numpad2') {
        event.preventDefault()
        respond('correct')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [revealed, reveal, respond])

  const onAnswerClick = (choice: AnswerResult) => (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail > 1) return
    respond(choice)
  }

  return (
    <div className={styles.study}>
      {timed ? <Countdown deadline={deadline} /> : null}

      <div className={styles.scene}>
        <div
          ref={cardRef}
          className={cx(styles.card, revealed && styles.flipped)}
          tabIndex={-1}
          role="group"
          aria-roledescription="فلش‌کارت"
          aria-label={revealed ? 'پاسخ کارت' : 'سوال کارت'}
        >
          <section className={cx(styles.face, styles.front)} inert={revealed} aria-hidden={revealed}>
            <p className={styles.side}>سوال</p>
            <p className={cx(styles.text, 'user-text')} dir="auto">
              {segments ? <ClozeText segments={segments} hiddenKey={blankKey} /> : card.question}
            </p>
          </section>
          <section className={cx(styles.face, styles.back)} inert={!revealed} aria-hidden={!revealed}>
            <p className={styles.side}>پاسخ</p>
            {segments ? (
              <p className={cx(styles.text, 'user-text')} dir="auto">
                <ClozeText segments={segments} revealedKey={blankKey} />
              </p>
            ) : (
              <>
                <p className={cx(styles.questionEcho, 'user-text')} dir="auto">
                  {card.question}
                </p>
                <p className={cx(styles.text, 'user-text')} dir="auto">
                  {card.answer}
                </p>
              </>
            )}
          </section>
        </div>
      </div>

      <div className={styles.controls} aria-live="polite">
        {revealed ? (
          <>
            <button type="button" className={cx('btn', styles.wrongButton)} onClick={onAnswerClick('wrong')}>
              بلد نبودم <kbd>۱</kbd>
            </button>
            <button type="button" className={cx('btn btn-success', styles.answerButton)} onClick={onAnswerClick('correct')}>
              بلد بودم <kbd>۲</kbd>
            </button>
          </>
        ) : (
          <button type="button" className={cx('btn btn-primary', styles.revealButton)} onClick={(event) => reveal(event.detail)}>
            نمایش پاسخ <kbd>فاصله</kbd>
          </button>
        )}
      </div>
    </div>
  )
}

function Countdown({ deadline }: { deadline: number | null }) {
  const now = useTicker(deadline !== null)
  if (deadline === null) {
    return (
      <p className={styles.timer} role="timer">
        زمان این کارت با دیدن صفحه شروع می‌شود.
      </p>
    )
  }
  // clamped: the display clock may lag the deadline by one tick right after the tab became visible
  const remainingMs = Math.min(TIMED_MS, Math.max(0, deadline - now))
  const seconds = Math.ceil(remainingMs / 1000)
  const warning = seconds <= WARNING_SECONDS
  return (
    <div className={cx(styles.timer, warning && styles.warning)} role="timer" aria-live="off">
      <div className={styles.track} aria-hidden="true">
        <div className={styles.fill} style={{ inlineSize: `${(remainingMs / TIMED_MS) * 100}%` }} />
      </div>
      <p className={styles.timerText}>
        {formatNumber(seconds)} ثانیه
        {warning ? <strong className={styles.warningText}> زمان رو به پایان است</strong> : null}
      </p>
    </div>
  )
}
