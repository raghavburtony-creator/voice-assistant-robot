// The page, as the voice model may see it. Shell (reads the DOM, only when called: SSR-safe). The shape, the text
// cleaning and the budget are core (page.ts).
//
//   const snapshot = collectPageContext({ maxChars: 3000, maxNodes: 60 })
//   // { path: '/#features', title, headings: ['h1: Features'], landmarks, open, errors: [{ field, message, target }], targets }
//
// Privacy, always (no option turns these off):
//   - nothing under [data-otto-private], or under Otto's own panel (the conversation is the visitor's own words);
//   - no password, hidden or payment (autocomplete="cc-*") field, not even its label or its error;
//   - no typed value from any field, ever: a field is its label and its error text;
//   - no query string, and the hash only when it looks like a route.
// The fields still to fill in are listed only with `includeFields` (fields.ts): label, kind, required, missing.
// Passages are only what the site marked with data-otto-readable (passages.ts), minus all of the above.
// The selected text is left out unless `includeSelection` (it can be anything, and it goes to a third party).

import { findGuideTarget, listGuideTargets } from '../guidance/targets'
import { isElementHidden, isPrivateElement, isSensitiveField, PRIVATE_SELECTOR } from '../guidance/hidden'
import { collectFields, FIELDS, hostTarget } from './fields'
import { collectPassages } from './passages'
import { cleanPageText, fitPageSnapshot, PAGE_TEXT, routeHash, type PageBudget, type PageError, type PageSnapshot, type PageTarget } from './page'

export { isSensitiveField }

export type CollectPageOptions = Partial<PageBudget> & {
  /** Default document. */
  root?: ParentNode
  /** Default false. */
  includeSelection?: boolean
  /** The fields the visitor can fill in, and which required ones are still empty (never a value). Default false. */
  includeFields?: boolean
  /** The page's guidance targets, with role, visibility and state. Default true. */
  includeTargets?: boolean
}

const HEADINGS = 'h1, h2, h3, [role="heading"]'
const LANDMARKS = 'nav, main, aside, header, footer, form[aria-label], form[aria-labelledby], section[aria-label], section[aria-labelledby], '
  + '[role="navigation"], [role="main"], [role="complementary"], [role="search"], [role="region"], [role="form"], [role="banner"], [role="contentinfo"]'
const OPEN = 'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"], [aria-expanded="true"]'

const LANDMARK_ROLE: Record<string, string> = {
  nav: 'navigation', main: 'main', aside: 'complementary', header: 'banner', footer: 'contentinfo', form: 'form', section: 'region',
}

const isPrivate = isPrivateElement

const textOf = (ids: string | null, doc: Document) =>
  (ids ?? '').split(/\s+/).filter(Boolean).map(id => doc.getElementById(id)).filter((e): e is HTMLElement => !!e && !isPrivate(e))
    .map(e => e.textContent ?? '').join(' ')

function nameOf(e: Element, doc: Document): string {
  return cleanPageText(e.getAttribute('aria-label'), 80) || cleanPageText(textOf(e.getAttribute('aria-labelledby'), doc), 80)
}

function fieldLabel(e: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, doc: Document): string {
  const label = nameOf(e, doc) || cleanPageText(e.labels?.[0]?.textContent, PAGE_TEXT.field)
    || cleanPageText(e.getAttribute('placeholder'), PAGE_TEXT.field) || cleanPageText(e.getAttribute('name'), PAGE_TEXT.field)
  return cleanPageText(label, PAGE_TEXT.field) || 'a field'
}

/** Invalid as the visitor would see it: aria-invalid, or :user-invalid (after they touched it or tried to submit). */
function isInvalid(e: Element): boolean {
  if (e.getAttribute('aria-invalid') === 'true') return true
  try { return e.matches(':user-invalid') } catch { return false }
}

