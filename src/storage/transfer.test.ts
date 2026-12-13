import { describe, expect, it } from 'vitest'
import { addBasicCard, addDeck, EMPTY_DATA, saveClozeNote } from '../domain/collection.ts'
import type { AppData, StudySession } from '../domain/types.ts'
import { buildExport, exportFileName, importSizeError, MAX_IMPORT_BYTES, mergeImport, parseImport, replaceWithImport } from './transfer.ts'

const NOW = Date.UTC(2026, 11, 13, 12, 0)
let counter = 0
const newId = () => {
  counter += 1
  return `id${counter}`
}
const ctx = { now: NOW, newId }

function sample(): AppData {
  let data = addDeck(EMPTY_DATA, 'd1', 'Words', NOW)
  data = addBasicCard(data, { id: 'c1', deckId: 'd1', question: 'cat', answer: 'گربه', now: NOW })
  data = saveClozeNote(data, { noteId: 'n1', deckId: 'd1', text: '[[Tehran]] is the capital of [[Iran]]', now: NOW, newIds: ['k1', 'k2'] })
  const session: StudySession = { id: 's1', deckId: 'd1', mode: 'normal', startedAt: NOW, items: [{ cardId: 'c1', answer: null }] }
  return { ...data, session }
}

function exported(data: AppData = sample()): string {
  return JSON.stringify(buildExport(data, NOW))
}

function mustImport(text: string) {
  const result = parseImport(text, ctx)
  if (!result.ok) throw new Error(result.errors.join('\n'))
  return result.collection
}

describe('export → import round trip', () => {
  it('replace mode restores exactly the exported decks, notes and cards and drops the session', () => {
    const data = sample()
    const restored = replaceWithImport(mustImport(exported(data)))
    expect(restored).toEqual({ decks: data.decks, notes: data.notes, cards: data.cards, session: null })
  })

  it('merge mode can re-import your own export: new ids, renamed deck, remapped references', () => {
    const data = sample()
    const merged = mergeImport(data, mustImport(exported(data)), newId)
    expect(merged.decks.map((deck) => deck.name)).toEqual(['Words', 'Words (۲)'])
    expect(merged.cards).toHaveLength(data.cards.length * 2)
    expect(new Set(merged.cards.map((card) => card.id)).size).toBe(merged.cards.length)
    const newDeck = merged.decks[1]
    const newNote = merged.notes[1]
    for (const card of merged.cards.slice(data.cards.length)) {
      expect(card.deckId).toBe(newDeck?.id)
      if (card.kind === 'cloze') expect(card.noteId).toBe(newNote?.id)
    }
    expect(merged.session).toEqual(data.session)
  })

  it('names the file by the local date, also just after midnight and just before it', () => {
    expect(exportFileName(new Date(2026, 11, 13, 12, 0).getTime())).toBe('leitner-box-2026-12-13.json')
    expect(exportFileName(new Date(2026, 0, 5, 0, 30).getTime())).toBe('leitner-box-2026-01-05.json')
    expect(exportFileName(new Date(2026, 0, 5, 23, 30).getTime())).toBe('leitner-box-2026-01-05.json')
  })
})

describe('invalid files are rejected as a whole', () => {
  // a typed export object (JSON.parse would type the fixture as `any`)
  const valid = buildExport(sample(), NOW)

  function withCards(cards: unknown[]): string {
    return JSON.stringify({ ...valid, cards })
  }

  it.each([
    ['not JSON', '{"format": "leitner-box",'],
    ['plain array', '[]'],
    ['other app', JSON.stringify({ format: 'anki', version: 1, decks: [], notes: [], cards: [] })],
    ['newer version', JSON.stringify({ ...valid, version: 2 })],
    ['missing cards list', JSON.stringify({ ...valid, cards: undefined })],
    ['box out of range', withCards([{ ...valid.cards[0], box: 7 }])],
    ['box as string', withCards([{ ...valid.cards[0], box: '2' }])],
    ['card without deck', withCards([{ ...valid.cards[0], deckId: 'ghost' }])],
    ['duplicate card id', withCards([valid.cards[0], valid.cards[0]])],
    ['empty question', withCards([{ ...valid.cards[0], question: ' ' }])],
    ['missing review time', withCards([{ ...valid.cards[0], nextReviewAt: undefined }])],
    ['blank without a card', withCards(valid.cards.slice(0, 2))],
    ['duplicate deck name', JSON.stringify({ ...valid, decks: [...valid.decks, { ...valid.decks[0], id: 'd2', name: 'WORDS' }] })],
    ['broken cloze text', JSON.stringify({ ...valid, notes: [{ ...valid.notes[0], text: 'no blanks' }] })],
  ])('%s', (_label, text) => {
    const result = parseImport(text, ctx)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors.length).toBeGreaterThan(0)
  })

  it('rejects files over the size limit before parsing', () => {
    const result = parseImport(' '.repeat(MAX_IMPORT_BYTES + 1), ctx)
    expect(result.ok).toBe(false)
  })

  it('measures the limit in bytes: a Persian letter is 2 bytes but 1 unit of string length', () => {
    const persian = JSON.stringify({ ...valid, padding: 'ب'.repeat(MAX_IMPORT_BYTES / 2) })
    expect(persian.length).toBeLessThan(MAX_IMPORT_BYTES)
    const result = parseImport(persian, ctx)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors).toEqual([importSizeError(MAX_IMPORT_BYTES + 1)])
  })

  it('lets the page reject a large file by its size before reading it', () => {
    expect(importSizeError(MAX_IMPORT_BYTES)).toBeNull()
    expect(importSizeError(MAX_IMPORT_BYTES + 1)).not.toBeNull()
  })
})
