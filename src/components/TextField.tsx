import { useId, type ChangeEvent } from 'react'

interface TextFieldProps {
  label: string
  value: string
  onChange: (value: string) => void
  error?: string | null
  hint?: string
  maxLength?: number
  multiline?: boolean
  rows?: number
  autoFocus?: boolean
  placeholder?: string
  /** user content may be English or Persian */
  dir?: 'auto' | 'rtl' | 'ltr'
  name?: string
}

/** Labelled input/textarea with an inline error wired up for screen readers. */
export function TextField({
  label,
  value,
  onChange,
  error,
  hint,
  maxLength,
  multiline = false,
  rows = 3,
  autoFocus,
  placeholder,
  dir = 'auto',
  name,
}: TextFieldProps) {
  const id = useId()
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined
  const handle = (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(event.currentTarget.value)
  const shared = {
    id,
    name,
    value,
    dir,
    maxLength,
    placeholder,
    autoFocus,
    autoComplete: 'off',
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy,
    onChange: handle,
  }

  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      {multiline ? <textarea className="textarea" rows={rows} {...shared} /> : <input className="input" type="text" {...shared} />}
      {hint ? (
        <span id={hintId} className="field-hint">
          {hint}
        </span>
      ) : null}
      {error ? (
        <span id={errorId} className="field-error">
          {error}
        </span>
      ) : null}
    </div>
  )
}
