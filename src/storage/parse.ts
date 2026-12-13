import { clozeFaces, parseCloze, syncClozeCards, type ClozeSegment } from '../domain/cloze.ts'
import { isBoxNumber, MAX_INTERVAL_MS } from '../domain/leitner.ts'
import { compareHistory, HISTORY_LIMIT } from '../domain/session.ts'
import { hasText, normalizeText } from '../domain/text.ts'
import { LIMITS, uniqueName } from '../domain/validation.ts'
import type {
  AnswerOutcome,
  AppData,
  CardSchedule,
  ClozeCard,
  ClozeNote,
  Deck,
  Flashcard,
  SessionAnswer,
  SessionItem,
  SessionMode,
  SessionSummary,
  Settings,
  StudySession,
  Timestamp,
} from '../domain/types.ts'
import { isId, isNonEmptyString, isNonNegativeInteger, isRecord, isTimestamp, isUnknownArray } from './guards.ts'

/**
 * One parser per entity, shared by localStorage loading and JSON import (PRD §3.3, §3.9).
 * Every parser builds a fresh object field by field (unknown keys are dropped) and reports each
 * repair or drop as an issue. Loading keeps repaired values; importing rejects a file with any issue.
 */

export interface ParseContext {
  now: Timestamp
  newId: () => string
}

/** Human-readable (Persian) description of each repair/drop. */
export type Issues = string[]

export const DEFAULT_SETTINGS: Settings = { intervalUnit: 'day' }

const UNNAMED_DECK = 'مجموعه بی‌نام'

function count(value: number): string {
  return value.toLocaleString('fa-IR')
}

function nth(index: number): string {
  return count(index + 1)
}

// ---------------------------------------------------------------- decks

function parseDeck(raw: unknown, index: number, ctx: ParseContext, issues: Issues): Deck | null {
  const label = `مجموعه ${nth(index)}`
  if (!isRecord(raw) || !isId(raw.id)) {
    issues.push(`${label}: ساختار یا شناسه نامعتبر بود و کنار گذاشته شد.`)
    return null
  }
  let name = typeof raw.name === 'string' ? raw.name.trim() : ''
  if (!hasText(name)) {
    issues.push(`${label}: نام نداشت و «${UNNAMED_DECK}» نام گرفت.`)
    name = UNNAMED_DECK
  } else if (name.length > LIMITS.deckName) {
    issues.push(`${label}: نام بیش از حد بلند بود و کوتاه شد.`)
    name = name.slice(0, LIMITS.deckName).trim()
  }
  let createdAt = ctx.now
  if (isTimestamp(raw.createdAt)) createdAt = raw.createdAt
  else issues.push(`${label}: زمان ساخت نامعتبر بود.`)
  return { id: raw.id, name, createdAt }
}

// ---------------------------------------------------------------- cloze notes

interface ParsedNote {
  note: ClozeNote
  segments: ClozeSegment[]
}

function parseNote(raw: unknown, index: number, ctx: ParseContext, issues: Issues): ParsedNote | null {
  const label = `متن جای خالی ${nth(index)}`
  if (!isRecord(raw) || !isId(raw.id) || !isId(raw.deckId) || typeof raw.text !== 'string') {
    issues.push(`${label}: ساختار نامعتبر بود و کنار گذاشته شد.`)
    return null
  }
  const parsed = parseCloze(raw.text)
  if (!parsed.ok) {
    issues.push(`${label}: متن جای خالی معتبر نبود و کنار گذاشته شد.`)
    return null
  }
  let createdAt = ctx.now
  if (isTimestamp(raw.createdAt)) createdAt = raw.createdAt
  else issues.push(`${label}: زمان ساخت نامعتبر بود.`)
  return { note: { id: raw.id, deckId: raw.deckId, text: raw.text.trim(), createdAt }, segments: parsed.segments }
}

// ---------------------------------------------------------------- cards

