// Whether an element is drawn at all, and whether it is private or a sensitive field. Shell (reads layout).

/** Not drawn: display: none (itself or an ancestor), or detached. Off screen is not hidden: Otto scrolls to it. */
export function isElementHidden(element: Element): boolean {
  if (!element.isConnected) return true
  const e = element as Element & { checkVisibility?: () => boolean }
  if (typeof e.checkVisibility === 'function') return !e.checkVisibility()
  return typeof element.getClientRects === 'function' && element.getClientRects().length === 0
}

/** Subtrees that never reach the voice model: [data-otto-private], and Otto's own panel and notices (the conversation is the visitor's own words). */
export const PRIVATE_SELECTOR = '[data-otto-private], otto-mascot, .voice-assistant, .otto-notices'

export function isPrivateElement(element: Element): boolean {
  try { return element.closest(PRIVATE_SELECTOR) !== null } catch { return false }
}

/** Fields whose very presence is sensitive: left out whole, label and error too. */
export function isSensitiveField(e: Element): boolean {
  if (!(e instanceof HTMLInputElement || e instanceof HTMLSelectElement || e instanceof HTMLTextAreaElement)) return false
  if (e instanceof HTMLInputElement && (e.type === 'password' || e.type === 'hidden')) return true
  const tokens = (e.getAttribute('autocomplete') ?? '').toLowerCase().split(/\s+/)
  return tokens.some(t => t.startsWith('cc-') || t === 'one-time-code' || t === 'new-password' || t === 'current-password')
}

/** Not there for the visitor: not drawn, `visibility: hidden`, or hidden from screen readers (a decoy field, an icon's text). */
export function isElementUnseen(element: Element): boolean {
  if (isElementHidden(element) || element.closest('[aria-hidden="true"]')) return true
  return getComputedStyle(element).visibility === 'hidden'
}
