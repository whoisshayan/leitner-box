import { useId, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { BoxStrip } from '../components/BoxStrip.tsx'
import { CardForm } from '../components/CardForm.tsx'
import { ClozeNoteForm, type ClozeSaveSummary } from '../components/ClozeNoteForm.tsx'
import { ClozeText } from '../components/ClozeText.tsx'
import { useConfirm } from '../components/confirm/useConfirm.ts'
import { EmptyState } from '../components/EmptyState.tsx'
import { PageHeader } from '../components/PageHeader.tsx'
import { useToast } from '../components/toast/useToast.ts'
import { statsByDeck, statsOf } from '../domain/cards.ts'
import { clozePlainText, parseCloze, type ClozeSegment } from '../domain/cloze.ts'
import { isDue } from '../domain/leitner.ts'
import type { ClozeNote, Flashcard } from '../domain/types.ts'
import { useDocumentTitle } from '../hooks/useDocumentTitle.ts'
import { useNow } from '../hooks/useNow.ts'
import { useStartStudy } from '../hooks/useStartStudy.ts'
import { cx } from '../lib/cx.ts'
import { formatNumber, formatRelative } from '../lib/format.ts'
import { useAppActions, useAppState } from '../state/hooks.ts'
import { NotFoundPage } from './NotFoundPage.tsx'
import styles from './DeckPage.module.css'

type CardKind = Flashcard['kind']

const KIND_OPTIONS: ReadonlyArray<{ value: CardKind; label: string }> = [
  { value: 'basic', label: 'کارت ساده' },
  { value: 'cloze', label: 'کارت جای خالی' },
]

/** A cloze note with what the page needs to show and edit it. */
interface NoteView {
  note: ClozeNote
  /** null only if the stored text no longer parses (storage repair normally drops such notes) */
  segments: readonly ClozeSegment[] | null
  /** blank keys of the note's existing cards — the baseline for the edit preview */
  keys: readonly string[]
}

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
  // the kind of the next card only; a card's kind never changes after it is created
  const [addKind, setAddKind] = useState<CardKind>('basic')

  const cards = useMemo(
    () => data.cards.filter((card) => card.deckId === deckId).sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id)),
    [data.cards, deckId],
  )
  const stats = useMemo(() => statsOf(statsByDeck(cards, now), deckId), [cards, now, deckId])
  const hasSession = data.session?.deckId === deckId

  const notes = useMemo<NoteView[]>(() => {
    const keysByNote = new Map<string, string[]>()
    for (const card of cards) {
      if (card.kind !== 'cloze') continue
      const keys = keysByNote.get(card.noteId)
      if (keys) keys.push(card.blankKey)
      else keysByNote.set(card.noteId, [card.blankKey])
    }
    return data.notes
      .filter((note) => note.deckId === deckId)
      .sort((a, b) => b.createdAt - a.createdAt || a.id.localeCompare(b.id))
      .map((note) => {
        const parsed = parseCloze(note.text)
        return { note, segments: parsed.ok ? parsed.segments : null, keys: keysByNote.get(note.id) ?? [] }
      })
  }, [data.notes, cards, deckId])
  const notesById = useMemo(() => new Map(notes.map((view) => [view.note.id, view])), [notes])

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
        <div className={styles.addHeader}>
          <h2 id="add-card-title" className={styles.sectionTitle}>
            افزودن کارت
          </h2>
          <KindSwitch value={addKind} onChange={setAddKind} />
        </div>
        {/* both forms stay mounted, so switching the kind does not throw away a half-written draft */}
        <div hidden={addKind !== 'basic'}>
          <CardForm
            submitLabel="افزودن کارت"
            resetOnSubmit
            onSubmit={(question, answer) => {
              actions.addCard(deckId, question, answer)
              notify('کارت اضافه شد و همین حالا آماده مرور است.', 'success')
            }}
          />
        </div>
        <div hidden={addKind !== 'cloze'}>
          <ClozeNoteForm
            submitLabel="ساختن کارت‌ها"
            resetOnSubmit
            onSave={(text, summary) => {
              actions.saveClozeNote(deckId, text)
              notify(`${formatNumber(summary.total)} کارت جای خالی ساخته شد و همین حالا آماده مرور است.`, 'success')
            }}
          />
        </div>
      </section>

      {notes.length > 0 ? (
        <section className="stack" aria-labelledby="notes-title">
          <h2 id="notes-title" className={styles.sectionTitle}>
            متن‌های جای خالی
          </h2>
          <ul className={styles.notes}>
            {notes.map((view) => (
              <NoteRow key={view.note.id} view={view} />
            ))}
          </ul>
        </section>
      ) : null}

      <section className="stack" aria-labelledby="cards-title">
        <h2 id="cards-title" className={styles.sectionTitle}>
          کارت‌های این مجموعه
        </h2>
        {cards.length === 0 ? (
          <EmptyState title="این مجموعه کارتی ندارد">با فرم بالا اولین کارت را بسازید؛ کارت تازه در جعبه ۱ است و همان لحظه آماده مرور.</EmptyState>
        ) : (
          <ul className={styles.cards}>
            {cards.map((card) => (
              <CardRow key={card.id} card={card} now={now} noteView={card.kind === 'cloze' ? notesById.get(card.noteId) : undefined} />
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

/** Two-option radio group drawn as a segmented control. */
function KindSwitch({ value, onChange }: { value: CardKind; onChange: (kind: CardKind) => void }) {
  const name = useId()
  return (
    <fieldset className={styles.kindSwitch}>
      <legend className="visually-hidden">نوع کارت تازه</legend>
      {KIND_OPTIONS.map((option) => (
        <label key={option.value} className={styles.kindOption}>
          <input
            type="radio"
            className={styles.kindInput}
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  )
}

function noteSavedMessage({ total, added, removed }: ClozeSaveSummary): string {
  if (added === 0 && removed === 0) return 'متن ذخیره شد؛ جعبه و زمان مرور کارت‌ها تغییری نکرد.'
  const parts = ['متن ذخیره شد.']
  if (added > 0) parts.push(`${formatNumber(added)} کارت تازه ساخته شد.`)
  if (removed > 0) parts.push(`${formatNumber(removed)} کارت حذف شد.`)
  const kept = total - added
  if (kept > 0) parts.push(`${formatNumber(kept)} کارت جعبه و زمان مرورش را نگه داشت.`)
  return parts.join(' ')
}

/** Inline editor for a note's text; used from the notes list and from any of its cards. */
function NoteEditor({ view, onDone }: { view: NoteView; onDone: () => void }) {
  const actions = useAppActions()
  const notify = useToast()
  return (
    <ClozeNoteForm
      initialText={view.note.text}
      existingKeys={view.keys}
      submitLabel="ذخیره متن"
      autoFocus
      onCancel={onDone}
      onSave={(text, summary) => {
        onDone()
        // notes are stored trimmed; an unchanged text needs no write
        if (text.trim() === view.note.text) {
          notify('متن تغییری نکرد.')
          return
        }
        actions.saveClozeNote(view.note.deckId, text, view.note.id)
        notify(noteSavedMessage(summary), 'success')
      }}
    />
  )
}

function NoteRow({ view }: { view: NoteView }) {
  const actions = useAppActions()
  const confirm = useConfirm()
  const notify = useToast()
  const [editing, setEditing] = useState(false)
  // once the inline editor closes, the remounted "ویرایش متن" button takes the keyboard focus back
  const [returnFocus, setReturnFocus] = useState(false)
  const closeEditor = () => {
    setEditing(false)
    setReturnFocus(true)
  }
  const { note, segments, keys } = view

  const remove = async () => {
    const sentence = segments ? clozePlainText(segments) : note.text
    const confirmed = await confirm({
      title: 'این متن و کارت‌هایش حذف شود؟',
      message: `«${sentence}» و ${formatNumber(keys.length)} کارت جای خالی آن با جعبه و زمان مرورشان پاک می‌شوند.`,
      confirmLabel: 'حذف متن',
      danger: true,
    })
    if (!confirmed) return
    actions.deleteClozeNote(note.id)
    notify('متن و کارت‌هایش حذف شدند.')
  }

  if (editing) {
    return (
      <li className={styles.noteRow}>
        <NoteEditor view={view} onDone={closeEditor} />
      </li>
    )
  }

  return (
    <li className={styles.noteRow}>
      {segments ? (
        <ClozeText segments={segments} className={styles.noteText} />
      ) : (
        <p className={cx(styles.noteText, 'user-text')} dir="auto">
          {note.text}
        </p>
      )}
      <div className={styles.cardFooter}>
        <div className={styles.meta}>
          <span className="badge">{formatNumber(keys.length)} کارت</span>
        </div>
        <div className="row">
          <button type="button" className="btn btn-ghost btn-sm" autoFocus={returnFocus} onClick={() => setEditing(true)}>
            ویرایش متن
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void remove()}>
            حذف
          </button>
        </div>
      </div>
    </li>
  )
}

function CardRow({ card, now, noteView }: { card: Flashcard; now: number; noteView?: NoteView }) {
  const actions = useAppActions()
  const confirm = useConfirm()
  const notify = useToast()
  const [editing, setEditing] = useState(false)
  // once the inline editor closes, the remounted edit button takes the keyboard focus back
  const [returnFocus, setReturnFocus] = useState(false)
  const closeEditor = () => {
    setEditing(false)
    setReturnFocus(true)
  }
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
          onCancel={closeEditor}
          onSubmit={(question, answer) => {
            actions.updateCard(card.id, question, answer)
            closeEditor()
          }}
        />
      </li>
    )
  }

  // a cloze card is edited through its note: the text is the single source of every card's faces
  if (editing && card.kind === 'cloze' && noteView) {
    return (
      <li className={cx(styles.card, styles.cardWide)}>
        <NoteEditor view={noteView} onDone={closeEditor} />
      </li>
    )
  }

  return (
    <li className={styles.card}>
      <div className={styles.faces}>
        {card.kind === 'cloze' && noteView?.segments ? (
          <p className={styles.question}>
            <ClozeText segments={noteView.segments} hiddenKey={card.blankKey} />
          </p>
        ) : (
          <p className={`${styles.question} user-text`} dir="auto">
            {card.question}
          </p>
        )}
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
          {card.kind === 'basic' || noteView ? (
            <button type="button" className="btn btn-ghost btn-sm" autoFocus={returnFocus} onClick={() => setEditing(true)}>
              {card.kind === 'basic' ? 'ویرایش' : 'ویرایش متن'}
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
