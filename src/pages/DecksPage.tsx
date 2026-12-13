import { useMemo, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { BoxStrip } from '../components/BoxStrip.tsx'
import { useConfirm } from '../components/confirm/useConfirm.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { PageHeader } from '../components/PageHeader.tsx'
import { TextField } from '../components/TextField.tsx'
import { useToast } from '../components/toast/useToast.ts'
import { statsByDeck, statsOf, type DeckStats } from '../domain/cards.ts'
import { decksInOrder } from '../domain/collection.ts'
import type { Deck } from '../domain/types.ts'
import { LIMITS, validateDeckName } from '../domain/validation.ts'
import { useDocumentTitle } from '../hooks/useDocumentTitle.ts'
import { useNow } from '../hooks/useNow.ts'
import { useStartStudy } from '../hooks/useStartStudy.ts'
import { formatNumber, formatRelative } from '../lib/format.ts'
import { deckNameError } from '../lib/messages.ts'
import { preventRepeatClick } from '../lib/events.ts'
import { useAppActions, useAppState } from '../state/hooks.ts'
import styles from './DecksPage.module.css'

export function DecksPage() {
  useDocumentTitle('مجموعه‌ها')
  const { data } = useAppState()
  const now = useNow()
  const stats = useMemo(() => statsByDeck(data.cards, now), [data.cards, now])
  const decks = useMemo(() => decksInOrder(data.decks), [data.decks])

  return (
    <>
      <PageHeader title="مجموعه‌ها" description="هر مجموعه یک جعبه لایتنر پنج‌خانه است؛ کارتی که درست جواب بدهید به خانه بعد می‌رود." />
      <CreateDeckForm decks={data.decks} />
      {decks.length === 0 ? (
        <EmptyState title="هنوز مجموعه‌ای نساخته‌اید">
          برای شروع یک نام در فرم بالا بنویسید؛ مثلا «لغت‌های انگلیسی». از تنظیمات هم می‌توانید یک فایل JSON وارد کنید.
        </EmptyState>
      ) : (
        <ul className={styles.list} aria-label="فهرست مجموعه‌ها">
          {decks.map((deck) => (
            <DeckRow key={deck.id} deck={deck} stats={statsOf(stats, deck.id)} now={now} hasSession={data.session?.deckId === deck.id} />
          ))}
        </ul>
      )}
    </>
  )
}

function CreateDeckForm({ decks }: { decks: readonly Deck[] }) {
  const actions = useAppActions()
  const notify = useToast()
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const message = deckNameError(validateDeckName(name, decks), LIMITS.deckName)
    if (message) {
      setError(message)
      return
    }
    actions.createDeck(name)
    notify(`مجموعه «${name.trim()}» ساخته شد.`, 'success')
    setName('')
  }

  return (
    <form className={styles.create} onSubmit={submit} noValidate>
      <TextField
        label="نام مجموعه تازه"
        value={name}
        onChange={(value) => {
          setName(value)
          setError(null)
        }}
        error={error}
        maxLength={LIMITS.deckName}
        placeholder="مثلا: لغت‌های فصل ۳"
      />
      <button type="submit" className="btn btn-primary" onClick={preventRepeatClick}>
        ساختن مجموعه
      </button>
    </form>
  )
}

interface DeckRowProps {
  deck: Deck
  stats: DeckStats
  now: number
  hasSession: boolean
}

function DeckRow({ deck, stats, now, hasSession }: DeckRowProps) {
  const { data } = useAppState()
  const actions = useAppActions()
  const confirm = useConfirm()
  const notify = useToast()
  const startStudy = useStartStudy()
  const [renaming, setRenaming] = useState(false)

  const remove = async () => {
    const parts = [`${formatNumber(stats.total)} کارت این مجموعه هم حذف می‌شود.`]
    if (hasSession) parts.push('جلسه نیمه‌تمام آن هم کنار گذاشته می‌شود.')
    const confirmed = await confirm({
      title: `مجموعه «${deck.name}» حذف شود؟`,
      message: `${parts.join(' ')} این کار برگشت‌پذیر نیست.`,
      confirmLabel: 'حذف مجموعه',
      danger: true,
    })
    if (!confirmed) return
    actions.deleteDeck(deck.id)
    notify(`مجموعه «${deck.name}» حذف شد.`)
  }

  return (
    <li className={styles.row}>
      <div className={styles.info}>
        {renaming ? (
          <RenameForm deck={deck} decks={data.decks} onDone={() => setRenaming(false)} />
        ) : (
          <Link to={`/decks/${encodeURIComponent(deck.id)}`} className={`${styles.name} user-text`} dir="auto">
            {deck.name}
          </Link>
        )}
        <p className={styles.meta}>
          <span>{formatNumber(stats.total)} کارت</span>
          <span className={stats.due > 0 ? 'badge badge-due' : 'badge'}>{formatNumber(stats.due)} آماده مرور</span>
          {stats.due === 0 && stats.nextReviewAt !== null ? <span className="muted">نوبت بعدی {formatRelative(stats.nextReviewAt, now)}</span> : null}
          {hasSession ? <span className="badge badge-warn">جلسه نیمه‌تمام</span> : null}
        </p>
      </div>
      <div className={styles.boxes}>
        <BoxStrip byBox={stats.byBox} compact />
      </div>
      <div className={styles.actions}>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => void startStudy(deck.id, 'normal')}>
          {hasSession ? 'ادامه جلسه' : 'مرور'}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRenaming(true)} disabled={renaming}>
          تغییر نام
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => void remove()}>
          حذف
        </button>
      </div>
    </li>
  )
}

function RenameForm({ deck, decks, onDone }: { deck: Deck; decks: readonly Deck[]; onDone: () => void }) {
  const actions = useAppActions()
  const [name, setName] = useState(deck.name)
  const [error, setError] = useState<string | null>(null)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const message = deckNameError(validateDeckName(name, decks, deck.id), LIMITS.deckName)
    if (message) {
      setError(message)
      return
    }
    actions.renameDeck(deck.id, name)
    onDone()
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') onDone()
  }

  return (
    <form className={styles.rename} onSubmit={submit} onKeyDown={onKeyDown} noValidate>
      <TextField
        label="نام تازه"
        value={name}
        onChange={(value) => {
          setName(value)
          setError(null)
        }}
        error={error}
        maxLength={LIMITS.deckName}
        autoFocus
      />
      <div className="row">
        <button type="submit" className="btn btn-primary btn-sm">
          ذخیره نام
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onDone}>
          انصراف
        </button>
      </div>
    </form>
  )
}
