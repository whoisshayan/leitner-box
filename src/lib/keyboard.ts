/** Shortcut guards shared by the study screen. Shortcuts use KeyboardEvent.code, so they work on a Persian layout. */

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement
}

/** Space/Enter on a focused button or link must keep its native meaning. */
export function isActivatable(target: EventTarget | null): boolean {
  return target instanceof HTMLButtonElement || target instanceof HTMLAnchorElement
}

/** A modal (e.g. the confirm dialog) is open: the page behind it must not react to keys. */
export function isModalOpen(): boolean {
  return document.querySelector('dialog[open]') !== null
}

/** Events the study shortcuts should ignore entirely. */
export function shouldIgnoreShortcut(event: KeyboardEvent): boolean {
  return event.repeat || event.isComposing || event.altKey || event.metaKey || isTypingTarget(event.target) || isModalOpen()
}
