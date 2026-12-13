import { useId, useMemo, useRef, useState, type ChangeEvent } from 'react'
import { Link, NavigationType, useLocation, useNavigationType, useSearchParams } from 'react-router'
import { EmptyState } from '../components/EmptyState.tsx'
import { PageHeader } from '../components/PageHeader.tsx'
import { isDue } from '../domain/leitner.ts'
import { decksInOrder } from '../domain/collection.ts'
import {
  cardFilterParams,
  DEFAULT_FILTER,
  FILTER_PARAMS,
  filterCards,
  isFilterActive,
  parseCardFilter,
  STATUS_FILTERS,
  type CardFilter,
  type StatusFilter,
} from '../domain/search.ts'
import type { Deck, Flashcard } from '../domain/types.ts'
import { useDocumentTitle } from '../hooks/useDocumentTitle.ts'
import { useNow } from '../hooks/useNow.ts'
import { cx } from '../lib/cx.ts'
import { formatDateTime, formatNumber, formatRelative } from '../lib/format.ts'
import { useAppState } from '../state/hooks.ts'
import styles from './CardsPage.module.css'

const STATUS_LABELS: Readonly<Record<StatusFilter, string>> = {
  all: 'همه',
  due: 'آماده مرور',
  'not-due': 'منتظر نوبت',
}

/** History state of the navigations this page makes itself, so they are not mistaken for an address changed elsewhere. */
const FILTER_WRITE = 'cards-filter'

