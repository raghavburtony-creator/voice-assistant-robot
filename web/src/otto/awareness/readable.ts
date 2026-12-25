// The site's own words in part of a page, as text: what a label says, what a passage says. Shell (reads the DOM, only
// when called: SSR-safe).
//
// Privacy, always: nothing private, hidden or sensitive, and nothing from a control or an editable region. A <textarea>'s
// or a <select>'s textContent is what was typed or could be chosen, so plain `textContent` is never used here.

import { isElementUnseen, isSensitiveField, PRIVATE_SELECTOR } from '../guidance/hidden'

/** Never part of what a page says: controls and their computed results, and what isn't prose. */
const NOT_PROSE = 'input, select, textarea, button, output, datalist, option, meter, progress, script, style, noscript, template, '
  + 'svg, canvas, iframe, object, video, audio, [role="textbox"], [role="searchbox"], [role="combobox"], [role="listbox"], '
  + '[role="spinbutton"], [role="slider"], [contenteditable]:not([contenteditable="false"])'
const LEFT_OUT = `${PRIVATE_SELECTOR}, ${NOT_PROSE}`

const isSensitiveLabel = (e: Element) => e instanceof HTMLLabelElement && !!e.control && isSensitiveField(e.control)

/** Calls `text` for each piece of the site's own text under `root`, in reading order, and `enter`/`leave` around each element. */
export function walkSiteText(root: Element, text: (node: Text) => void, enter?: (e: Element) => void, leave?: (e: Element) => void): void {
  for (const node of root.childNodes) {
    if (node instanceof Text) text(node)
    if (!(node instanceof Element) || node.matches(LEFT_OUT) || isSensitiveLabel(node) || isElementUnseen(node)) continue
    enter?.(node)
    walkSiteText(node, text, enter, leave)
    leave?.(node)
  }
}

/** `root`'s own words in one line, or '' when it is private, a control or a sensitive field's label. */
export function siteText(root: Element): string {
  if (root.closest(LEFT_OUT) || isSensitiveLabel(root)) return ''
  const parts: string[] = []
  walkSiteText(root, node => parts.push(node.data), () => parts.push(' '), () => parts.push(' '))
  return parts.join('').replace(/\s+/g, ' ').trim()
}

const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** `text` with each of `quotes` taken out where it stands as whole words, longest first. "…" says nothing about why. */
export function withoutQuotes(text: string, quotes: readonly string[]): string {
  let out = text
  for (const quote of [...quotes].sort((a, b) => b.length - a.length)) {
    const words = quote.replace(/\s+/g, ' ').trim()
    if (words) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(words)}(?![\\p{L}\\p{N}])`, 'giu'), '…')
  }
  return out
}
