import { createContext } from 'react'
import type { AnswerOutcome, AppData, IntervalUnit, SessionMode } from '../domain/types.ts'
import type { AppState } from './appReducer.ts'

export interface AppActions {
  createDeck(name: string): string
  renameDeck(id: string, name: string): void
  deleteDeck(id: string): void
  addCard(deckId: string, question: string, answer: string): void
  updateCard(id: string, question: string, answer: string): void
  deleteCard(id: string): void
  saveClozeNote(deckId: string, text: string, noteId?: string): void
  deleteClozeNote(noteId: string): void
  startSession(deckId: string, mode: SessionMode, replaceExisting: boolean): void
  answer(sessionId: string, cardId: string, outcome: AnswerOutcome, at: number): void
  undo(sessionId: string): void
  redo(sessionId: string): void
  finishSession(sessionId: string): void
  setIntervalUnit(unit: IntervalUnit): void
  replaceData(data: AppData): void
  resetAll(): void
}

export interface StorageStatus {
  /** localStorage could be read at startup */
  available: boolean
  /** the latest change could not be written (quota, blocked storage…) */
  saveFailed: boolean
  /** what loading had to repair or drop, until the user dismisses it */
  loadIssues: string[]
  dismissLoadIssues(): void
}

export const StateContext = createContext<AppState | null>(null)
export const ActionsContext = createContext<AppActions | null>(null)
export const StatusContext = createContext<StorageStatus | null>(null)
