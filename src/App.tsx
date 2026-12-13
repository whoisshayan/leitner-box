import { RouterProvider } from 'react-router'
import { ConfirmProvider } from './components/confirm/ConfirmProvider.tsx'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { ToastProvider } from './components/toast/ToastProvider.tsx'
import { router } from './router.tsx'
import { AppStoreProvider } from './state/AppStore.tsx'
import type { KeyValueStore, LoadReport } from './storage/persistence.ts'

interface AppProps {
  initial: LoadReport
  store: KeyValueStore | null
}

export function App({ initial, store }: AppProps) {
  return (
    <ErrorBoundary>
      <AppStoreProvider initial={initial} store={store}>
        <ToastProvider>
          <ConfirmProvider>
            <RouterProvider router={router} />
          </ConfirmProvider>
        </ToastProvider>
      </AppStoreProvider>
    </ErrorBoundary>
  )
}