const escapeRe = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** `message` with every trace of what the visitor typed in `field` replaced: the whole value, and each word of it. */
export function withoutValue(message: string, field: { value?: unknown }): string {
  const value = typeof field.value === 'string' ? cleanPageText(field.value, 400) : ''
  if (!value || !message) return message
  // The whole value first, then each word of it (an error may quote only part). A part of 3+ characters goes wherever it
  // appears; a shorter one only as a whole word, so "12" goes from "Age 12" but not from "120".
  const parts = [value, ...value.split(/[\s,;]+/).filter(Boolean)]
  let out = message
  for (const part of parts) {
    const re = part.length >= 3 ? new RegExp(escapeRe(part), 'gi')
      : new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(part)}(?![\\p{L}\\p{N}])`, 'giu')
    out = out.replace(re, '(what was entered)')
  }
  return out
}

function collectErrors(root: ParentNode, doc: Document): PageError[] {
  const out: PageError[] = []
  for (const e of root.querySelectorAll(FIELDS)) {
    const field = e as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    if (isPrivate(field) || isSensitiveField(field) || isElementHidden(field) || !isInvalid(field)) continue
    // Error text can quote what was typed (Chrome's own: "'ada' is missing an '@'"), so the value is taken out of it.
    const raw = cleanPageText(textOf(field.getAttribute('aria-errormessage'), doc), 400)
      || cleanPageText(field.validationMessage, 400)
      || cleanPageText(textOf(field.getAttribute('aria-describedby'), doc), 400)
    const message = cleanPageText(withoutValue(raw, field), PAGE_TEXT.message) || 'Not valid.'
    const target = hostTarget(field)
    out.push(target ? { field: fieldLabel(field, doc), message, target } : { field: fieldLabel(field, doc), message })
  }
  return out
}

function collectHeadings(root: ParentNode): string[] {
  const out: string[] = []
  for (const e of root.querySelectorAll(HEADINGS)) {
    if (isPrivate(e) || isElementHidden(e) || e.closest('[aria-hidden="true"]')) continue
    const level = /^H[1-3]$/.test(e.tagName) ? Number(e.tagName[1]) : Number(e.getAttribute('aria-level') ?? 2)
    if (!(level >= 1 && level <= 3)) continue
    const text = cleanPageText(e.textContent, PAGE_TEXT.heading)
    if (text) out.push(`h${level}: ${text}`)
  }
  return out
}

function collectLandmarks(root: ParentNode, doc: Document): string[] {
  const out: string[] = []
  for (const e of root.querySelectorAll(LANDMARKS)) {
    if (isPrivate(e) || isElementHidden(e)) continue
    const role = e.getAttribute('role') ?? LANDMARK_ROLE[e.tagName.toLowerCase()] ?? e.tagName.toLowerCase()
    const name = nameOf(e, doc)
    // Unnamed regions and forms are not landmarks; an unnamed main, nav, header or footer still is.
    if (!name && (role === 'region' || role === 'form')) continue
    out.push(cleanPageText(name ? `${role}: ${name}` : role, PAGE_TEXT.landmark))
  }
  return [...new Set(out)]
}

function collectOpen(root: ParentNode, doc: Document): string[] {
  const out: string[] = []
  for (const e of root.querySelectorAll(OPEN)) {
    if (isPrivate(e) || isElementHidden(e)) continue
    if (e.getAttribute('aria-expanded') === 'true') {
      const name = nameOf(e, doc) || cleanPageText(e.textContent, 60)
      if (name) out.push(cleanPageText(`expanded: ${name}`, PAGE_TEXT.open))
      continue
    }
    const name = nameOf(e, doc) || cleanPageText(e.querySelector(HEADINGS)?.textContent, 60)
    out.push(cleanPageText(name ? `dialog: ${name}` : 'dialog', PAGE_TEXT.open))
  }
  return [...new Set(out)]
}

function collectTargets(): PageTarget[] {
  const height = typeof window === 'undefined' ? 0 : window.innerHeight
  const width = typeof window === 'undefined' ? 0 : window.innerWidth
  const out: PageTarget[] = []
  for (const info of listGuideTargets()) {
    if (info.hidden) continue
    const element = findGuideTarget(info.id)?.element
    const r = element?.getBoundingClientRect()
    const visible = !!r && r.bottom > 0 && r.top < height && r.right > 0 && r.left < width
    const role = element ? cleanPageText(element.getAttribute('role') ?? element.tagName.toLowerCase(), 20) : undefined
    const t: PageTarget = { id: info.id, label: info.label, visible }
    if (role) t.role = role
    if (info.disabled) t.disabled = true
    out.push(t)
  }
  return out
}

function collectSelection(doc: Document): string | undefined {
  const selection = doc.getSelection?.()
  if (!selection || selection.isCollapsed) return undefined
  // Inside a private area, or a field (whose text is a value), the selection is the visitor's: never sent.
  const KEEP_OUT = `${FIELDS}, [contenteditable=""], [contenteditable="true"]`
  for (const node of [selection.anchorNode, selection.focusNode]) {
    const e = node instanceof Element ? node : node?.parentElement
    if (e && (isPrivate(e) || e.closest(KEEP_OUT))) return undefined
  }
  // Ends in public text can still span a private area, or a field, in between: then nothing is sent.
  const crossed = doc.querySelectorAll(`${PRIVATE_SELECTOR}, ${KEEP_OUT}`)
  for (let i = 0; i < selection.rangeCount; i++) {
    const range = selection.getRangeAt(i)
    for (const e of crossed) if (range.intersectsNode(e)) return undefined
  }
  return cleanPageText(selection.toString(), PAGE_TEXT.selection) || undefined
}

/** A privacy-filtered, budgeted snapshot of the page for the voice model. */
export function collectPageContext(options: CollectPageOptions = {}): PageSnapshot {
  if (typeof document === 'undefined') return { path: '', title: '', headings: [], landmarks: [], open: [], errors: [] }
  const doc = document
  const root = options.root ?? doc
  const maxChars = options.maxChars ?? 3000
  const snapshot: PageSnapshot = {
    path: cleanPageText(`${location.pathname}${routeHash(location.hash)}`, 120),
    title: cleanPageText(doc.title, PAGE_TEXT.title),
    headings: collectHeadings(root),
    landmarks: collectLandmarks(root, doc),
    open: collectOpen(root, doc),
    errors: collectErrors(root, doc),
  }
  if (options.includeFields) {
    const fields = collectFields(root, doc)
    if (fields.length) snapshot.fields = fields
  }
  const passages = collectPassages(root, doc, maxChars)
  if (passages.length) snapshot.passages = passages
  if (options.includeTargets !== false) snapshot.targets = collectTargets()
  if (options.includeSelection) {
    const selection = collectSelection(doc)
    if (selection) snapshot.selection = selection
  }
  return fitPageSnapshot(snapshot, { maxChars, maxNodes: options.maxNodes ?? 60 })
}

/**
 * Keeps a snapshot fresh while it matters: one now, then one after the visitor's activity settles (clicks, focus, typing,
 * submits, invalid fields, dialogs, scrolling). While the page scrolls it waits for the scrolling to stop (at most
 * 4 x `debounceMs`), so a long scroll past marked passages is one snapshot, not one per screen. Returns a stop function that removes every listener and timer.
 */
export function watchPageContext(onSnapshot: (snapshot: PageSnapshot) => void, options: () => CollectPageOptions, debounceMs = 600): () => void {
  if (typeof document === 'undefined') return () => {}
  let timer: ReturnType<typeof setTimeout> | undefined
  let scrollingSince: number | undefined // set only while nothing but scrolling asked for the waiting snapshot
  const publish = () => { timer = scrollingSince = undefined; onSnapshot(collectPageContext(options())) }
  const soon = (event: Event) => {
    if (event.type !== 'scroll') { scrollingSince = undefined; timer ??= setTimeout(publish, debounceMs); return }
    if (timer === undefined) scrollingSince = Date.now()
    else if (scrollingSince === undefined || Date.now() - scrollingSince >= 3 * debounceMs) return
    clearTimeout(timer)
    timer = setTimeout(publish, debounceMs)
  }
  const EVENTS = ['click', 'focusin', 'input', 'change', 'submit', 'invalid', 'toggle', 'scroll', 'hashchange'] as const
  for (const type of EVENTS) (type === 'hashchange' ? window : document).addEventListener(type, soon, { capture: true, passive: true })
  publish()
  return () => {
    clearTimeout(timer)
    for (const type of EVENTS) (type === 'hashchange' ? window : document).removeEventListener(type, soon, { capture: true })
  }
}
