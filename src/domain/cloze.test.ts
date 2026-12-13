import { describe, expect, it } from 'vitest'
import { CLOZE_PLACEHOLDER, clozeFaces, clozePlainText, parseCloze, planClozeSync, syncClozeCards, unwrapBlank } from './cloze.ts'
import type { ClozeCard, ClozeNote } from './types.ts'

function parsed(text: string) {
  const result = parseCloze(text)
  if (!result.ok) throw new Error(`expected valid cloze text, got ${result.error.code}`)
  return result
}

const NOW = Date.UTC(2026, 11, 13, 10, 0)

function idSource(prefix: string) {
  let n = 0
  return () => {
    n += 1
    return `${prefix}${n}`
  }
}

describe('parseCloze', () => {
  it('finds the blank in the spec example and builds its faces', () => {
    const { segments, blanks } = parsed('پایتخت ایران [[تهران]] است')
    expect(blanks).toEqual([{ key: 'تهران', answer: 'تهران' }])
    expect(clozeFaces(segments, 'تهران')).toEqual({ question: `پایتخت ایران ${CLOZE_PLACEHOLDER} است`, answer: 'تهران' })
    expect(clozePlainText(segments)).toBe('پایتخت ایران تهران است')
  })

  it('creates one blank per [[…]] and shows the other blanks as plain text', () => {
    const { segments, blanks } = parsed('[[Paris]] is the capital of [[France]]')
    expect(blanks.map((blank) => blank.answer)).toEqual(['Paris', 'France'])
    expect(clozeFaces(segments, 'france').question).toBe(`Paris is the capital of ${CLOZE_PLACEHOLDER}`)
    expect(clozeFaces(segments, 'paris').question).toBe(`${CLOZE_PLACEHOLDER} is the capital of France`)
  })

  it('trims blank content and keys it case- and spacing-insensitively', () => {
    expect(parsed('x [[  New   York ]] y').blanks).toEqual([{ key: 'new york', answer: 'New   York' }])
  })

  it('treats single brackets as ordinary text', () => {
    expect(parsed('see [1] and [[answer]]').blanks.map((blank) => blank.answer)).toEqual(['answer'])
  })

  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['no blanks here', 'no-blank'],
    ['single [brackets] only', 'no-blank'],
    ['open [[never closed', 'unclosed'],
    ['closed ]] never opened', 'unopened'],
    ['[[outer [[inner]] ]]', 'nested'],
    ['empty [[ ]] blank', 'empty-blank'],
    ['ok [[a]] then [[broken', 'unclosed'],
    ['[[Tehran]] and [[tehran]]', 'duplicate-blank'],
    ['[[كتاب]] and [[کتاب]]', 'duplicate-blank'],
    [`${'x'.repeat(2001)} [[a]]`, 'too-long'],
  ])('rejects %j (%s)', (text, code) => {
    const result = parseCloze(text)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe(code)
  })
})

describe('planClozeSync', () => {
  const original = parsed('[[Tehran]] is the capital of [[Iran]]').blanks.map((blank) => blank.key)

  it('keeps every card when blanks are reordered or the surrounding text changes', () => {
    const plan = planClozeSync(original, parsed('The capital of [[Iran]] is [[Tehran]].').blanks)
    expect([...plan.kept].sort()).toEqual([...original].sort())
    expect(plan.added).toEqual([])
    expect(plan.removed).toEqual([])
  })

  it('adds only the new blank', () => {
    const plan = planClozeSync(original, parsed('[[Tehran]] is the capital of [[Iran]] in [[Asia]]').blanks)
    expect(plan.added.map((blank) => blank.answer)).toEqual(['Asia'])
    expect(plan.removed).toEqual([])
  })

  it('removes only the deleted blank', () => {
    const plan = planClozeSync(original, parsed('Tehran is the capital of [[Iran]]').blanks)
    expect(plan.removed).toEqual(['tehran'])
    expect(plan.kept).toEqual(['iran'])
  })

  it('treats a changed blank text (typo fix) as remove + add', () => {
    const plan = planClozeSync(original, parsed('[[Tehran]] is the capital of [[Persia]]').blanks)
    expect(plan.removed).toEqual(['iran'])
    expect(plan.added.map((blank) => blank.answer)).toEqual(['Persia'])
  })

  it('keeps the card when only capitalisation changes', () => {
    const plan = planClozeSync(original, parsed('[[TEHRAN]] is the capital of [[Iran]]').blanks)
    expect(plan.added).toEqual([])
    expect(plan.removed).toEqual([])
  })
})

