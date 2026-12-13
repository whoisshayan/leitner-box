import { useMemo, useState, type FormEvent, type KeyboardEvent } from 'react'
import { clozeFaces, parseCloze, planClozeSync, type ClozeError, type ClozeParseResult, type ClozeSyncPlan } from '../domain/cloze.ts'
import { LIMITS } from '../domain/validation.ts'
import { cx } from '../lib/cx.ts'
import { formatNumber } from '../lib/format.ts'
import { clozeErrorMessage } from '../lib/messages.ts'
import { useConfirm } from './confirm/useConfirm.ts'
import { TextField } from './TextField.tsx'
import styles from './ClozeNoteForm.module.css'

/** What a save does to the note's cards — lets the page word its toast without parsing again. */
export interface ClozeSaveSummary {
  /** cards the note has after the save */
  total: number
  added: number
  removed: number
}

interface ClozeNoteFormProps {
  initialText?: string
  /** blank keys of the note's current cards; given only when editing an existing note */
  existingKeys?: readonly string[]
  submitLabel: string
  onSave: (text: string, summary: ClozeSaveSummary) => void
  onCancel?: () => void
  /** clear the field after a save (the "add" form) */
  resetOnSubmit?: boolean
  autoFocus?: boolean
}

// Normal while a sentence is still being typed, so they stay a quiet note under the preview
// until the user leaves the field or tries to save. Every other error is shown in red at once.
const STILL_TYPING: ReadonlySet<ClozeError['code']> = new Set<ClozeError['code']>(['empty', 'no-blank', 'unclosed'])

const HINT = 'هر عبارتی را که باید پنهان شود میان [[ و ]] بگذارید؛ برای هر جای خالی یک کارت جدا ساخته می‌شود.'

/** The one line above the preview: what saving will do, or why there is nothing to preview yet. */
function previewLine(parsed: ClozeParseResult, plan: ClozeSyncPlan | null, fieldError: string | null): string {
  if (plan) {
    const { added, removed, kept } = plan
    return `${formatNumber(added.length)} کارت تازه، ${formatNumber(removed.length)} کارت حذف می‌شود، ${formatNumber(kept.length)} کارت با همان جعبه می‌ماند`
  }
  if (parsed.ok) return `${formatNumber(parsed.blanks.length)} کارت ساخته می‌شود؛ هر کدام در جعبه ۱ و همان لحظه آماده مرور.`
  // the red error is already under the field; otherwise the "still typing" problem is shown here, quietly
  return fieldError ? 'کارت‌ها پس از رفع خطای بالا اینجا دیده می‌شوند.' : clozeErrorMessage(parsed.error)
}

/**
 * Create or edit a cloze note (PRD §3.11). The text is parsed on every keystroke with the shared
 * domain parser; the preview lists the cards that will exist, and when editing it shows which cards
 * are new, removed or kept (kept cards keep their box and review time). Removing cards needs a confirm.
 */
