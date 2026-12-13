import { hasText, normalizeText } from './text.ts'
import type { Deck } from './types.ts'

/** Length limits shared by the forms, the storage parser and the import validator. */
export const LIMITS = {
  deckName: 60,
  cardText: 1000,
  clozeText: 2000,
} satisfies Record<string, number>

export type TextFieldError = 'empty' | 'too-long'
export type DeckNameError = TextFieldError | 'duplicate'

export function validateText(value: string, maxLength: number): TextFieldError | null {
  if (!hasText(value)) return 'empty'
  if (value.trim().length > maxLength) return 'too-long'
  return null
}

/**
 * Deck names must be non-empty and unique after normalization.
 * `editingId` excludes the deck being renamed, so saving "Words" → "words" is allowed.
 */
export function validateDeckName(name: string, decks: readonly Deck[], editingId: string | null = null): DeckNameError | null {
  const textError = validateText(name, LIMITS.deckName)
  if (textError) return textError
  const wanted = normalizeText(name)
  const clash = decks.some((deck) => deck.id !== editingId && normalizeText(deck.name) === wanted)
  return clash ? 'duplicate' : null
}

/** "name", "name (2)", "name (3)" … — first variant not used by `taken` (normalized names). */
export function uniqueName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(normalizeText(name))) return name
  for (let n = 2; ; n += 1) {
    const candidate = `${name} (${n.toLocaleString('fa-IR')})`
    if (!taken.has(normalizeText(candidate))) return candidate
  }
}
