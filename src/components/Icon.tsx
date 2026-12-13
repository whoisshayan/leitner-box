/** A handful of 20×20 line icons for the navigation; decorative, so hidden from screen readers. */
export type IconName = 'decks' | 'study' | 'cards' | 'settings'

const PATHS: Record<IconName, string> = {
  // five compartments of a Leitner box
  decks: 'M2 15h16M3 15V9M7 15V7M11 15V5.5M15 15V4',
  // an index card with a red rule
  study: 'M3 5h14v10H3zM3 8h14M6 11h5',
  // stacked cards with a search lens
  cards: 'M3 4h10M3 8h10M3 12h6M14.5 15.5l2.5 2.5M13 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  settings: 'M4 6h12M4 14h12M8 4v4M12 12v4',
}

export function Icon({ name }: { name: IconName }) {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