export function ClozeNoteForm({
  initialText = '',
  existingKeys,
  submitLabel,
  onSave,
  onCancel,
  resetOnSubmit = false,
  autoFocus = false,
}: ClozeNoteFormProps) {
  const confirm = useConfirm()
  const [text, setText] = useState(initialText)
  // the user left the field with text in it or tried to save: show every error in red from now on
  const [checked, setChecked] = useState(false)
  // remounting the field after an add puts the cursor back for the next note
  const [round, setRound] = useState(0)

  const parsed = useMemo(() => parseCloze(text), [text])
  const plan = useMemo(() => (parsed.ok && existingKeys ? planClozeSync(existingKeys, parsed.blanks) : null), [parsed, existingKeys])

  // the removed blanks as the user wrote them (keys are normalized), for the confirm message
  const initialAnswers = useMemo(() => {
    const initial = parseCloze(initialText)
    return new Map(initial.ok ? initial.blanks.map((blank) => [blank.key, blank.answer]) : [])
  }, [initialText])

  const preview = useMemo(() => {
    if (!parsed.ok) return []
    const previous = new Set(existingKeys)
    return parsed.blanks.map((blank) => ({
      key: blank.key,
      question: clozeFaces(parsed.segments, blank.key).question,
      answer: blank.answer,
      isNew: existingKeys !== undefined && !previous.has(blank.key),
    }))
  }, [parsed, existingKeys])

  const message = parsed.ok ? null : clozeErrorMessage(parsed.error)
  const stillTyping = !parsed.ok && STILL_TYPING.has(parsed.error.code)
  const fieldError = message !== null && (checked || !stillTyping) ? message : null

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!parsed.ok) {
      setChecked(true)
      return
    }
    const total = parsed.blanks.length
    const summary: ClozeSaveSummary = plan ? { total, added: plan.added.length, removed: plan.removed.length } : { total, added: total, removed: 0 }
    if (plan && plan.removed.length > 0) {
      const names = plan.removed.map((key) => `«${initialAnswers.get(key) ?? key}»`).join('، ')
      const gone =
        plan.removed.length === 1
          ? `جای خالی ${names} دیگر در متن نیست؛ کارت آن با جعبه و زمان مرورش پاک می‌شود.`
          : `جای خالی‌های ${names} دیگر در متن نیستند؛ کارت‌های آن‌ها با جعبه و زمان مرورشان پاک می‌شوند.`
      const confirmed = await confirm({
        title: `${formatNumber(plan.removed.length)} کارت حذف شود؟`,
        message: plan.kept.length > 0 ? `${gone} کارت‌های دیگر همان جعبه و زمان مرور را نگه می‌دارند.` : gone,
        confirmLabel: 'ذخیره و حذف کارت',
        danger: true,
      })
      if (!confirmed) return
    }
    onSave(text, summary)
    if (resetOnSubmit) {
      setText('')
      setChecked(false)
      setRound((value) => value + 1)
    }
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && onCancel) onCancel()
  }

  return (
    <form className={styles.form} onSubmit={(event) => void submit(event)} onKeyDown={onKeyDown} noValidate>
      <div
        key={round}
        onBlur={(event) => {
          // Moving on to this form's own buttons is not leaving the field: turning the error red at
          // that moment pushes the buttons down between mousedown and mouseup and swallows the click
          // (a save attempt shows the error anyway).
          const next = event.relatedTarget
          if (next instanceof Node && event.currentTarget.closest('form')?.contains(next)) return
          if (text.trim() !== '') setChecked(true)
        }}
      >
        <TextField
          label="متن با جای خالی"
          value={text}
          onChange={setText}
          error={fieldError}
          hint={HINT}
          maxLength={LIMITS.clozeText}
          multiline
          rows={3}
          placeholder="مثلا: پایتخت ایران [[تهران]] است"
          autoFocus={autoFocus || round > 0}
        />
      </div>

      {text.trim() === '' ? null : (
        <section className={styles.preview} aria-label="پیش‌نمایش کارت‌ها">
          <p className={cx(parsed.ok ? styles.summary : styles.status, plan && plan.removed.length > 0 && styles.summaryWarn)} aria-live="polite">
            {previewLine(parsed, plan, fieldError)}
          </p>

          {preview.length > 0 ? (
            <ul className={styles.list}>
              {preview.map((item) => (
                <li key={item.key} className={styles.item}>
                  <p className={cx(styles.question, 'user-text')} dir="auto">
                    {item.question}
                  </p>
                  <div className={styles.itemFooter}>
                    <p className={styles.answer}>
                      پاسخ:{' '}
                      <span className="user-text" dir="auto">
                        {item.answer}
                      </span>
                    </p>
                    {existingKeys === undefined ? null : item.isNew ? (
                      <span className="badge badge-due">کارت تازه</span>
                    ) : (
                      <span className="badge">همان جعبه</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      )}

      <div className="row">
        <button type="submit" className="btn btn-primary">
          {submitLabel}
        </button>
        {onCancel ? (
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            انصراف
          </button>
        ) : null}
      </div>
    </form>
  )
}
