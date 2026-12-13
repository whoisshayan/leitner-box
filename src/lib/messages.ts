import type { ClozeError } from '../domain/cloze.ts'
import type { DeckNameError, TextFieldError } from '../domain/validation.ts'
import { formatNumber } from './format.ts'

/** Persian messages for domain validation codes — one place, shared by every form. */

export function textError(error: TextFieldError | null, field: string, max: number): string | null {
  if (error === 'empty') return `${field} نمی‌تواند خالی باشد.`
  if (error === 'too-long') return `${field} حداکثر ${formatNumber(max)} نویسه است.`
  return null
}

export function deckNameError(error: DeckNameError | null, max: number): string | null {
  if (error === 'duplicate') return 'مجموعه‌ای با همین نام وجود دارد.'
  return error ? textError(error, 'نام مجموعه', max) : null
}

export function clozeErrorMessage(error: ClozeError): string {
  switch (error.code) {
    case 'empty':
      return 'متن نمی‌تواند خالی باشد.'
    case 'too-long':
      return `متن حداکثر ${formatNumber(error.max)} نویسه است.`
    case 'no-blank':
      return 'متن باید دست‌کم یک جای خالی مثل [[پاسخ]] داشته باشد.'
    case 'unclosed':
      return 'یک [[ باز شده ولی با ]] بسته نشده است.'
    case 'unopened':
      return 'یک ]] بدون [[ متناظر آمده است.'
    case 'nested':
      return 'جای خالی تودرتو مجاز نیست.'
    case 'empty-blank':
      return 'داخل [[ ]] نمی‌تواند خالی باشد.'
    case 'duplicate-blank':
      return `جای خالی «${error.answer}» دو بار آمده است؛ هر جای خالی باید یکتا باشد.`
  }
}
