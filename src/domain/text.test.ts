import { describe, expect, it } from 'vitest'
import { hasText, normalizeText } from './text.ts'
import { uniqueName, validateDeckName, validateText } from './validation.ts'
import type { Deck } from './types.ts'

describe('normalizeText', () => {
  it.each([
    ['  Hello   World ', 'hello world'],
    ['ENGLISH', 'english'],
    ['كتاب علي', 'کتاب علی'],
    ['می‌شود', 'می شود'],
    ['کِتاب', 'کتاب'],
    ['۱۴۰۵ and ١٢', '1405 and 12'],
    ['a b', 'a b'],
  ])('%j → %j', (input, expected) => {
    expect(normalizeText(input)).toBe(expected)
  })

  it('detects whitespace-only text', () => {
    expect(hasText(' \n\t ')).toBe(false)
    expect(hasText(' a ')).toBe(true)
  })
})

describe('validation', () => {
  const decks: Deck[] = [
    { id: 'a', name: 'Words', createdAt: 0 },
    { id: 'b', name: 'کتاب', createdAt: 0 },
  ]

  it('rejects empty and whitespace-only text', () => {
    expect(validateText('', 10)).toBe('empty')
    expect(validateText('   ', 10)).toBe('empty')
    expect(validateText('ok', 10)).toBeNull()
    expect(validateText('x'.repeat(11), 10)).toBe('too-long')
  })

  it('rejects duplicate deck names after normalization', () => {
    expect(validateDeckName('  words ', decks)).toBe('duplicate')
    expect(validateDeckName('كتاب', decks)).toBe('duplicate')
    expect(validateDeckName('Verbs', decks)).toBeNull()
  })

  it('lets a deck keep (or re-case) its own name', () => {
    expect(validateDeckName('WORDS', decks, 'a')).toBeNull()
    expect(validateDeckName('WORDS', decks, 'b')).toBe('duplicate')
  })

  it('finds a free name with a numeric suffix', () => {
    const taken = new Set(['words', 'words (2)'])
    expect(uniqueName('Words', taken)).toBe('Words (۳)')
    expect(uniqueName('Other', taken)).toBe('Other')
  })
})

describe('review regressions', () => {
  it('text made only of ZWNJ or diacritics counts as empty', () => {
    expect(hasText('‌‌')).toBe(false)
    expect(validateDeckName('‌', [])).toBe('empty')
    expect(validateText('َ', 100)).toBe('empty')
  })

  it('generated unique names never exceed the length limit', () => {
    const long = 'x'.repeat(60)
    const name = uniqueName(long, new Set([long]))
    expect(name.length).toBeLessThanOrEqual(60)
    expect(name.endsWith(' (۲)')).toBe(true)
    expect(validateDeckName(name, [{ id: 'a', name: long, createdAt: 0 }])).toBeNull()
  })
})
