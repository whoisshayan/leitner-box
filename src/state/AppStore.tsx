import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react'
import { parseCloze } from '../domain/cloze.ts'
import { touchClock } from '../hooks/useNow.ts'
import { createId } from '../lib/id.ts'
import { isOwnKey, loadState, STORAGE_KEYS, writeKey, type KeyValueStore, type LoadReport } from '../storage/persistence.ts'
import { appReducer, initialAppState } from './appReducer.ts'
import { ActionsContext, StateContext, StatusContext, type AppActions, type StorageStatus } from './context.ts'

/**
 * App-wide store: the nearest common parent of the decks, session, all-cards and settings pages.
 * Only persisted entities (and the in-memory Undo history) live here; form drafts, the
 * "answer revealed" flag and the timer deadline stay inside their components.
 */

interface ProviderProps {
  initial: LoadReport
  store: KeyValueStore | null
  children: ReactNode
}

/** The moment the user acted: goes into the action and advances the display clock in the same render. */
function stamp(): number {
  const now = Date.now()
  touchClock(now)
  return now
}

type Slice = 'data' | 'settings' | 'history'

export function AppStoreProvider({ initial, store, children }: ProviderProps) {
  const [state, dispatch] = useReducer(appReducer, initial.state, initialAppState)
  const [loadIssues, setLoadIssues] = useState(initial.issues)
  const [saveFailed, setSaveFailed] = useState(false)

  // Persist each slice when (and only when) its object identity changes.
  const saved = useRef<Partial<Record<Slice, unknown>>>({})
  const failing = useRef(new Set<Slice>())
  useEffect(() => {
    const slices: Array<[Slice, string, unknown]> = [
      ['data', STORAGE_KEYS.data, state.data],
      ['settings', STORAGE_KEYS.settings, state.settings],
      ['history', STORAGE_KEYS.history, state.history],
    ]
    for (const [slice, key, value] of slices) {
      if (saved.current[slice] === value) continue
      if (writeKey(store, key, value)) {
        saved.current[slice] = value
        failing.current.delete(slice)
      } else {
        failing.current.add(slice)
      }
    }
    setSaveFailed(failing.current.size > 0)
  }, [store, state.data, state.settings, state.history])

  // Another tab changed our keys: reload through the same validating loader.
  useEffect(() => {
    if (!store) return
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea !== store || !isOwnKey(event.key)) return
      const report = loadState(store, { now: Date.now(), newId: createId })
      if (report.issues.length > 0) {
        // the other tab wrote broken data: say so, and let the save effect store the repaired
        // version (loading it again reports nothing, so the tabs settle after one round)
        setLoadIssues(report.issues)
      } else {
        // what was just read counts as saved: writing it back would fire a storage event in the
        // other tab, which would reload and write again (ping-pong between open tabs)
        saved.current = { data: report.state.data, settings: report.state.settings, history: report.state.history }
      }
      dispatch({ type: 'storage/hydrate', persisted: report.state })
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [store])

  // Time and ids are read here, at the moment the user acts — never inside the reducer.
  const actions = useMemo<AppActions>(
    () => ({
      createDeck(name) {
        const id = createId()
        dispatch({ type: 'deck/add', id, name, now: stamp() })
        return id
      },
      renameDeck: (id, name) => dispatch({ type: 'deck/rename', id, name }),
      deleteDeck: (id) => dispatch({ type: 'deck/delete', id }),
      addCard: (deckId, question, answer) =>
        dispatch({ type: 'card/add', input: { id: createId(), deckId, question, answer, now: stamp() } }),
      updateCard: (id, question, answer) => dispatch({ type: 'card/update', id, question, answer }),
      deleteCard: (id) => dispatch({ type: 'card/delete', id, now: stamp() }),
      saveClozeNote(deckId, text, noteId) {
        const parsed = parseCloze(text)
        const newIds = parsed.ok ? parsed.blanks.map(() => createId()) : []
        dispatch({ type: 'cloze/save', input: { noteId: noteId ?? createId(), deckId, text, now: stamp(), newIds } })
      },
      deleteClozeNote: (noteId) => dispatch({ type: 'cloze/delete', noteId }),
      startSession: (deckId, mode, replaceExisting) =>
        dispatch({ type: 'session/start', sessionId: createId(), deckId, mode, now: stamp(), replaceExisting }),
      answer(sessionId, cardId, outcome, at) {
        touchClock(at)
        dispatch({ type: 'session/answer', sessionId, cardId, outcome, at })
      },
      undo: (sessionId) => dispatch({ type: 'session/undo', sessionId }),
      redo: (sessionId) => dispatch({ type: 'session/redo', sessionId }),
      finishSession: (sessionId) => dispatch({ type: 'session/finish', sessionId, now: stamp() }),
      setIntervalUnit: (unit) => dispatch({ type: 'settings/interval-unit', unit }),
      importData(data) {
        // storage unavailable (store === null): the whole app runs in memory, so the import does too
        if (store && !writeKey(store, STORAGE_KEYS.data, data)) return false
        // the persist effect then finds the same JSON already stored and skips the second setItem
        dispatch({ type: 'data/replace', data })
        return true
      },
      resetAll: () => dispatch({ type: 'data/reset' }),
    }),
    [store],
  )

  const dismissLoadIssues = useCallback(() => setLoadIssues([]), [])
  const status = useMemo<StorageStatus>(
    () => ({ available: initial.available, saveFailed, loadIssues, dismissLoadIssues }),
    [initial.available, saveFailed, loadIssues, dismissLoadIssues],
  )

  return (
    <StatusContext.Provider value={status}>
      <ActionsContext.Provider value={actions}>
        <StateContext.Provider value={state}>{children}</StateContext.Provider>
      </ActionsContext.Provider>
    </StatusContext.Provider>
  )
}
