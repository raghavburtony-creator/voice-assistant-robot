// The passages the site marked for reading aloud, for "read this to me" and "what does this bit say?". Shell (reads the
// DOM, only when called: SSR-safe). The markup is the opt-in; nothing else on the page is read as text:
//
//   <article data-otto-readable="Delivery times">...</article>   (the value is optional: what to call it)
//
// Inside one, everything readable.ts leaves out stays out (private, hidden, sensitive, controls, editable regions), and so
// does anything under data-otto-readable="false". Passages on screen are sent, in reading order; when none is, the nearest
// one. A passage too long to send whole starts at the first part on screen, so scrolling on moves through it.

import { isElementUnseen, isPrivateElement, isSensitiveField } from '../guidance/hidden'
import { FIELDS, typedIn } from './fields'
import { cleanPageText, cutText, PAGE_TEXT, PASSAGE_SHARE, type PagePassage } from './page'
import { isBlock, isLeftOut, siteText, walkSiteText, withoutQuotes } from './readable'

const ATTR = 'data-otto-readable'
/** Around this many characters a paragraph is split between sentences, so scrolling can move through a very long one. */
const PART = 400
const SENTENCE_END = /[.!?\u2026\u0964]["'\u201d\u2019)]*\s+$|[\u3002\uff01\uff1f]$/

type Box = { top: number; bottom: number; left: number; right: number }
const meets = (a: Box, b: Box) => a.bottom > b.top + 1 && a.top < b.bottom - 1 && a.right > b.left && a.left < b.right

/** The part of the window `e` can show through: the window, less what each scrolling box around it (or it itself) cuts off. */
function windowOn(e: Element): Box {
  const box = { top: 0, left: 0, bottom: window.innerHeight, right: window.innerWidth }
  for (let up: Element | null = e; up && up !== document.body && up !== document.documentElement; up = up.parentElement) {
    if (!/auto|scroll|hidden|clip/.test(getComputedStyle(up).overflowY)) continue
    const r = up.getBoundingClientRect()
    box.top = Math.max(box.top, r.top); box.bottom = Math.min(box.bottom, r.bottom)
    box.left = Math.max(box.left, r.left); box.right = Math.min(box.right, r.right)
  }
  return box
}

type Part = { text: string; range: Range; /** What stands before it: a new line, or a space inside a split paragraph. */ joint: string }

function partsOf(root: Element, doc: Document, skip: (e: Element) => boolean): Part[] {
  const parts: Part[] = []
  let raw = ''
  let range: Range | null = null
  let joint = '\n'
  const flush = (next: string) => {
    const text = cleanPageText(raw, raw.length)
    if (text && range) { parts.push({ text, range, joint }); joint = next }
    else if (next === '\n') joint = next
    raw = ''; range = null
  }
  const add = (node: Text, from: number, to: number) => {
    const piece = node.data.slice(from, to)
    if (!range && piece.trim()) { range = doc.createRange(); range.setStart(node, from) }
    range?.setEnd(node, to)
    raw += piece
  }
  const line = (e: Element) => { if (isBlock(e)) flush('\n') }
  walkSiteText(root, {
    skip,
    text: node => {
      // Each run up to a sentence's end; a long paragraph is split at one of them.
      for (const m of node.data.matchAll(/[\s\S]+?(?:[.!?\u2026\u0964]["'\u201d\u2019)]*\s+|[\u3002\uff01\uff1f]|$)/g)) {
        if (raw.length >= PART && SENTENCE_END.test(raw.slice(-8))) flush(/\s$/.test(raw) ? ' ' : '')
        add(node, m.index, m.index + m[0].length)
      }
    },
    enter: e => { line(e); if (/^T[DH]$/.test(e.tagName) && raw.trim()) raw = `${raw.trimEnd()}, ` },
    leave: line,
  })
  flush('\n')
  return parts
}

/** What fields on the page say about themselves inside a passage: a sensitive field's text goes, a typed value quoted in one goes. */
function fieldText(doc: Document) {
  const out = new Set<Element>()
  const quoted: { element: Element; quotes: string[] }[] = []
  for (const e of doc.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(FIELDS)) {
    const ids = ['aria-labelledby', 'aria-describedby', 'aria-errormessage'].flatMap(a => (e.getAttribute(a) ?? '').split(/\s+/))
    const about = [...ids.map(id => id ? doc.getElementById(id) : null), ...(e.labels ?? [])].filter(found => found !== null)
    if (isSensitiveField(e)) about.forEach(found => out.add(found))
    else if (!(e instanceof HTMLSelectElement) && e.type !== 'checkbox' && e.type !== 'radio') {
      const quotes = typedIn(e).filter(Boolean)
      if (quotes.length) about.forEach(element => quoted.push({ element, quotes }))
    }
  }
  return { out, quoted }
}

export function collectPassages(root: ParentNode, doc: Document, maxChars: number): PagePassage[] {
  const marked = [...root.querySelectorAll(`[${ATTR}]`)].filter(e => {
    const around = e.parentElement?.closest(`[${ATTR}]`)
    return e.getAttribute(ATTR) !== 'false' && (!around || around.getAttribute(ATTR) === 'false') && !isLeftOut(e) && !isElementUnseen(e)
  })
  if (!marked.length) return []
  const { out, quoted } = fieldText(doc)
  const skip = (e: Element) => out.has(e) || e.getAttribute(ATTR) === 'false'
  const cap = Math.floor(maxChars * PASSAGE_SHARE.one)

  const read = (e: Element, visible: boolean): PagePassage | null => {
    if ([...out].some(o => o.contains(e))) return null
    const parts = partsOf(e, doc, skip)
    if (!parts.length) return null
    for (const part of parts) {
      for (const { element, quotes } of quoted) if (part.range.intersectsNode(element)) part.text = withoutQuotes(part.text, quotes)
    }
    const from = (start: number) => parts.slice(start).map((p, i) => (i ? p.joint : '') + p.text).join('')
    let start = 0
    let whole = from(0)
    if (whole.length > cap && visible) {
      const view = windowOn(e)
      start = Math.max(0, parts.findIndex(p => meets(p.range.getBoundingClientRect(), view)))
      whole = from(start)
    }
    const text = cutText(whole, cap)
    const value = e.getAttribute(ATTR)
    const label = cleanPageText(value === 'true' ? '' : value, PAGE_TEXT.passage) || cleanPageText(e.getAttribute('aria-label'), PAGE_TEXT.passage)
      || cleanPageText((e.getAttribute('aria-labelledby') ?? '').split(/\s+/).map(id => id ? doc.getElementById(id) : null)
        .map(found => found && !isPrivateElement(found) ? siteText(found) : '').join(' '), PAGE_TEXT.passage)
    return { ...(label ? { label } : {}), text, visible, ...(start > 0 ? { earlier: true as const } : {}), ...(text.length < whole.length ? { cut: true as const } : {}) }
  }

  const shown = marked.filter(e => meets(e.getBoundingClientRect(), windowOn(e))).map(e => read(e, true)).filter(p => p !== null)
  if (shown.length) return shown
  // None on screen: the next one down, else the last one scrolled past.
  const below = marked.filter(e => e.getBoundingClientRect().top >= window.innerHeight)
  for (const e of [...below, ...marked.filter(m => !below.includes(m)).reverse()]) {
    const passage = read(e, false)
    if (passage) return [passage]
  }
  return []
}
