/**
 * The one answer to "are these two texts the same?" — used for duplicate deck names,
 * cloze blank identity and search, so the three can never disagree.
 *
 * - English letters: case-insensitive
 * - Arabic ي ى ك typed on some keyboards = Persian ی ک
 * - Persian/Arabic-Indic digits = ASCII digits
 * - zero-width non-joiner (نیم‌فاصله) = space, runs of whitespace (incl. NBSP) = one space
 * - Arabic diacritics (اعراب) ignored
 */
const ARABIC_YEH = /[يى]/g
const ARABIC_KAF = /ك/g
const ZERO_WIDTH = /[‌‍]/g
const DIACRITICS = /[ً-ٰٟ]/g
const PERSIAN_DIGITS = /[۰-۹]/g
const ARABIC_DIGITS = /[٠-٩]/g

export function normalizeText(value: string): string {
  return value
    .normalize('NFC')
    .replace(ARABIC_YEH, 'ی')
    .replace(ARABIC_KAF, 'ک')
    .replace(DIACRITICS, '')
    .replace(PERSIAN_DIGITS, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(ARABIC_DIGITS, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(ZERO_WIDTH, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/** True when the text has something other than whitespace. */
export function hasText(value: string): boolean {
  return normalizeText(value) !== ''
}