function parseSchedule(raw: Record<string, unknown>, label: string, ctx: ParseContext, issues: Issues): CardSchedule {
  if (!isBoxNumber(raw.box)) {
    issues.push(`${label}: جعبه نامعتبر بود؛ به جعبه ۱ برگشت و سررسید شد.`)
    return { box: 1, nextReviewAt: ctx.now, lastReviewedAt: null }
  }
  let nextReviewAt = ctx.now
  if (!isTimestamp(raw.nextReviewAt)) {
    issues.push(`${label}: زمان مرور نامعتبر بود؛ سررسید شد.`)
  } else if (raw.nextReviewAt > ctx.now + MAX_INTERVAL_MS) {
    issues.push(`${label}: زمان مرور دورتر از طولانی‌ترین فاصله بود و محدود شد.`)
    nextReviewAt = ctx.now + MAX_INTERVAL_MS
  } else {
    nextReviewAt = raw.nextReviewAt
  }
  // a "last review" in the future is impossible; switching units would schedule from it
  let lastReviewedAt: Timestamp | null = null
  if (isTimestamp(raw.lastReviewedAt) && raw.lastReviewedAt <= ctx.now) lastReviewedAt = raw.lastReviewedAt
  else if (raw.lastReviewedAt !== null) issues.push(`${label}: زمان آخرین مرور نامعتبر بود.`)
  return { box: raw.box, nextReviewAt, lastReviewedAt }
}

function parseCard(raw: unknown, index: number, ctx: ParseContext, issues: Issues): Flashcard | null {
  const label = `کارت ${nth(index)}`
  if (!isRecord(raw)) {
    issues.push(`${label}: ساختار نامعتبر بود و کنار گذاشته شد.`)
    return null
  }
  if (!isId(raw.deckId)) {
    issues.push(`${label}: مجموعه نداشت و کنار گذاشته شد.`)
    return null
  }
  let kind: 'basic' | 'cloze'
  if (raw.kind === 'basic' || raw.kind === 'cloze') {
    kind = raw.kind
  } else if (raw.kind === undefined && typeof raw.question === 'string') {
    issues.push(`${label}: نوع نداشت و کارت عادی فرض شد.`)
    kind = 'basic'
  } else {
    issues.push(`${label}: نوع ناشناخته داشت و کنار گذاشته شد.`)
    return null
  }

  let id: string
  if (isId(raw.id)) {
    id = raw.id
  } else {
    issues.push(`${label}: شناسه نامعتبر بود و شناسه تازه گرفت.`)
    id = ctx.newId()
  }
  let createdAt = ctx.now
  if (isTimestamp(raw.createdAt)) createdAt = raw.createdAt
  else issues.push(`${label}: زمان ساخت نامعتبر بود.`)

  if (kind === 'basic') {
    if (!isNonEmptyString(raw.question) || !isNonEmptyString(raw.answer)) {
      issues.push(`${label}: سوال یا پاسخ خالی بود و کنار گذاشته شد.`)
      return null
    }
    const question = raw.question.trim()
    const answer = raw.answer.trim()
    if (question.length > LIMITS.cardText || answer.length > LIMITS.cardText) {
      issues.push(`${label}: سوال یا پاسخ بیش از حد بلند بود و کنار گذاشته شد.`)
      return null
    }
    return { kind, id, deckId: raw.deckId, question, answer, ...parseSchedule(raw, label, ctx, issues), createdAt }
  }

  if (!isId(raw.noteId) || !isNonEmptyString(raw.blankKey)) {
    issues.push(`${label}: اطلاعات جای خالی نداشت و کنار گذاشته شد.`)
    return null
  }
  // question/answer of cloze cards are regenerated from the note text later
  return {
    kind,
    id,
    deckId: raw.deckId,
    noteId: raw.noteId,
    blankKey: raw.blankKey,
    question: '',
    answer: '',
    ...parseSchedule(raw, label, ctx, issues),
    createdAt,
  }
}

// ---------------------------------------------------------------- collection (decks + notes + cards)

