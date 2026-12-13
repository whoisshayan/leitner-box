import { Link } from 'react-router'
import { EmptyState } from '../components/EmptyState.tsx'
import { useDocumentTitle } from '../hooks/useDocumentTitle.ts'

interface NotFoundPageProps {
  /** what was looked for, e.g. "این مجموعه" */
  subject?: string
}

/** Unknown route, or a route whose deck/result no longer exists (deleted, replaced by an import…). */
export function NotFoundPage({ subject = 'این صفحه' }: NotFoundPageProps) {
  useDocumentTitle('پیدا نشد')
  return (
    <EmptyState
      title={`${subject} پیدا نشد`}
      action={
        <Link to="/decks" className="btn btn-primary">
          رفتن به مجموعه‌ها
        </Link>
      }
    >
      ممکن است حذف شده باشد یا نشانی اشتباه باشد.
    </EmptyState>
  )
}