describe('syncClozeCards', () => {
  const note: ClozeNote = { id: 'n1', deckId: 'd1', text: '[[Tehran]] is the capital of [[Iran]]', createdAt: NOW }
  const first = syncClozeCards(note, parsed(note.text).segments, [], NOW, idSource('c'))

  it('creates one box-1 card per blank, due immediately', () => {
    expect(first).toHaveLength(2)
    for (const card of first) {
      expect(card.box).toBe(1)
      expect(card.nextReviewAt).toBe(NOW)
      expect(card.noteId).toBe('n1')
    }
    expect(first.map((card) => card.answer)).toEqual(['Tehran', 'Iran'])
  })

  it('preserves id, box and review time of kept cards after an edit', () => {
    const progressed: ClozeCard[] = first.map((card) =>
      card.blankKey === 'tehran' ? { ...card, box: 4, nextReviewAt: NOW + 5000, lastReviewedAt: NOW } : card,
    )
    const later = NOW + 60_000
    const edited = syncClozeCards(note, parsed('[[TEHRAN]] is a city in [[Asia]]').segments, progressed, later, idSource('x'))
    const tehran = edited.find((card) => card.blankKey === 'tehran')
    expect(tehran).toMatchObject({ id: 'c1', box: 4, nextReviewAt: NOW + 5000, answer: 'TEHRAN' })
    expect(tehran?.question).toBe(`${CLOZE_PLACEHOLDER} is a city in Asia`)
    const asia = edited.find((card) => card.blankKey === 'asia')
    expect(asia).toMatchObject({ id: 'x1', box: 1, nextReviewAt: later })
    expect(edited.some((card) => card.blankKey === 'iran')).toBe(false)
  })
})

describe('unwrapBlank', () => {
  it('turns one blank into plain text', () => {
    const { segments } = parsed('[[Tehran]] is the capital of [[Iran]]')
    expect(unwrapBlank(segments, 'tehran')).toBe('Tehran is the capital of [[Iran]]')
  })

  it('returns null for the last blank', () => {
    expect(unwrapBlank(parsed('capital: [[Tehran]]').segments, 'tehran')).toBeNull()
  })
})

describe('review regressions', () => {
  it('a blank of only ZWNJ or diacritics has no identity and is rejected', () => {
    expect(parseCloze('x [[‌]] y [[b]]')).toEqual({ ok: false, error: { code: 'empty-blank', index: 2 } })
    expect(parseCloze('x [[َ]]').ok).toBe(false)
  })

  it('unwrapping keeps the other blanks exactly as written', () => {
    const text = unwrapBlank(parsed('first item: [[arr[0] ]], size: [[len(arr)]]').segments, 'len(arr)')
    expect(text).toBe('first item: [[arr[0] ]], size: len(arr)')
    expect(parsed(text ?? '').blanks).toEqual([{ key: 'arr[0]', answer: 'arr[0]' }])
  })

  it('a freed answer that would merge with a neighbouring bracket is set off with spaces', () => {
    const text = unwrapBlank(parsed('[[x[]][[y]]').segments, 'x[')
    expect(parsed(text ?? '').blanks).toEqual([{ key: 'y', answer: 'y' }])
    const tail = unwrapBlank(parsed('[[a]] [[b] ]]]').segments, 'a')
    expect(parsed(tail ?? '').blanks.map((blank) => blank.answer)).toEqual(['b]'])
  })
})
