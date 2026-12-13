import { initialSchedule } from './leitner.ts'
import { normalizeText } from './text.ts'
import { LIMITS } from './validation.ts'
import type { ClozeCard, ClozeNote, Timestamp } from './types.ts'

/**
 * Cloze ("fill in the blank") cards — PRD §3.11.
 *
 * "پایتخت ایران [[تهران]] است" has one blank; every [[…]] becomes its own card.
 * A blank's identity (`key`) is its normalized content. Two blanks with the same content in one
 * text are rejected: otherwise one card's question would reveal the other's answer, and after an
 * edit it would be ambiguous which card is which.
 */

/** `raw` is the blank exactly as written, delimiters included, so a text can be rebuilt losslessly. */
export type ClozeSegment = { kind: 'text'; text: string } | { kind: 'blank'; key: string; answer: string; raw: string }

export interface ClozeBlank {
  key: string
  answer: string
}

export type ClozeError =
  | { code: 'empty' }
  | { code: 'too-long'; max: number }
  | { code: 'no-blank' }
  | { code: 'unclosed'; index: number }
  | { code: 'unopened'; index: number }
  | { code: 'nested'; index: number }
  | { code: 'empty-blank'; index: number }
  | { code: 'duplicate-blank'; answer: string }

export type ClozeParseResult = { ok: true; segments: ClozeSegment[]; blanks: ClozeBlank[] } | { ok: false; error: ClozeError }

const OPEN = '[['
const CLOSE = ']]'

export function parseCloze(text: string): ClozeParseResult {
  if (text.trim() === '') return { ok: false, error: { code: 'empty' } }
  if (text.length > LIMITS.clozeText) return { ok: false, error: { code: 'too-long', max: LIMITS.clozeText } }

  const segments: ClozeSegment[] = []
  const blanks: ClozeBlank[] = []
  const keys = new Set<string>()
  let plain = ''
  let i = 0

  while (i < text.length) {
    if (text.startsWith(OPEN, i)) {
      const close = text.indexOf(CLOSE, i + OPEN.length)
      if (close === -1) return { ok: false, error: { code: 'unclosed', index: i } }
      const nestedOpen = text.indexOf(OPEN, i + OPEN.length)
      if (nestedOpen !== -1 && nestedOpen < close) return { ok: false, error: { code: 'nested', index: nestedOpen } }

      const answer = text.slice(i + OPEN.length, close).trim()
      const key = normalizeText(answer)
      // the key is the identity: a blank of only spaces, ZWNJ or diacritics has none
      if (key === '') return { ok: false, error: { code: 'empty-blank', index: i } }
      if (keys.has(key)) return { ok: false, error: { code: 'duplicate-blank', answer } }
      keys.add(key)

      if (plain !== '') segments.push({ kind: 'text', text: plain })
      plain = ''
      segments.push({ kind: 'blank', key, answer, raw: text.slice(i, close + CLOSE.length) })
      blanks.push({ key, answer })
      i = close + CLOSE.length
    } else if (text.startsWith(CLOSE, i)) {
      return { ok: false, error: { code: 'unopened', index: i } }
    } else {
      plain += text.charAt(i)
      i += 1
    }
  }

  if (plain !== '') segments.push({ kind: 'text', text: plain })
  if (blanks.length === 0) return { ok: false, error: { code: 'no-blank' } }
  return { ok: true, segments, blanks }
}

/** Placeholder shown in place of the hidden blank. */
export const CLOZE_PLACEHOLDER = '[…]'

/** Question/answer of the card hiding `key`: that blank becomes […], the other blanks read as plain text. */
export function clozeFaces(segments: readonly ClozeSegment[], key: string): { question: string; answer: string } {
  let answer = ''
  const question = segments
    .map((segment) => {
      if (segment.kind === 'text') return segment.text
      if (segment.key !== key) return segment.answer
      answer = segment.answer
      return CLOZE_PLACEHOLDER
    })
    .join('')
    .trim()
  return { question, answer }
}

/** The sentence with every blank filled in. */
export function clozePlainText(segments: readonly ClozeSegment[]): string {
  return segments.map((segment) => (segment.kind === 'text' ? segment.text : segment.answer)).join('')
}

export interface ClozeSyncPlan {
  /** keys present before and after the edit — their cards keep id, box and review time */
  kept: string[]
  /** blanks that are new in the edited text — each needs a new box-1 card */
  added: ClozeBlank[]
  /** keys that disappeared — their cards are deleted */
  removed: string[]
}

/** Diff the blanks of a (new) text against the keys of the cards that exist now. */
export function planClozeSync(existingKeys: readonly string[], blanks: readonly ClozeBlank[]): ClozeSyncPlan {
  const nextKeys = new Set(blanks.map((blank) => blank.key))
  const previousKeys = new Set(existingKeys)
  return {
    kept: existingKeys.filter((key) => nextKeys.has(key)),
    added: blanks.filter((blank) => !previousKeys.has(blank.key)),
    removed: existingKeys.filter((key) => !nextKeys.has(key)),
  }
}

/**
 * The full set of cards for `note` after its text changed (or was created).
 * Kept cards keep their id and schedule and only get fresh question/answer text;
 * new blanks get new box-1 cards that are due at `now`; cards of removed blanks are left out.
 * `takeId` supplies ids for the new cards (the caller generates them, keeping this pure).
 */
export function syncClozeCards(
  note: ClozeNote,
  segments: readonly ClozeSegment[],
  existing: readonly ClozeCard[],
  now: Timestamp,
  takeId: () => string,
): ClozeCard[] {
  const byKey = new Map(existing.map((card) => [card.blankKey, card]))
  const result: ClozeCard[] = []
  for (const segment of segments) {
    if (segment.kind !== 'blank') continue
    const faces = clozeFaces(segments, segment.key)
    const previous = byKey.get(segment.key)
    if (previous) {
      result.push({ ...previous, ...faces, deckId: note.deckId })
    } else {
      result.push({
        kind: 'cloze',
        id: takeId(),
        deckId: note.deckId,
        noteId: note.id,
        blankKey: segment.key,
        ...faces,
        ...initialSchedule(now),
        createdAt: now,
      })
    }
  }
  return result
}

/**
 * Text with the blank `key` turned back into plain text (deleting one cloze card).
 * Returns null when that was the last blank, i.e. the whole note should go.
 *
 * The other blanks are copied exactly as written. The freed answer can touch a neighbouring
 * bracket (e.g. "[[x[]][[y]]" → "x[[[y]]"), which would change how the rest parses, so the result
 * is re-parsed and, if any other blank changed, the answer is set off with spaces — it cannot
 * contain "[[" or "]]" itself, so the padded version always keeps every other blank intact.
 */
export function unwrapBlank(segments: readonly ClozeSegment[], key: string): string | null {
  const remaining = segments.flatMap((segment) => (segment.kind === 'blank' && segment.key !== key ? [segment.answer] : []))
  if (remaining.length === 0) return null
  const rebuild = (pad: string) =>
    segments
      .map((segment) => {
        if (segment.kind === 'text') return segment.text
        return segment.key === key ? `${pad}${segment.answer}${pad}` : segment.raw
      })
      .join('')
  const exact = rebuild('')
  const parsed = parseCloze(exact)
  const intact = parsed.ok && parsed.blanks.length === remaining.length && parsed.blanks.every((blank, index) => blank.answer === remaining[index])
  return intact ? exact : rebuild(' ')
}
