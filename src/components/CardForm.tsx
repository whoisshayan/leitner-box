import { useState, type FormEvent, type KeyboardEvent } from 'react'
import { LIMITS, validateText } from '../domain/validation.ts'
import { textError } from '../lib/messages.ts'
import { preventRepeatClick } from '../lib/events.ts'
import { TextField } from './TextField.tsx'
import styles from './CardForm.module.css'

interface CardFormProps {
  initialQuestion?: string
  initialAnswer?: string
  submitLabel: string
  onSubmit: (question: string, answer: string) => void
  onCancel?: () => void
  /** clear the fields after a successful submit (the "add" form) */
  resetOnSubmit?: boolean
  autoFocus?: boolean
}

/** Question + answer form for basic cards; the draft stays local until it is valid. */
export function CardForm({
  initialQuestion = '',
  initialAnswer = '',
  submitLabel,
  onSubmit,
  onCancel,
  resetOnSubmit = false,
  autoFocus = false,
}: CardFormProps) {
  const [question, setQuestion] = useState(initialQuestion)
  const [answer, setAnswer] = useState(initialAnswer)
  const [errors, setErrors] = useState<{ question: string | null; answer: string | null }>({ question: null, answer: null })
  // remounting the fields after an add puts the cursor back in "question" for the next card
  const [round, setRound] = useState(0)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const next = {
      question: textError(validateText(question, LIMITS.cardText), 'سوال', LIMITS.cardText),
      answer: textError(validateText(answer, LIMITS.cardText), 'پاسخ', LIMITS.cardText),
    }
    setErrors(next)
    if (next.question || next.answer) return
    onSubmit(question, answer)
    if (resetOnSubmit) {
      setQuestion('')
      setAnswer('')
      setRound((value) => value + 1)
    }
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && onCancel) onCancel()
  }

  return (
    <form className={styles.form} onSubmit={submit} onKeyDown={onKeyDown} noValidate>
      <div className={styles.fields} key={round}>
        <TextField
          label="سوال"
          value={question}
          onChange={(value) => {
            setQuestion(value)
            setErrors((current) => ({ ...current, question: null }))
          }}
          error={errors.question}
          maxLength={LIMITS.cardText}
          multiline
          rows={2}
          autoFocus={autoFocus || round > 0}
        />
        <TextField
          label="پاسخ"
          value={answer}
          onChange={(value) => {
            setAnswer(value)
            setErrors((current) => ({ ...current, answer: null }))
          }}
          error={errors.answer}
          maxLength={LIMITS.cardText}
          multiline
          rows={2}
        />
      </div>
      <div className="row">
        <button type="submit" className="btn btn-primary" onClick={preventRepeatClick}>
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