export function CardsPage() {
  useDocumentTitle('همه کارت‌ها')
  const { data } = useAppState()
  const now = useNow()
  const location = useLocation()
  const navigationType = useNavigationType()
  const [searchParams, setSearchParams] = useSearchParams()
  const searchRef = useRef<HTMLInputElement>(null)
  const ids = useId()

  const decks = useMemo(() => decksInOrder(data.decks), [data.decks])
  const decksById = useMemo(() => new Map(data.decks.map((deck) => [deck.id, deck])), [data.decks])
  const deckIds = useMemo(() => new Set(decksById.keys()), [decksById])
  const notesById = useMemo(() => new Map(data.notes.map((note) => [note.id, note])), [data.notes])

  // The URL is the source of truth; anything invalid in it falls back to the default.
  const urlFilter = parseCardFilter(
    {
      query: searchParams.get(FILTER_PARAMS.query),
      status: searchParams.get(FILTER_PARAMS.status),
      deckId: searchParams.get(FILTER_PARAMS.deckId),
    },
    deckIds,
  )

  // The search box keeps a local draft because router navigation is asynchronous: an input bound straight to
  // the URL would lose the caret (and IME composition) on every keystroke. Each change is written to the URL;
  // a URL change that did not come from this page (nav link, back/forward, an edited address) is copied back.
  // Browser-made entries all share the key "default", so the search string is part of the identity.
  const [draft, setDraft] = useState(urlFilter.query)
  const locationId = `${location.key} ${location.search}`
  const [seenLocationId, setSeenLocationId] = useState(locationId)
  if (locationId !== seenLocationId) {
    setSeenLocationId(locationId)
    const ownWrite = navigationType === NavigationType.Replace && location.state === FILTER_WRITE
    if (!ownWrite) setDraft(urlFilter.query)
  }

  const filter: CardFilter = { query: draft, status: urlFilter.status, deckId: urlFilter.deckId }
  const filterActive = isFilterActive(filter)

  // Derived from the full list on every change; the full list itself is never replaced (PRD §3.8).
  const results = useMemo(
    () => filterCards(data.cards, notesById, { query: draft, status: urlFilter.status, deckId: urlFilter.deckId }, now),
    [data.cards, notesById, draft, urlFilter.status, urlFilter.deckId, now],
  )

  /** `replace`: typing and switching filters must not fill the browser history. */
  const writeFilter = (next: CardFilter) => {
    setSearchParams(cardFilterParams(next), { replace: true, preventScrollReset: true, state: FILTER_WRITE })
  }

  const changeQuery = (event: ChangeEvent<HTMLInputElement>) => {
    const query = event.currentTarget.value
    setDraft(query)
    writeFilter({ ...filter, query })
  }

  const changeDeck = (event: ChangeEvent<HTMLSelectElement>) => {
    const value = event.currentTarget.value
    writeFilter({ ...filter, deckId: value === '' ? null : value })
  }

  const clearFilters = () => {
    setDraft(DEFAULT_FILTER.query)
    writeFilter(DEFAULT_FILTER)
    searchRef.current?.focus()
  }

  const total = data.cards.length
  const selectedDeck = filter.deckId === null ? undefined : decksById.get(filter.deckId)

  return (
    <>
      <PageHeader title="همه کارت‌ها" description="کارت‌های همه مجموعه‌ها در یک فهرست، به ترتیب نوبت مرور." />

      {total === 0 ? (
        <EmptyState
          title="هنوز کارتی نساخته‌اید"
          action={
            <Link to="/decks" className="btn btn-primary">
              رفتن به مجموعه‌ها
            </Link>
          }
        >
          کارت‌ها داخل مجموعه‌ها ساخته می‌شوند. یک مجموعه را باز کنید و اولین کارت را بنویسید؛ بعد همه کارت‌ها اینجا با هم جست‌وجو می‌شوند.
        </EmptyState>
      ) : (
        <>
          <section role="search" aria-label="جست‌وجو و فیلتر کارت‌ها" className={styles.filters}>
            <div className={cx('field', styles.search)}>
              <label className="field-label" htmlFor={`${ids}-query`}>
                جست‌وجو در سوال و پاسخ
              </label>
              <input
                ref={searchRef}
                id={`${ids}-query`}
                type="search"
                className="input"
                dir="auto"
                value={draft}
                onChange={changeQuery}
                placeholder="مثلا: پایتخت"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="search"
              />
            </div>

            <fieldset className={styles.status}>
              <legend className={cx('field-label', styles.legend)}>وضعیت مرور</legend>
              <div className={styles.segmented}>
                {STATUS_FILTERS.map((status) => (
                  <label key={status} className={styles.segment}>
                    <input
                      type="radio"
                      className={styles.radio}
                      name={`${ids}-status`}
                      value={status}
                      checked={filter.status === status}
                      onChange={() => writeFilter({ ...filter, status })}
                    />
                    <span className={styles.segmentLabel}>{STATUS_LABELS[status]}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className={cx('field', styles.deck)}>
              <label className="field-label" htmlFor={`${ids}-deck`}>
                مجموعه
              </label>
              <select id={`${ids}-deck`} className="select" value={filter.deckId ?? ''} onChange={changeDeck}>
                <option value="">همه مجموعه‌ها</option>
                {decks.map((deck) => (
                  <option key={deck.id} value={deck.id} dir="auto">
                    {deck.name}
                  </option>
                ))}
              </select>
            </div>
          </section>

          <div className={styles.summary}>
            <p role="status" className={styles.count}>
              {filterActive && results.length !== total
                ? `${formatNumber(results.length)} کارت از ${formatNumber(total)}`
                : `${formatNumber(results.length)} کارت`}
            </p>
            {filterActive && results.length > 0 ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
                پاک کردن فیلترها
              </button>
            ) : null}
          </div>

          {results.length === 0 ? (
            <EmptyState
              title="نتیجه‌ای پیدا نشد"
              action={
                <button type="button" className="btn btn-primary" onClick={clearFilters}>
                  پاک کردن فیلترها
                </button>
              }
            >
              <NoResultsHint filter={filter} deck={selectedDeck} />
            </EmptyState>
          ) : (
            <ul className={styles.list} aria-label="کارت‌ها">
              {results.map((card) => (
                <CardRow key={card.id} card={card} deck={decksById.get(card.deckId)} now={now} />
              ))}
            </ul>
          )}
        </>
      )}
    </>
  )
}

/** «هیچ کارتی برای «x» با وضعیت «…» در مجموعه «y» پیدا نشد» — names only the active filters; user text is isolated in <bdi>. */
function NoResultsHint({ filter, deck }: { filter: CardFilter; deck: Deck | undefined }) {
  const query = filter.query.trim()
  return (
    <p className={styles.hint}>
      هیچ کارتی
      {query !== '' ? (
        <>
          {' '}برای «<bdi>{query}</bdi>»
        </>
      ) : null}
      {filter.status !== 'all' ? <> با وضعیت «{STATUS_LABELS[filter.status]}»</> : null}
      {deck ? (
        <>
          {' '}در مجموعه «<bdi>{deck.name}</bdi>»
        </>
      ) : null}{' '}
      پیدا نشد. عبارت یا فیلتر دیگری را امتحان کنید.
    </p>
  )
}

function CardRow({ card, deck, now }: { card: Flashcard; deck: Deck | undefined; now: number }) {
  const due = isDue(card, now)
  return (
    <li className={styles.row}>
      <p className={cx(styles.question, 'user-text')} dir="auto">
        {card.question}
      </p>
      <p className={cx(styles.answer, 'user-text')} dir="auto">
        {/* own dir: dir="auto" skips it, so the Persian label does not make an English answer right-to-left */}
        <span className="visually-hidden" dir="rtl">
          پاسخ:{' '}
        </span>
        {card.answer}
      </p>
      <div className={styles.meta}>
        {deck ? (
          <Link to={`/decks/${encodeURIComponent(deck.id)}`} className={cx(styles.deckLink, 'user-text')} dir="auto">
            {deck.name}
          </Link>
        ) : null}
        <span className="badge">جعبه {formatNumber(card.box)}</span>
        {due ? (
          <span className="badge badge-due">آماده مرور</span>
        ) : (
          <span title={formatDateTime(card.nextReviewAt)}>مرور بعدی {formatRelative(card.nextReviewAt, now)}</span>
        )}
        {card.kind === 'cloze' ? <span className="badge">جای خالی</span> : null}
      </div>
    </li>
  )
}
