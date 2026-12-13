import { Link, useParams } from 'react-router'
import { PageHeader } from '../components/PageHeader.tsx'
import { successRate } from '../domain/session.ts'
import type { SessionSummary } from '../domain/types.ts'
import { useDocumentTitle } from '../hooks/useDocumentTitle.ts'
import { useStartStudy } from '../hooks/useStartStudy.ts'
import { cx } from '../lib/cx.ts'
import { formatDateTime, formatDuration, formatNumber, formatPercent } from '../lib/format.ts'
import { useAppState } from '../state/hooks.ts'
import { NotFoundPage } from './NotFoundPage.tsx'
import styles from './ResultPage.module.css'

export function ResultPage() {
  const { sessionId = '' } = useParams()
  const { history } = useAppState()
  const summary = history.find((entry) => entry.id === sessionId)
  useDocumentTitle(summary ? 'نتیجه جلسه' : null)
  if (!summary) return <NotFoundPage subject="این نتیجه" />
  return <ResultView summary={summary} />
}

function ResultView({ summary }: { summary: SessionSummary }) {
  const { data } = useAppState()
  const startStudy = useStartStudy()
  const deckExists = data.decks.some((deck) => deck.id === summary.deckId)
  const answered = summary.correct + summary.wrong

  const lines: Array<{ label: string; value: string; tone?: 'good' | 'bad' }> = [
    { label: 'درست', value: formatNumber(summary.correct), tone: 'good' },
    { label: summary.mode === 'timed' ? 'غلط (با وقت‌تمام‌شده‌ها)' : 'غلط', value: formatNumber(summary.wrong), tone: 'bad' },
    ...(summary.mode === 'timed' ? [{ label: 'وقت تمام شد', value: formatNumber(summary.timedOut) }] : []),
    { label: 'درصد موفقیت', value: formatPercent(successRate(summary)) },
    { label: 'مدت جلسه', value: formatDuration(summary.endedAt - summary.startedAt) },
    { label: 'کارت‌هایی که جعبه‌شان عوض شد', value: formatNumber(summary.boxChanged) },
    { label: 'پاسخ داده شده', value: `${formatNumber(answered)} از ${formatNumber(summary.totalCards)}` },
  ]

  return (
    <>
      <PageHeader
        title="نتیجه جلسه"
        back={<Link to="/study">بازگشت به جلسات مطالعه</Link>}
        description={
          <>
            <span className="user-text" dir="auto">
              «{summary.deckName}»
            </span>
            {summary.mode === 'timed' ? '، مرور زمان‌دار' : null}، {formatDateTime(summary.endedAt)}
          </>
        }
      />

      <section className={styles.sheet} aria-label="آمار جلسه">
        <p className={styles.heading}>{summary.endedEarly ? 'جلسه پیش از مرور همه کارت‌ها پایان یافت' : 'همه کارت‌های جلسه مرور شد'}</p>
        <dl className={styles.lines}>
          {lines.map((line) => (
            <div key={line.label} className={cx(styles.line, line.tone === 'good' && styles.good, line.tone === 'bad' && styles.bad)}>
              <dt>{line.label}</dt>
              <dd>{line.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <div className="row">
        {deckExists ? (
          <>
            <button type="button" className="btn btn-primary" onClick={() => void startStudy(summary.deckId, summary.mode)}>
              مرور دوباره همین مجموعه
            </button>
            <Link to={`/decks/${encodeURIComponent(summary.deckId)}`} className="btn btn-secondary">
              رفتن به مجموعه
            </Link>
          </>
        ) : (
          <p className="muted">این مجموعه دیگر وجود ندارد.</p>
        )}
      </div>
    </>
  )
}
