import { useContext } from 'react'
import { ActionsContext, StateContext, StatusContext, type AppActions, type StorageStatus } from './context.ts'
import type { AppState } from './appReducer.ts'

function useRequired<T>(value: T | null, name: string): T {
  if (value === null) throw new Error(`${name} must be used inside <AppStoreProvider>`)
  return value
}

export function useAppState(): AppState {
  return useRequired(useContext(StateContext), 'useAppState')
}

export function useAppActions(): AppActions {
  return useRequired(useContext(ActionsContext), 'useAppActions')
}

export function useStorageStatus(): StorageStatus {
  return useRequired(useContext(StatusContext), 'useStorageStatus')
}
