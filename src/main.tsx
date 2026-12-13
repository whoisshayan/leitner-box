import '@fontsource-variable/vazirmatn'
import './styles/tokens.css'
import './styles/base.css'
import './styles/controls.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { createId } from './lib/id.ts'
import { browserStore, loadState } from './storage/persistence.ts'

const container = document.getElementById('root')
if (!container) {
  throw new Error('Root element #root is missing from index.html')
}

// Read and repair stored data exactly once, before React renders (StrictMode re-runs initializers).
const store = browserStore()
const initial = loadState(store, { now: Date.now(), newId: createId })

createRoot(container).render(
  <StrictMode>
    <App initial={initial} store={store} />
  </StrictMode>,
)
