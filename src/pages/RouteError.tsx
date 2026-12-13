import { Link } from 'react-router'
import { Notice } from '../components/Notice.tsx'

/** Router-level error element (e.g. a page chunk failed to load after a deploy). */
export function RouteError() {
  return (
    <main style={{ padding: 'var(--s-5)', maxWidth: 'var(--content-width)', marginInline: 'auto' }}>
      <Notice
        tone="error"
        title="این صفحه باز نشد"
        actions={
          <>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => window.location.reload()}>
              بارگذاری دوباره
            </button>
            <Link to="/decks" className="btn btn-secondary btn-sm">
              رفتن به مجموعه‌ها
            </Link>
          </>
        }
      >
        اتصال یا فایل‌های برنامه مشکل داشتند. داده‌های شما دست نخورده‌اند.
      </Notice>
    </main>
  )
}
