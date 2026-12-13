import { Component, type ErrorInfo, type ReactNode } from 'react'
import { downloadText } from '../lib/download.ts'
import { browserStore, clearStoredData, rawSnapshot } from '../storage/persistence.ts'
import styles from './ErrorBoundary.module.css'

interface Props {
  children: ReactNode
}

interface State {
  failed: boolean
}

/** Last line of defence: if a render ever throws, show a recovery screen instead of a blank page. */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('Unhandled render error', error, info.componentStack)
  }

  override render(): ReactNode {
    return this.state.failed ? <CrashScreen /> : this.props.children
  }
}

function CrashScreen() {
  const store = browserStore()
  return (
    <main className={styles.crash}>
      <div className="panel stack">
        <h1>برنامه با خطا روبه‌رو شد</h1>
        <p className="muted">
          صفحه را دوباره بارگذاری کنید. اگر خطا تکرار شد، اول یک نسخه از داده‌های خام بگیرید و بعد داده‌ها را پاک کنید.
        </p>
        <div className="row">
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
            بارگذاری دوباره
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => downloadText('leitner-raw-data.json', rawSnapshot(store))}>
            دانلود داده‌های خام
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              clearStoredData(store)
              window.location.reload()
            }}
          >
            پاک کردن داده‌ها
          </button>
        </div>
      </div>
    </main>
  )
}
