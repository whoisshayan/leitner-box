import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { BoxStrip } from '../components/BoxStrip.tsx'
import { CardForm } from '../components/CardForm.tsx'
import { useConfirm } from '../components/confirm/useConfirm.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { PageHeader } from '../components/PageHeader.tsx'
import { useToast } from '../components/toast/useToast.ts'
import { statsByDeck, statsOf } from '../domain/cards.ts'
import { isDue } from '../domain/leitner.ts'
import type { Flashcard } from '../domain/types.ts'
import { useDocumentTitle } from '../hooks/useDocumentTitle.ts'
import { useNow } from '../hooks/useNow.ts'
import { useStartStudy } from '../hooks/useStartStudy.ts'
import { formatNumber, formatRelative } from '../lib/format.ts'
import { useAppActions, useAppState } from '../state/hooks.ts'
import { NotFoundPage } from './NotFoundPage.tsx'
import styles from './DeckPage.module.css'

export function DeckPage() {
  const { deckId = '' } = useParams()
  const { data } = useAppState()
  const deck = data.decks.find((candidate) => candidate.id === deckId)
  useDocumentTitle(deck ? deck.name : null)
  if (!deck) return <NotFoundPage subject="این مجموعه" />
  return <DeckView deckId={deck.id} deckName={deck.name} />
}

function DeckView({ deckId, deckName }: { deckId: string; deckName: string }) {
  const { data } = useAppState()
  const actions = useAppActions()
  const notify = useToast()
  const startStudy = useStartStudy()
  const now = useNow()

  const cards = useMemo(
    () => data.cards.filter((card) => card.deckId === deckId).sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id)),
    [data.cards, deckId],
  )
  const stats = useMemo(() => statsOf(statsByDeck(cards, now), deckId), [cards, now, deckId])
  const hasSession = data.session?.deckId === deckId

  return (
    <>
      <PageHeader
        title={deckName}
        back={<Link to="/decks">بازگشت به مجموعه‌ها</Link>}
        description={`${formatNumber(stats.total)} کارت، ${formatNumber(stats.due)} آماده مرور`}
        actions={
          <>
            <button type="button" className="btn btn-primary" onClick={() => void startStudy(deckId, 'normal')}>
              {hasSession ? 'ادامه جلسه' : 'مرور'}
            </button>
            {hasSession ? null : (
              <button type="button" className="btn btn-secondary" onClick={() => void startStudy(deckId, 'timed')}>
                مرور زمان‌دار
              </button>
            )}
            <Link to={`/decks/${encodeURIComponent(deckId)}/quiz`} className="btn btn-ghost">
              آزمون نوشتاری
            </Link>
          </>
        }
      />

      <BoxStrip byBox={stats.byBox} />

      <section className="panel stack" aria-labelledby="add-card-title">
        <h2 id="add-card-title" className={styles.sectionTitle}>
          افزودن کارت
        </h2>
        <CardForm
          submitLabel="افزودن کارت"
          resetOnSubmit
          onSubmit={(question, answer) => {
            actions.addCard(deckId, question, answer)
            notify('کارت اضافه شد و همین حالا آماده مرور است.', 'success')
          }}
        />
      </section>

      <section className="stack" aria-labelledby="cards-title">
        <h2 id="cards-title" className={styles.sectionTitle}>
          کارت‌های این مجموعه
        </h2>
        {cards.length === 0 ? (
          <EmptyState title="این مجموعه کارتی ندارد">با فرم بالا اولین کارت را بسازید؛ کارت تازه در جعبه ۱ است و همان لحظه آماده مرور.</EmptyState>
        ) : (
          <ul className={styles.cards}>
            {cards.map((card) => (
              <CardRow key={card.id} card={card} now={now} />
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

function CardRow({ card, now }: { card: Flashcard; now: number }) {
  const actions = useAppActions()
  const confirm = useConfirm()
  const notify = useToast()
  const [editing, setEditing] = useState(false)
  const due = isDue(card, now)

  const remove = async () => {
    const confirmed = await confirm(
      card.kind === 'cloze'
        ? {
            title: 'این جای خالی حذف شود؟',
            message: `«${card.answer}» در متن به نوشته عادی تبدیل می‌شود. اگر آخرین جای خالی متن باشد، کل متن حذف می‌شود.`,
            confirmLabel: 'حذف کارت',
            danger: true,
          }
        : { title: 'این کارت حذف شود؟', message: card.question, confirmLabel: 'حذف کارت', danger: true },
    )
    if (!confirmed) return
    actions.deleteCard(card.id)
    notify('کارت حذف شد.')
  }

  if (editing && card.kind === 'basic') {
    return (
      <li className={styles.card}>
        <CardForm
          initialQuestion={card.question}
          initialAnswer={card.answer}
          submitLabel="ذخیره تغییرات"
          autoFocus
          onCancel={() => setEditing(false)}
          onSubmit={(question, answer) => {
            actions.updateCard(card.id, question, answer)
            setEditing(false)
          }}
        />
      </li>
    )
  }

  return (
    <li className={styles.card}>
      <div className={styles.faces}>
        <p className={`${styles.question} user-text`} dir="auto">
          {card.question}
        </p>
        <p className={`${styles.answer} user-text`} dir="auto">
          {card.answer}
        </p>
      </div>
      <div className={styles.cardFooter}>
        <div className={styles.meta}>
          <span className="badge">جعبه {formatNumber(card.box)}</span>
          {due ? <span className="badge badge-due">آماده مرور</span> : <span>مرور بعدی {formatRelative(card.nextReviewAt, now)}</span>}
          {card.kind === 'cloze' ? <span className="badge">جای خالی</span> : null}
        </div>
        <div className="row">
          {card.kind === 'basic' ? (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>
              ویرایش
            </button>
          ) : null}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void remove()}>
            حذف
          </button>
        </div>
      </div>
    </li>
  )
}
