import { createBasicCard, editBasicCard } from './cards.ts'
import { parseCloze, syncClozeCards, unwrapBlank } from './cloze.ts'
import { rescheduleForUnit } from './leitner.ts'
import type { AppData, ClozeCard, Deck, Flashcard, IntervalUnit, Timestamp } from './types.ts'

/**
 * Pure operations on the decks/notes/cards collection. Each returns a new AppData;
 * ids and `now` are supplied by the caller. The reducer only delegates here.
 */

export const EMPTY_DATA: AppData = { decks: [], notes: [], cards: [], session: null }

/** Display order of decks: oldest first (ties by id, so the order is stable). */
export function decksInOrder(decks: readonly Deck[]): Deck[] {
  return [...decks].sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/** Newest first, ties by id — for lists that show what was just added at the top. */
export function compareNewestFirst(a: { createdAt: number; id: string }, b: { createdAt: number; id: string }): number {
  return b.createdAt - a.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
}

export function addDeck(data: AppData, id: string, name: string, now: Timestamp): AppData {
  return { ...data, decks: [...data.decks, { id, name: name.trim(), createdAt: now }] }
}

export function renameDeck(data: AppData, id: string, name: string): AppData {
  return { ...data, decks: data.decks.map((deck) => (deck.id === id ? { ...deck, name: name.trim() } : deck)) }
}

/** Removes the deck together with its cards, cloze notes and unfinished session (spec §3.1). */
export function deleteDeck(data: AppData, id: string): AppData {
  return {
    decks: data.decks.filter((deck) => deck.id !== id),
    notes: data.notes.filter((note) => note.deckId !== id),
    cards: data.cards.filter((card) => card.deckId !== id),
    session: data.session?.deckId === id ? null : data.session,
  }
}

export interface BasicCardInput {
  id: string
  deckId: string
  question: string
  answer: string
  now: Timestamp
}

export function addBasicCard(data: AppData, input: BasicCardInput): AppData {
  if (!data.decks.some((deck) => deck.id === input.deckId)) return data
  return { ...data, cards: [...data.cards, createBasicCard(input)] }
}

export function updateBasicCard(data: AppData, id: string, question: string, answer: string): AppData {
  return {
    ...data,
    cards: data.cards.map((card) => (card.id === id && card.kind === 'basic' ? editBasicCard(card, question, answer) : card)),
  }
}

function clozeCardsOf(cards: readonly Flashcard[], noteId: string): ClozeCard[] {
  return cards.filter((card): card is ClozeCard => card.kind === 'cloze' && card.noteId === noteId)
}

export interface ClozeNoteInput {
  noteId: string
  deckId: string
  text: string
  now: Timestamp
  /** fresh ids for cards of new blanks — at least as many as the text has blanks */
  newIds: readonly string[]
}

/**
 * Create a cloze note or save an edited one. Kept blanks keep their cards (id, box, review time),
 * new blanks get new cards, removed blanks lose theirs. Invalid text leaves the data unchanged.
 */
export function saveClozeNote(data: AppData, input: ClozeNoteInput): AppData {
  const parsed = parseCloze(input.text)
  if (!parsed.ok) return data
  const existingNote = data.notes.find((note) => note.id === input.noteId)
  if (!existingNote && !data.decks.some((deck) => deck.id === input.deckId)) return data

  const note = existingNote
    ? { ...existingNote, text: input.text.trim() }
    : { id: input.noteId, deckId: input.deckId, text: input.text.trim(), createdAt: input.now }

  // Callers pass enough fresh ids; the fallback only guarantees uniqueness if they did not.
  const used = new Set(data.cards.map((card) => card.id))
  let next = 0
  const takeId = (): string => {
    const provided = input.newIds[next]
    next += 1
    if (provided !== undefined && !used.has(provided)) {
      used.add(provided)
      return provided
    }
    let n = next
    while (used.has(`${input.noteId}-${n}`)) n += 1
    const fallback = `${input.noteId}-${n}`
    used.add(fallback)
    return fallback
  }
  const synced = syncClozeCards(note, parsed.segments, clozeCardsOf(data.cards, note.id), input.now, takeId)

  const others = data.cards.filter((card) => !(card.kind === 'cloze' && card.noteId === note.id))
  const notes = existingNote ? data.notes.map((entry) => (entry.id === note.id ? note : entry)) : [...data.notes, note]
  return pruneSession({ ...data, notes, cards: [...others, ...synced] })
}

export function deleteNote(data: AppData, noteId: string): AppData {
  return pruneSession({
    ...data,
    notes: data.notes.filter((note) => note.id !== noteId),
    cards: data.cards.filter((card) => !(card.kind === 'cloze' && card.noteId === noteId)),
  })
}

/**
 * After cards were removed: unanswered session slots of missing cards are dropped, and a session
 * left without any slot is discarded — the same rule the storage loader applies, so the app
 * behaves the same before and after a reload. Answered slots stay (they are part of the result).
 */
function pruneSession(data: AppData): AppData {
  const session = data.session
  if (!session) return data
  const ids = new Set(data.cards.map((card) => card.id))
  const items = session.items.filter((item) => item.answer !== null || ids.has(item.cardId))
  if (items.length === session.items.length) return data
  return { ...data, session: items.length === 0 ? null : { ...session, items } }
}

/**
 * Delete one card. A basic card is simply removed. A cloze card's blank is turned back into plain
 * text, so the note never has a blank without a card; deleting the last blank deletes the note.
 */
export function deleteCard(data: AppData, cardId: string, now: Timestamp): AppData {
  const card = data.cards.find((entry) => entry.id === cardId)
  if (!card) return data
  if (card.kind === 'basic') return pruneSession({ ...data, cards: data.cards.filter((entry) => entry.id !== cardId) })

  const note = data.notes.find((entry) => entry.id === card.noteId)
  const parsed = note ? parseCloze(note.text) : null
  if (!note || !parsed?.ok) return pruneSession({ ...data, cards: data.cards.filter((entry) => entry.id !== cardId) })
  const text = unwrapBlank(parsed.segments, card.blankKey)
  if (text === null) return deleteNote(data, note.id)
  return saveClozeNote(data, { noteId: note.id, deckId: note.deckId, text, now, newIds: [] })
}

/** After the day/minute switch: re-derive every reviewed card's next review time with the new unit. */
export function rescheduleAll(data: AppData, unit: IntervalUnit): AppData {
  return { ...data, cards: data.cards.map((card) => ({ ...card, ...rescheduleForUnit(card, unit) })) }
}