export interface Collection {
  decks: Deck[]
  notes: ClozeNote[]
  cards: Flashcard[]
}

/** Missing key → empty list (no issue); present but not a list → empty list + issue. */
function listOf(value: unknown, label: string, issues: Issues): unknown[] {
  if (value === undefined) return []
  if (isUnknownArray(value)) return value
  issues.push(`فهرست ${label} معتبر نبود و خالی شد.`)
  return []
}

/**
 * Parse and cross-check decks, notes and cards: unique ids and deck names, every card/note points
 * at an existing deck, every cloze card at an existing blank of its note, every blank has a card.
 */
export function parseCollection(raw: Record<string, unknown>, ctx: ParseContext, issues: Issues): Collection {
  const decks: Deck[] = []
  const deckIds = new Set<string>()
  const deckNames = new Set<string>()
  listOf(raw.decks, 'مجموعه‌ها', issues).forEach((entry, index) => {
    const deck = parseDeck(entry, index, ctx, issues)
    if (!deck) return
    if (deckIds.has(deck.id)) {
      issues.push(`مجموعه ${nth(index)}: شناسه تکراری داشت و کنار گذاشته شد.`)
      return
    }
    const name = uniqueName(deck.name, deckNames)
    if (name !== deck.name) issues.push(`مجموعه ${nth(index)}: نام تکراری بود و «${name}» نام گرفت.`)
    deckIds.add(deck.id)
    deckNames.add(normalizeText(name))
    decks.push({ ...deck, name })
  })

  const notes = new Map<string, ParsedNote>()
  listOf(raw.notes, 'متن‌های جای خالی', issues).forEach((entry, index) => {
    const parsed = parseNote(entry, index, ctx, issues)
    if (!parsed) return
    if (notes.has(parsed.note.id)) {
      issues.push(`متن جای خالی ${nth(index)}: شناسه تکراری داشت و کنار گذاشته شد.`)
    } else if (!deckIds.has(parsed.note.deckId)) {
      issues.push(`متن جای خالی ${nth(index)}: به مجموعه‌ای ناموجود اشاره داشت و کنار گذاشته شد.`)
    } else {
      notes.set(parsed.note.id, parsed)
    }
  })

  const cards: Flashcard[] = []
  const cardIds = new Set<string>()
  const clozeByNote = new Map<string, ClozeCard[]>()
  listOf(raw.cards, 'کارت‌ها', issues).forEach((entry, index) => {
    const card = parseCard(entry, index, ctx, issues)
    if (!card) return
    const label = `کارت ${nth(index)}`
    if (cardIds.has(card.id)) {
      issues.push(`${label}: شناسه تکراری داشت و کنار گذاشته شد.`)
      return
    }
    if (!deckIds.has(card.deckId)) {
      issues.push(`${label}: به مجموعه‌ای ناموجود اشاره داشت و کنار گذاشته شد.`)
      return
    }
    if (card.kind === 'cloze') {
      const parsed = notes.get(card.noteId)
      const siblings = clozeByNote.get(card.noteId) ?? []
      if (!parsed || parsed.note.deckId !== card.deckId) {
        issues.push(`${label}: متن جای خالی‌اش پیدا نشد و کنار گذاشته شد.`)
        return
      }
      if (!parsed.segments.some((segment) => segment.kind === 'blank' && segment.key === card.blankKey)) {
        issues.push(`${label}: جای خالی‌اش در متن وجود نداشت و کنار گذاشته شد.`)
        return
      }
      if (siblings.some((sibling) => sibling.blankKey === card.blankKey)) {
        issues.push(`${label}: برای یک جای خالی دو کارت بود و دومی کنار گذاشته شد.`)
        return
      }
      const withFaces: ClozeCard = { ...card, ...clozeFaces(parsed.segments, card.blankKey) }
      clozeByNote.set(card.noteId, [...siblings, withFaces])
      cardIds.add(card.id)
      return
    }
    cardIds.add(card.id)
    cards.push(card)
  })

  // every blank needs exactly one card: create the missing ones (storage) / report them (import)
  for (const { note, segments } of notes.values()) {
    const existing = clozeByNote.get(note.id) ?? []
    const complete = syncClozeCards(note, segments, existing, ctx.now, ctx.newId)
    if (complete.length !== existing.length) {
      issues.push(`متن «${note.text.slice(0, 30)}»: برای ${count(complete.length - existing.length)} جای خالی کارت ساخته شد.`)
    }
    cards.push(...complete)
  }

  return { decks, notes: [...notes.values()].map((parsed) => parsed.note), cards }
}

