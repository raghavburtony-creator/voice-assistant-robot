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

const BLOCK = /^(ADDRESS|ARTICLE|ASIDE|BLOCKQUOTE|BR|DD|DETAILS|DIV|DL|DT|FIELDSET|FIGCAPTION|FIGURE|FOOTER|FORM|H[1-6]|HEADER|HR|LEGEND|LI|MAIN|NAV|OL|P|PRE|SECTION|SUMMARY|TABLE|TR|UL)$/
/** Whether an element starts a new line on the page, by its tag or as the site styles it (a cell doesn't: its row does). */
export function isBlock(e: Element): boolean {
  if (BLOCK.test(e.tagName)) return true
  const display = getComputedStyle(e).display
  return display !== '' && !/^(inline|contents|table-|ruby|none)/.test(display)
}

type Visit = { text: (node: Text) => void; enter?: (e: Element) => void; leave?: (e: Element) => void; skip?: (e: Element) => boolean }
/** Goes through the site's own text under `root` in reading order, leaving out everything this file promises to. */
export function walkSiteText(root: Element, visit: Visit): void {
  for (const node of root.childNodes) {
    if (node instanceof Text) visit.text(node)
    if (!(node instanceof Element) || node.matches(LEFT_OUT) || isSensitiveLabel(node) || visit.skip?.(node) || isElementUnseen(node)) continue
    visit.enter?.(node)
    walkSiteText(node, visit)
    visit.leave?.(node)
  }
}

/** Whether an element has no text of its own to give: private, a control, or a sensitive field's label (or inside one). */
export const isLeftOut = (e: Element): boolean => e.closest(LEFT_OUT) !== null || isSensitiveLabel(e)

/** `root`'s own words in one line, or '' when it is left out. */
export function siteText(root: Element): string {
  if (isLeftOut(root)) return ''
  const parts: string[] = []
  const space = (e: Element) => { if (isBlock(e)) parts.push(' ') }
  walkSiteText(root, { text: node => parts.push(node.data), enter: space, leave: space })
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
