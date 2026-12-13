import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router'
import { useConfirm } from '../components/confirm/useConfirm.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { PageHeader } from '../components/PageHeader.tsx'
import { statsByDeck, statsOf } from '../domain/cards.ts'
import { decksInOrder } from '../domain/collection.ts'
import { cardsById, successRate, tally } from '../domain/session.ts'
import type { SessionSummary, StudySession } from '../domain/types.ts'
import { useDocumentTitle } from '../hooks/useDocumentTitle.ts'
import { useNow } from '../hooks/useNow.ts'
import { SESSION_ROUTE, useStartStudy } from '../hooks/useStartStudy.ts'
import { cx } from '../lib/cx.ts'
import { formatDateTime, formatNumber, formatPercent, formatRelative } from '../lib/format.ts'
import { useAppActions, useAppState } from '../state/hooks.ts'
import styles from './StudyPage.module.css'

export function StudyPage() {
  useDocumentTitle('جلسات مطالعه')
  const { data, history } = useAppState()
  const now = useNow()
  const startStudy = useStartStudy()
  const stats = useMemo(() => statsByDeck(data.cards, now), [data.cards, now])
  const decks = useMemo(() => decksInOrder(data.decks), [data.decks])

  return (
    <>
      <PageHeader title="جلسات مطالعه" description="هر جلسه فقط کارت‌های آماده مرورِ یک مجموعه را نشان می‌دهد." />

      {data.session ? <UnfinishedSession session={data.session} now={now} /> : null}

      <section className="stack" aria-labelledby="start-title">
        <h2 id="start-title" className={styles.sectionTitle}>
          شروع جلسه
        </h2>
        {decks.length === 0 ? (
          <EmptyState
            title="هنوز مجموعه‌ای ندارید"
            action={
              <Link to="/decks" className="btn btn-primary">
                ساختن مجموعه
              </Link>
            }
          >
            برای مرور اول یک مجموعه بسازید و چند کارت به آن اضافه کنید.
          </EmptyState>
        ) : (
          <ul className={styles.list}>
            {decks.map((deck) => {
              const deckStats = statsOf(stats, deck.id)
              const isCurrent = data.session?.deckId === deck.id
              return (
                <li key={deck.id} className={styles.row}>
                  <div className={styles.info}>
                    <Link to={`/decks/${encodeURIComponent(deck.id)}`} className={cx(styles.name, 'user-text')} dir="auto">
                      {deck.name}
                    </Link>
                    <p className={styles.meta}>
                      <span className={deckStats.due > 0 ? 'badge badge-due' : 'badge'}>{formatNumber(deckStats.due)} آماده مرور</span>
                      <span>از {formatNumber(deckStats.total)} کارت</span>
                      {deckStats.total > 0 && deckStats.due === 0 && deckStats.nextReviewAt !== null ? (
                        <span>نوبت بعدی {formatRelative(deckStats.nextReviewAt, now)}</span>
                      ) : null}
                    </p>
                  </div>
                  <div className={styles.actions}>
                    {isCurrent ? (
                      <Link to={SESSION_ROUTE} className="btn btn-primary btn-sm">
                        ادامه جلسه
                      </Link>
                    ) : (
                      <>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => void startStudy(deck.id, 'normal')}>
                          مرور
                        </button>
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => void startStudy(deck.id, 'timed')}>
                          مرور زمان‌دار
                        </button>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="stack" aria-labelledby="history-title">
        <h2 id="history-title" className={styles.sectionTitle}>
          تاریخچه
        </h2>
        {history.length === 0 ? (
          <p className={styles.emptyHistory}>هنوز جلسه‌ای ثبت نشده است. نتیجه هر جلسه بعد از پایانش اینجا می‌آید.</p>
        ) : (
          <ol className={styles.list}>
            {history.map((summary) => (
              <HistoryRow key={summary.id} summary={summary} />
            ))}
          </ol>
        )}
      </section>
    </>
  )
}

function UnfinishedSession({ session, now }: { session: StudySession; now: number }) {
  const { data } = useAppState()
  const actions = useAppActions()
  const confirm = useConfirm()
  const navigate = useNavigate()
  const counts = useMemo(() => tally(session, cardsById(data.cards)), [session, data.cards])
  const deckName = data.decks.find((deck) => deck.id === session.deckId)?.name ?? ''

  const finish = async () => {
    const confirmed = await confirm({
      title: 'این جلسه پایان یابد؟',
      message: 'نتیجه تا همین‌جا در تاریخچه ثبت می‌شود و کارت‌های پاسخ‌داده‌نشده دست نمی‌خورند.',
      confirmLabel: 'پایان و ثبت نتیجه',
    })
    if (!confirmed) return
    actions.finishSession(session.id)
    navigate(`/study/results/${encodeURIComponent(session.id)}`)
  }

  return (
    <section className={cx('panel', styles.unfinished)} aria-labelledby="unfinished-title">
      <div className={styles.unfinishedText}>
        <h2 id="unfinished-title" className={styles.sectionTitle}>
          جلسه نیمه‌تمام
        </h2>
        <p>
          <span className="user-text" dir="auto">
            «{deckName}»
          </span>
          {session.mode === 'timed' ? '، زمان‌دار' : null}، {formatNumber(counts.answered)} از {formatNumber(counts.total)} کارت پاسخ داده شده.
        </p>
        <p className="muted">شروع {formatRelative(session.startedAt, now)}</p>
      </div>
      <div className="row">
        <Link to={SESSION_ROUTE} className="btn btn-primary">
          ادامه جلسه
        </Link>
        <button type="button" className="btn btn-secondary" onClick={() => void finish()}>
          پایان و ثبت نتیجه
        </button>
      </div>
    </section>
  )
}

function HistoryRow({ summary }: { summary: SessionSummary }) {
  return (
    <li className={styles.row}>
      <div className={styles.info}>
        <Link to={`/study/results/${encodeURIComponent(summary.id)}`} className={cx(styles.name, 'user-text')} dir="auto">
          {summary.deckName}
        </Link>
        <p className={styles.meta}>
          <span>{formatDateTime(summary.endedAt)}</span>
          {summary.mode === 'timed' ? <span className="badge">زمان‌دار</span> : null}
          {summary.endedEarly ? <span className="badge badge-warn">پایان زودهنگام</span> : null}
        </p>
      </div>
      <p className={styles.score}>
        <span className={styles.correct}>{formatNumber(summary.correct)} درست</span>
        <span className={styles.wrong}>{formatNumber(summary.wrong)} غلط</span>
        <strong>{formatPercent(successRate(summary))}</strong>
      </p>
    </li>
  )
}