// ---------------------------------------------------------------- session

function parseScheduleStrict(value: unknown): CardSchedule | null {
  if (!isRecord(value) || !isBoxNumber(value.box) || !isTimestamp(value.nextReviewAt)) return null
  if (value.lastReviewedAt !== null && !isTimestamp(value.lastReviewedAt)) return null
  return { box: value.box, nextReviewAt: value.nextReviewAt, lastReviewedAt: value.lastReviewedAt }
}

function parseOutcome(value: unknown, mode: SessionMode): AnswerOutcome | null {
  if (value === 'correct' || value === 'wrong') return value
  if (value === 'timeout' && mode === 'timed') return value
  return null
}

function parseAnswer(raw: unknown, mode: SessionMode, card: Flashcard | undefined, issues: Issues): SessionAnswer | null | 'drop' {
  if (raw === null) return null
  const fallback: CardSchedule | null = card ? { box: card.box, nextReviewAt: card.nextReviewAt, lastReviewedAt: card.lastReviewedAt } : null
  const record = isRecord(raw) ? raw : {}
  const outcome = parseOutcome(record.outcome, mode)
  const before = parseScheduleStrict(record.before)
  const after = parseScheduleStrict(record.after)
  const answeredAt = isTimestamp(record.answeredAt) ? record.answeredAt : null
  if (outcome && before && after && answeredAt !== null) return { outcome, answeredAt, before, after }
  if (!fallback) {
    issues.push('یک پاسخ ناقص در جلسه به کارتی ناموجود اشاره داشت و کنار گذاشته شد.')
    return 'drop'
  }
  // keep the slot answered so the card is not answered (and moved) a second time
  issues.push('یک پاسخ ثبت‌شده در جلسه ناقص بود و ترمیم شد.')
  return { outcome: outcome ?? 'wrong', answeredAt: answeredAt ?? fallback.nextReviewAt, before: before ?? fallback, after: after ?? fallback }
}

function parseSession(raw: unknown, collection: Collection, ctx: ParseContext, issues: Issues): StudySession | null {
  if (raw === null || raw === undefined) return null
  if (!isRecord(raw) || !isId(raw.id) || !isId(raw.deckId) || !isUnknownArray(raw.items)) {
    issues.push('جلسه نیمه‌تمام ساختار نامعتبری داشت و کنار گذاشته شد.')
    return null
  }
  const deckId = raw.deckId
  if (!collection.decks.some((deck) => deck.id === deckId)) {
    issues.push('جلسه نیمه‌تمام به مجموعه‌ای ناموجود اشاره داشت و کنار گذاشته شد.')
    return null
  }
  let mode: SessionMode = 'normal'
  if (raw.mode === 'normal' || raw.mode === 'timed') mode = raw.mode
  else issues.push('حالت جلسه نیمه‌تمام نامعتبر بود و «عادی» شد.')

  const cards = new Map(collection.cards.map((card) => [card.id, card]))
  const seen = new Set<string>()
  const items: SessionItem[] = []
  for (const entry of raw.items) {
    if (!isRecord(entry) || !isId(entry.cardId) || seen.has(entry.cardId)) {
      issues.push('یک مورد تکراری یا نامعتبر از جلسه نیمه‌تمام حذف شد.')
      continue
    }
    const card = cards.get(entry.cardId)
    if (card && card.deckId !== deckId) {
      issues.push('کارتی از مجموعه دیگر در جلسه نیمه‌تمام بود و حذف شد.')
      continue
    }
    const answer = parseAnswer(entry.answer ?? null, mode, card, issues)
    // an unanswered slot whose card was deleted is simply skipped — not an error
    if (answer === 'drop' || (answer === null && !card)) continue
    seen.add(entry.cardId)
    items.push({ cardId: entry.cardId, answer })
  }
  if (items.length === 0) return null

  let startedAt = ctx.now
  if (isTimestamp(raw.startedAt) && raw.startedAt <= ctx.now) startedAt = raw.startedAt
  else issues.push('زمان شروع جلسه نیمه‌تمام نامعتبر بود.')
  return { id: raw.id, deckId, mode, startedAt, items }
}

