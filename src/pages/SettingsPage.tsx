import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useConfirm } from '../components/confirm/useConfirm.ts'
import { LoadingState } from '../components/LoadingState.tsx'
import { Notice } from '../components/Notice.tsx'
import { PageHeader } from '../components/PageHeader.tsx'
import { useToast } from '../components/toast/useToast.ts'
import { BOX_INTERVALS, BOXES } from '../domain/leitner.ts'
import type { AppData, IntervalUnit } from '../domain/types.ts'
import { useDocumentTitle } from '../hooks/useDocumentTitle.ts'
import { cx } from '../lib/cx.ts'
import { downloadText } from '../lib/download.ts'
import { formatNumber } from '../lib/format.ts'
import { createId } from '../lib/id.ts'
import { useAppActions, useAppState } from '../state/hooks.ts'
import type { Collection } from '../storage/parse.ts'
import { browserStore, readBackup, removeBackup } from '../storage/persistence.ts'
import { buildExport, exportFileName, importSizeError, mergeImport, parseImport, replaceWithImport } from '../storage/transfer.ts'
import styles from './SettingsPage.module.css'

export function SettingsPage() {
  useDocumentTitle('تنظیمات')
  return (
    <>
      <PageHeader title="تنظیمات" description="واحد فاصله مرور، پشتیبان‌گیری با فایل JSON و پاک کردن داده‌ها." />
      <IntervalSection />
      <TransferSection />
      <BackupSection />
      <ResetSection />
    </>
  )
}

// ---------------------------------------------------------------- interval unit (PRD §3.5)

interface UnitOption {
  unit: IntervalUnit
  label: string
  hint: string
}

const UNIT_OPTIONS: readonly UnitOption[] = [
  { unit: 'day', label: 'روز (عادی)', hint: 'برای مرور واقعی؛ فاصله جعبه‌ها چند روز است.' },
  { unit: 'minute', label: 'دقیقه (حالت آزمایشی)', hint: 'برای امتحان کردن جعبه‌ها بدون چند روز صبر؛ در سربرگ نشان «حالت آزمایشی» دیده می‌شود.' },
]

const UNIT_NAME: Readonly<Record<IntervalUnit, string>> = { day: 'روز', minute: 'دقیقه' }

