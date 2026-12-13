import {
  addBasicCard,
  addDeck,
  deleteCard,
  deleteDeck,
  deleteNote,
  EMPTY_DATA,
  rescheduleAll,
  renameDeck,
  saveClozeNote,
  updateBasicCard,
  type BasicCardInput,
  type ClozeNoteInput,
} from '../domain/collection.ts'
import { addToHistory, answerCard, cardsById, createSession, redoAnswer, summarize, undoAnswer } from '../domain/session.ts'
import type { AnswerOutcome, AppData, IntervalUnit, SessionAnswer, SessionMode, Timestamp } from '../domain/types.ts'
import { LIMITS, validateDeckName, validateText } from '../domain/validation.ts'
import { DEFAULT_SETTINGS } from '../storage/parse.ts'
import type { PersistedState } from '../storage/persistence.ts'

/**
 * App state = what is persisted + the Undo/Redo history, which deliberately lives only in memory
 * (spec §5.2: cleared on reload and when the session ends).
 *
 * The reducer is pure: ids, `now` and timestamps arrive in the actions. It re-checks the same
 * domain rules the forms check, so a stale or duplicated dispatch can never corrupt the data.
 */

export interface UndoHistory {
  /** cards answered since the page loaded, most recent last */
  undo: string[]
  /** undone answers, most recently undone last */
  redo: Array<{ cardId: string; answer: SessionAnswer }>
}

export interface AppState extends PersistedState {
  undo: UndoHistory
}

const NO_HISTORY: UndoHistory = { undo: [], redo: [] }

export function initialAppState(persisted: PersistedState): AppState {
  return { ...persisted, undo: NO_HISTORY }
}

export type AppAction =
  | { type: 'deck/add'; id: string; name: string; now: Timestamp }
  | { type: 'deck/rename'; id: string; name: string }
  | { type: 'deck/delete'; id: string }
  | { type: 'card/add'; input: BasicCardInput }
  | { type: 'card/update'; id: string; question: string; answer: string }
  | { type: 'card/delete'; id: string; now: Timestamp }
  | { type: 'cloze/save'; input: ClozeNoteInput }
  | { type: 'cloze/delete'; noteId: string }
  | { type: 'session/start'; sessionId: string; deckId: string; mode: SessionMode; now: Timestamp; replaceExisting: boolean }
  | { type: 'session/answer'; sessionId: string; cardId: string; outcome: AnswerOutcome; at: Timestamp }
  | { type: 'session/undo'; sessionId: string }
  | { type: 'session/redo'; sessionId: string }
  | { type: 'session/finish'; sessionId: string; now: Timestamp }
  | { type: 'settings/interval-unit'; unit: IntervalUnit }
  | { type: 'data/replace'; data: AppData }
  | { type: 'data/reset' }
  | { type: 'storage/hydrate'; persisted: PersistedState }

const DELETED_DECK_NAME = 'مجموعه حذف‌شده'

function cardTextValid(question: string, answer: string): boolean {
  return validateText(question, LIMITS.cardText) === null && validateText(answer, LIMITS.cardText) === null
}

/** Change the collection; any edit that can remove cards also clears Undo/Redo (their targets may be gone). */
function withData(state: AppState, data: AppData, clearUndo: boolean): AppState {
  if (data === state.data) return state
  return { ...state, data, undo: clearUndo ? NO_HISTORY : state.undo }
}

/** Record the unfinished session's result in history and close it. */
function finishSession(state: AppState, sessionId: string, now: Timestamp): AppState {
  const session = state.data.session
  if (!session || session.id !== sessionId) return state
  const deckName = state.data.decks.find((deck) => deck.id === session.deckId)?.name ?? DELETED_DECK_NAME
  const summary = summarize(session, cardsById(state.data.cards), deckName, now)
  return { ...state, data: { ...state.data, session: null }, history: addToHistory(state.history, summary), undo: NO_HISTORY }
}

export function appReducer(state: AppState, action: AppAction): AppState {
  switch (action.type) {
    case 'deck/add': {
      if (state.data.decks.some((deck) => deck.id === action.id)) return state
      if (validateDeckName(action.name, state.data.decks) !== null) return state
      return withData(state, addDeck(state.data, action.id, action.name, action.now), false)
    }
    case 'deck/rename': {
      if (validateDeckName(action.name, state.data.decks, action.id) !== null) return state
      return withData(state, renameDeck(state.data, action.id, action.name), false)
    }
    case 'deck/delete':
      return withData(state, deleteDeck(state.data, action.id), true)

    case 'card/add': {
      if (state.data.cards.some((card) => card.id === action.input.id)) return state
      if (!cardTextValid(action.input.question, action.input.answer)) return state
      return withData(state, addBasicCard(state.data, action.input), false)
    }
    case 'card/update': {
      if (!cardTextValid(action.question, action.answer)) return state
      return withData(state, updateBasicCard(state.data, action.id, action.question, action.answer), false)
    }
    case 'card/delete':
      return withData(state, deleteCard(state.data, action.id, action.now), true)

    case 'cloze/save':
      return withData(state, saveClozeNote(state.data, action.input), true)
    case 'cloze/delete':
      return withData(state, deleteNote(state.data, action.noteId), true)

    case 'session/start': {
      let current = state
      if (current.data.session) {
        // only one unfinished session: another one is ended (and recorded) only on explicit request
        if (!action.replaceExisting || current.data.session.deckId === action.deckId) return state
        current = finishSession(current, current.data.session.id, action.now)
      }
      const session = createSession(current.data, action.sessionId, action.deckId, action.mode, action.now)
      if (!session) return current
      return { ...current, data: { ...current.data, session }, undo: NO_HISTORY }
    }

    case 'session/answer': {
      const { sessionId, cardId, outcome, at } = action
      const data = answerCard(state.data, { sessionId, cardId, outcome, at, unit: state.settings.intervalUnit })
      if (!data) return state
      const undoable = data.session?.mode === 'normal'
      return { ...state, data, undo: undoable ? { undo: [...state.undo.undo, cardId], redo: [] } : NO_HISTORY }
    }

    case 'session/undo': {
      const cardId = state.undo.undo.at(-1)
      if (cardId === undefined) return state
      const result = undoAnswer(state.data, action.sessionId, cardId)
      if (!result) return { ...state, undo: NO_HISTORY }
      return {
        ...state,
        data: result.data,
        undo: { undo: state.undo.undo.slice(0, -1), redo: [...state.undo.redo, { cardId, answer: result.answer }] },
      }
    }

    case 'session/redo': {
      const entry = state.undo.redo.at(-1)
      if (entry === undefined) return state
      const data = redoAnswer(state.data, action.sessionId, entry.cardId, entry.answer)
      if (!data) return { ...state, undo: NO_HISTORY }
      return { ...state, data, undo: { undo: [...state.undo.undo, entry.cardId], redo: state.undo.redo.slice(0, -1) } }
    }

    case 'session/finish':
      return finishSession(state, action.sessionId, action.now)

    case 'settings/interval-unit': {
      if (state.settings.intervalUnit === action.unit) return state
      return { ...state, settings: { ...state.settings, intervalUnit: action.unit }, data: rescheduleAll(state.data, action.unit), undo: NO_HISTORY }
    }

    case 'data/replace':
      return { ...state, data: action.data, undo: NO_HISTORY }

    case 'data/reset':
      return { data: EMPTY_DATA, settings: DEFAULT_SETTINGS, history: [], undo: NO_HISTORY }

    case 'storage/hydrate':
      return initialAppState(action.persisted)
  }
}