/** Everything stored under the data key. */
export function parseAppData(raw: unknown, ctx: ParseContext, issues: Issues): AppData {
  if (!isRecord(raw)) {
    issues.push('داده اصلی ساختار نامعتبری داشت و خالی شد.')
    return { decks: [], notes: [], cards: [], session: null }
  }
  const collection = parseCollection(raw, ctx, issues)
  return { ...collection, session: parseSession(raw.session, collection, ctx, issues) }
}

// ---------------------------------------------------------------- settings & history

export function parseSettings(raw: unknown, issues: Issues): Settings {
  if (!isRecord(raw)) {
    issues.push('تنظیمات نامعتبر بود و به حالت پیش‌فرض برگشت.')
    return DEFAULT_SETTINGS
  }
  if (raw.intervalUnit === 'day' || raw.intervalUnit === 'minute') return { intervalUnit: raw.intervalUnit }
  issues.push('واحد فاصله مرور نامعتبر بود و «روز» شد.')
  return DEFAULT_SETTINGS
}

function parseSummary(raw: unknown): SessionSummary | null {
  if (!isRecord(raw)) return null
  const { id, deckId, deckName, mode, startedAt, endedAt, totalCards, correct, wrong, timedOut, boxChanged, endedEarly } = raw
  if (!isId(id) || !isId(deckId) || typeof deckName !== 'string' || (mode !== 'normal' && mode !== 'timed')) return null
  if (!isTimestamp(startedAt) || !isTimestamp(endedAt) || endedAt < startedAt || typeof endedEarly !== 'boolean') return null
  if (!isNonNegativeInteger(totalCards) || !isNonNegativeInteger(correct) || !isNonNegativeInteger(wrong)) return null
  if (!isNonNegativeInteger(timedOut) || !isNonNegativeInteger(boxChanged)) return null
  if (correct + wrong > totalCards || timedOut > wrong || boxChanged > correct + wrong) return null
  return { id, deckId, deckName, mode, startedAt, endedAt, totalCards, correct, wrong, timedOut, boxChanged, endedEarly }
}

export function parseHistory(raw: unknown, issues: Issues): SessionSummary[] {
  if (!isUnknownArray(raw)) {
    issues.push('تاریخچه جلسات نامعتبر بود و خالی شد.')
    return []
  }
  const seen = new Set<string>()
  const valid: SessionSummary[] = []
  let invalid = 0
  let duplicates = 0
  for (const entry of raw) {
    const summary = parseSummary(entry)
    if (!summary) invalid += 1
    else if (seen.has(summary.id)) duplicates += 1 // the first one stays
    else {
      seen.add(summary.id)
      valid.push(summary)
    }
  }
  if (invalid > 0) issues.push(`${count(invalid)} مورد نامعتبر از تاریخچه جلسات حذف شد.`)
  if (duplicates > 0) issues.push(`${count(duplicates)} مورد تکراری از تاریخچه جلسات حذف شد.`)
  const history = valid.sort(compareHistory)
  if (history.length > HISTORY_LIMIT) issues.push(`تاریخچه بیش از ${count(HISTORY_LIMIT)} مورد داشت؛ قدیمی‌ترها حذف شدند.`)
  return history.slice(0, HISTORY_LIMIT)
}
