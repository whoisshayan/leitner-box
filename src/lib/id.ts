/**
 * Unique ids for decks, cards, sessions.
 * crypto.randomUUID only exists in secure contexts (https / localhost); opening the dev server
 * from a phone over plain http on the LAN would crash without the getRandomValues fallback.
 */
export function createId(): string {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
