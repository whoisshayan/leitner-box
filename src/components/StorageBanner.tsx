import { formatNumber } from '../lib/format.ts'
import { downloadText } from '../lib/download.ts'
import { useStorageStatus } from '../state/hooks.ts'
import { browserStore, readBackup, STORAGE_KEYS } from '../storage/persistence.ts'
import { Notice } from './Notice.tsx'

const SHOWN_ISSUES = 5

/** Startup repairs (dismissable) and save failures (until a save succeeds). */
export function StorageBanner() {
  const { available, saveFailed, loadIssues, dismissLoadIssues } = useStorageStatus()
  const backup = loadIssues.length > 0 ? readBackup(browserStore()) : null
  const hidden = loadIssues.length - SHOWN_ISSUES

  return (
    <>
      {loadIssues.length > 0 ? (
        <Notice
          tone="error"
          title="داده ذخیره‌شده کامل یا معتبر نبود"
          onDismiss={dismissLoadIssues}
          actions={
            backup ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText('leitner-backup.json', backup)}>
                دانلود نسخه پشتیبان
              </button>
            ) : null
          }
        >
          <p>
            برنامه بدون خطا بالا آمد و موارد زیر را اصلاح کرد.
            {backup ? ` نسخه خام قبلی در کلید ${STORAGE_KEYS.backup} نگه داشته شد.` : null}
          </p>
          <ul>
            {loadIssues.slice(0, SHOWN_ISSUES).map((issue, index) => (
              <li key={index}>{issue}</li>
            ))}
          </ul>
          {hidden > 0 ? <p>و {formatNumber(hidden)} مورد دیگر.</p> : null}
        </Notice>
      ) : null}
      {available ? null : (
        <Notice tone="warning" title="حافظه مرورگر در دسترس نیست">
          مرورگر اجازه ذخیره داده نمی‌دهد (مثلا در حالت خصوصی یا با تنظیمات امنیتی). برنامه کار می‌کند ولی تغییرات با بستن صفحه از بین می‌روند؛ برای نگه داشتن آن‌ها از تنظیمات خروجی JSON بگیرید.
        </Notice>
      )}
      {saveFailed && available ? (
        <Notice tone="warning" title="آخرین تغییرات ذخیره نشد">
          حافظه مرورگر پر است یا اجازه ذخیره داده نمی‌شود. تا وقتی این پیام هست، تغییرات با بستن صفحه از بین می‌روند؛ از تنظیمات خروجی JSON بگیرید.
        </Notice>
      ) : null}
    </>
  )
}