function IntervalSection() {
  const { settings } = useAppState()
  const actions = useAppActions()
  const notify = useToast()
  const unit = settings.intervalUnit

  const choose = (next: IntervalUnit) => {
    if (next === unit) return
    actions.setIntervalUnit(next)
    notify(next === 'minute' ? 'حالت آزمایشی روشن شد؛ فاصله‌ها حالا بر حسب دقیقه‌اند.' : 'فاصله‌ها دوباره بر حسب روز حساب می‌شوند.', 'success')
  }

  return (
    <section className={cx('panel', styles.section)} aria-labelledby="interval-title">
      <h2 id="interval-title" className={styles.title}>
        واحد فاصله مرور
      </h2>
      <div className={styles.intervalLayout}>
        <fieldset className={styles.choices} aria-labelledby="interval-title">
          {UNIT_OPTIONS.map((option) => (
            <label key={option.unit} className={cx(styles.choice, option.unit === unit && styles.chosen)}>
              <input type="radio" name="interval-unit" value={option.unit} checked={option.unit === unit} onChange={() => choose(option.unit)} />
              <span className={styles.choiceText}>
                <span className={styles.choiceLabel}>{option.label}</span>
                <span className={styles.choiceHint}>{option.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <table className={styles.intervals}>
          <caption>فاصله هر جعبه با واحد فعلی</caption>
          <thead>
            <tr>
              <th scope="col">جعبه</th>
              <th scope="col">مرور بعدی پس از</th>
            </tr>
          </thead>
          <tbody>
            {BOXES.map((box) => (
              <tr key={box}>
                <th scope="row">جعبه {formatNumber(box)}</th>
                <td>
                  {formatNumber(BOX_INTERVALS[box])} {UNIT_NAME[unit]}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.note}>
        با عوض کردن واحد، زمان مرور کارت‌هایی که قبلا مرور شده‌اند دوباره از «زمان آخرین مرور + فاصله جعبه با واحد تازه» حساب می‌شود؛
        کارت‌هایی که هنوز مرور نشده‌اند آماده مرور می‌مانند.
      </p>
    </section>
  )
}

// ---------------------------------------------------------------- JSON export / import (PRD §3.9)

interface ReadyFile {
  kind: 'ready'
  fileName: string
  collection: Collection
  /** the last attempt did not fit into localStorage */
  storageFull: boolean
}

type ImportState =
  | { kind: 'idle' }
  | { kind: 'reading'; fileName: string }
  | { kind: 'invalid'; fileName: string; errors: string[] }
  | ReadyFile

function cardCount(collection: Collection): string {
  return `${formatNumber(collection.decks.length)} مجموعه و ${formatNumber(collection.cards.length)} کارت`
}

function TransferSection() {
  const { data } = useAppState()
  const actions = useAppActions()
  const confirm = useConfirm()
  const notify = useToast()
  const inputRef = useRef<HTMLInputElement>(null)
  const chooseRef = useRef<HTMLButtonElement>(null)
  const [state, setState] = useState<ImportState>({ kind: 'idle' })
  /** The validated file the buttons act on; emptied on use, so a double click cannot import twice. */
  const pending = useRef<Collection | null>(null)
  /** set by `show`: the next render may disable or remove the control that has keyboard focus */
  const refocus = useRef(false)
  const reading = state.kind === 'reading'

  const show = (next: ImportState) => {
    pending.current = next.kind === 'ready' ? next.collection : null
    refocus.current = true
    setState(next)
  }

  // Disabling the focused «انتخاب فایل» while reading, or removing the Notice button just used
  // (merge, replace, cancel, close), drops keyboard focus to <body>. Put it back on «انتخاب فایل»,
  // which sits right before the result in tab order.
  useEffect(() => {
    if (state.kind === 'reading' || !refocus.current) return
    refocus.current = false
    const active = document.activeElement
    if (active === null || active === document.body) chooseRef.current?.focus()
  }, [state.kind])

  const exportFile = () => {
    const now = Date.now()
    const fileName = exportFileName(now)
    downloadText(fileName, JSON.stringify(buildExport(data, now), null, 2))
    notify(`فایل خروجی ساخته شد: ${fileName}`, 'success')
  }

  const readFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget
    const file = input.files?.item(0) ?? null
    input.value = '' // so choosing the same file again fires `change` again
    if (!file) return
    const tooLarge = importSizeError(file.size)
    if (tooLarge) {
      show({ kind: 'invalid', fileName: file.name, errors: [tooLarge] })
      return
    }
    show({ kind: 'reading', fileName: file.name })
    let text: string
    try {
      text = await file.text()
    } catch {
      show({ kind: 'invalid', fileName: file.name, errors: ['خواندن فایل ممکن نشد؛ دوباره انتخابش کنید.'] })
      return
    }
    const result = parseImport(text, { now: Date.now(), newId: createId })
    show(
      result.ok
        ? { kind: 'ready', fileName: file.name, collection: result.collection, storageFull: false }
        : { kind: 'invalid', fileName: file.name, errors: result.errors },
    )
  }

  /** Apply one validated file, once; if localStorage cannot hold the result nothing changes. */
  const apply = (file: ReadyFile, build: () => AppData, message: string) => {
    if (pending.current !== file.collection) return
    if (!actions.importData(build())) {
      setState({ ...file, storageFull: true })
      return
    }
    show({ kind: 'idle' })
    notify(message, 'success')
  }

  const merge = (file: ReadyFile) =>
    apply(file, () => mergeImport(data, file.collection, createId), `فایل وارد شد: ${cardCount(file.collection)} اضافه شد.`)

  const replaceAll = async (file: ReadyFile) => {
    const parts = [`همه مجموعه‌ها و کارت‌های فعلی (${formatNumber(data.decks.length)} مجموعه و ${formatNumber(data.cards.length)} کارت) پاک می‌شوند و محتوای فایل جای آن‌ها را می‌گیرد.`]
    if (data.session) parts.push('جلسه نیمه‌تمام فعلی هم کنار گذاشته می‌شود.')
    parts.push('تاریخچه جلسات می‌ماند. این کار برگشت‌پذیر نیست؛ اگر لازم است اول خروجی بگیرید.')
    const confirmed = await confirm({ title: 'همه داده‌ها با فایل جایگزین شود؟', message: parts.join(' '), confirmLabel: 'جایگزینی همه', danger: true })
    if (!confirmed) return
    apply(file, () => replaceWithImport(file.collection), `فایل وارد شد: ${cardCount(file.collection)} جای داده قبلی را گرفت.`)
  }

  return (
    <section className={cx('panel', styles.section)} aria-labelledby="transfer-title" aria-busy={reading}>
      <h2 id="transfer-title" className={styles.title}>
        خروجی و ورود
      </h2>

      <div className={styles.item}>
        <div className={styles.itemText}>
          <h3 className={styles.itemTitle}>خروجی JSON</h3>
          <p className="muted">همه مجموعه‌ها، متن‌های جای خالی و کارت‌ها همراه جعبه و زمان مرورشان در یک فایل ذخیره می‌شوند.</p>
          <p className={styles.small}>{data.decks.length > 0 ? `${formatNumber(data.decks.length)} مجموعه و ${formatNumber(data.cards.length)} کارت` : 'هنوز مجموعه‌ای برای خروجی ندارید.'}</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={exportFile} disabled={reading || data.decks.length === 0}>
          خروجی گرفتن
        </button>
      </div>

      <div className={styles.item}>
        <div className={styles.itemText}>
          <h3 className={styles.itemTitle}>ورود از فایل JSON</h3>
          <p className="muted">فایلی که با «خروجی گرفتن» ساخته شده، حداکثر ۲ مگابایت. فایل اول کامل بررسی می‌شود و تا شما انتخاب نکنید چیزی تغییر نمی‌کند.</p>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept=".json,application/json"
          className="visually-hidden"
          tabIndex={-1}
          aria-hidden="true"
          disabled={reading}
          onChange={(event) => void readFile(event)}
        />
        <button ref={chooseRef} type="button" className="btn btn-secondary" onClick={() => inputRef.current?.click()} disabled={reading}>
          انتخاب فایل
        </button>
      </div>

      {state.kind === 'reading' ? <LoadingState label="در حال خواندن فایل…" /> : null}

      {state.kind === 'invalid' ? (
        <Notice tone="error" title="فایل وارد نشد" onDismiss={() => show({ kind: 'idle' })}>
          <p>
            فایل «<FileName name={state.fileName} />» {state.errors.length > 1 ? 'این مشکل‌ها را دارد:' : 'این مشکل را دارد:'}
          </p>
          <ul>
            {state.errors.map((error, index) => (
              <li key={index}>{error}</li>
            ))}
          </ul>
          <p>داده فعلی هیچ تغییری نکرد. فایل را اصلاح کنید یا فایل دیگری انتخاب کنید.</p>
        </Notice>
      ) : null}

      {state.kind === 'ready' ? (
        <ImportReview file={state} onMerge={() => merge(state)} onReplace={() => void replaceAll(state)} onCancel={() => show({ kind: 'idle' })} />
      ) : null}
    </section>
  )
}

function FileName({ name }: { name: string }) {
  return (
    <span className="user-text" dir="auto">
      {name}
    </span>
  )
}

interface ImportReviewProps {
  file: ReadyFile
  onMerge: () => void
  onReplace: () => void
  onCancel: () => void
}

/** Step 2 of the import: the file is valid, the user decides what happens to the current data. */
function ImportReview({ file, onMerge, onReplace, onCancel }: ImportReviewProps) {
  const { collection } = file
  if (collection.decks.length === 0) {
    return (
      <Notice tone="info" title="فایل معتبر است ولی مجموعه‌ای ندارد" onDismiss={onCancel}>
        <p>
          فایل «<FileName name={file.fileName} />» هیچ مجموعه‌ای ندارد؛ چیزی برای وارد کردن نیست.
        </p>
      </Notice>
    )
  }
  return (
    <>
      {file.storageFull ? (
        <Notice tone="error" title="ورود انجام نشد">
          حافظه مرورگر برای ذخیره این داده جا ندارد و داده فعلی دست نخورد. با حذف چند مجموعه جا باز کنید و دوباره امتحان کنید.
        </Notice>
      ) : null}
      <Notice
        tone="success"
        title="فایل معتبر است"
        actions={
          <>
            <button type="button" className="btn btn-primary btn-sm" onClick={onMerge}>
              افزودن به داده فعلی
            </button>
            <button type="button" className="btn btn-danger btn-sm" onClick={onReplace}>
              جایگزینی همه
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
              انصراف
            </button>
          </>
        }
      >
        <p>
          فایل «<FileName name={file.fileName} />» {cardCount(collection)}
          {collection.notes.length > 0 ? ` (شامل ${formatNumber(collection.notes.length)} متن جای خالی)` : null} دارد.
        </p>
        <ul>
          <li>افزودن به داده فعلی: مجموعه‌های فایل کنار مجموعه‌های فعلی می‌آیند، نام تکراری پسوند «(۲)» می‌گیرد و جلسه نیمه‌تمام می‌ماند.</li>
          <li>جایگزینی همه: مجموعه‌ها و کارت‌های فعلی پاک می‌شوند و جلسه نیمه‌تمام کنار گذاشته می‌شود؛ تاریخچه جلسات می‌ماند.</li>
        </ul>
      </Notice>
    </>
  )
}

// ---------------------------------------------------------------- raw backup of repaired data (PRD §3.3)

const BACKUP_FILE = 'leitner-backup.json'

function BackupSection() {
  const confirm = useConfirm()
  const notify = useToast()
  // read once on mount; only this section (and startup) changes the key afterwards
  const [backup, setBackup] = useState(() => readBackup(browserStore()))
  const titleRef = useRef<HTMLHeadingElement>(null)

  const remove = async () => {
    const confirmed = await confirm({
      title: 'نسخه پشتیبان حذف شود؟',
      message: 'فقط نسخه خام قبلی پاک می‌شود؛ مجموعه‌ها و کارت‌های فعلی دست نمی‌خورند. اگر ممکن است بعدا لازم شود، اول دانلودش کنید.',
      confirmLabel: 'حذف نسخه پشتیبان',
      danger: true,
    })
    if (!confirmed) return
    const store = browserStore()
    removeBackup(store)
    const left = readBackup(store)
    if (left === null) {
      // the focused delete button is about to disappear: keep keyboard focus in this section
      titleRef.current?.focus()
      notify('نسخه پشتیبان حذف شد.')
    } else {
      notify('حذف نسخه پشتیبان ممکن نشد؛ حافظه مرورگر اجازه تغییر نمی‌دهد.', 'error')
    }
    setBackup(left)
  }

  return (
    <section className={cx('panel', styles.section)} aria-labelledby="backup-title">
      <h2 id="backup-title" ref={titleRef} tabIndex={-1} className={styles.title}>
        نسخه پشتیبان
      </h2>
      {backup === null ? (
        <p className="muted">نسخه پشتیبانی وجود ندارد. این نسخه فقط وقتی ساخته می‌شود که داده ذخیره‌شده هنگام باز شدن برنامه خراب یا ناقص باشد و تعمیر شود.</p>
      ) : (
        <div className={styles.item}>
          <p className={cx(styles.itemText, 'muted')}>
            داده ذخیره‌شده یک بار هنگام باز شدن برنامه خراب یا ناقص بود و تعمیر شد؛ نسخه خام قبلی همه کلیدها در حافظه مرورگر نگه داشته شده است.
            اگر چیزی گم شده آن را دانلود و نگه دارید، و وقتی دیگر لازم نیست حذفش کنید.
          </p>
          <div className="row">
            <button type="button" className="btn btn-secondary" onClick={() => downloadText(BACKUP_FILE, backup)}>
              دانلود نسخه پشتیبان
            </button>
            <button type="button" className="btn btn-danger" onClick={() => void remove()}>
              حذف نسخه پشتیبان
            </button>
          </div>
        </div>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- danger zone

function ResetSection() {
  const { data, history } = useAppState()
  const actions = useAppActions()
  const confirm = useConfirm()
  const notify = useToast()

  const reset = async () => {
    const parts = [`${formatNumber(data.decks.length)} مجموعه، ${formatNumber(data.cards.length)} کارت و ${formatNumber(history.length)} جلسه تاریخچه پاک می‌شوند`]
    if (data.session) parts.push('و جلسه نیمه‌تمام کنار گذاشته می‌شود')
    const confirmed = await confirm({
      title: 'همه داده‌ها پاک شود؟',
      message: `${parts.join(' ')}. واحد فاصله هم به «روز» برمی‌گردد. این کار برگشت‌پذیر نیست.`,
      confirmLabel: 'پاک کردن همه',
      danger: true,
    })
    if (!confirmed) return
    actions.resetAll()
    notify('همه داده‌ها پاک شد.')
  }

  return (
    <section className={cx('panel', styles.section, styles.danger)} aria-labelledby="reset-title">
      <h2 id="reset-title" className={styles.title}>
        پاک کردن همه داده‌ها
      </h2>
      <div className={styles.item}>
        <p className={cx(styles.itemText, 'muted')}>
          همه مجموعه‌ها، کارت‌ها، جلسه نیمه‌تمام و تاریخچه جلسات پاک می‌شوند و واحد فاصله به «روز» برمی‌گردد. پیش از آن از داده‌ها خروجی بگیرید.
        </p>
        <button type="button" className="btn btn-danger" onClick={() => void reset()}>
          پاک کردن همه داده‌ها
        </button>
      </div>
    </section>
  )
}
