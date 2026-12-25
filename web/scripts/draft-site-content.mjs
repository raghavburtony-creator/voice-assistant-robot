// Drafts what Otto answers from: the text of the pages in site.json, read from a running site, for a person to review.
// It never overwrites a file, and nothing it writes is used until someone renames it to site.content.json.
//
//   npm run draft:site-content -- --base http://localhost:5173 [--file src/site.json] [--out src/site.content.draft.json]
//
// How it decides (heuristics, so read the result):
//   - a passage is the visible text under one heading, split when it is long, or the text of one section of the site map;
//   - left out: [data-otto-private] and Otto himself, menus, page headers and footers, dialogs, live messages, buttons, and
//     every form control and its value;
//   - a line found on every page (a banner, a slogan) is part of the site's frame, not of one page.
// It opens the pages as a new visitor, so it sees nothing behind a sign-in. Text in a closed panel is not visible, so it is
// not read: add it by hand. Set PLAYWRIGHT_CHROMIUM to use a Chromium already on the machine.
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { alreadyThere, clean, launch, option, PRIVATE, writeDraft } from './draft-site-map.mjs'

// The server's own limits (server/app/voice/site_content.py); a test there checks that these are the same.
export const MAX_PASSAGES = 300
export const MAX_HEADING_CHARS = 120
export const MAX_TEXT_CHARS = 1200
const MAX_FILE_BYTES = 1000 * 1000

/** At most `max` characters, never half of a two-part character (an emoji), which the server would refuse. */
const cut = (text, max) => text.slice(0, max).replace(/[\uD800-\uDBFF]$/, '').trim()
const line = text => clean(String(text ?? '').toWellFormed(), Infinity)

/** `lines` as texts of at most `max` characters: whole lines while they fit, then whole sentences, then words. */
export function chunk(lines, max = MAX_TEXT_CHARS) {
  const out = []
  let now = ''
  const add = (piece, joint) => {
    if (now && now.length + joint.length + piece.length > max) { out.push(now); now = '' }
    now = now ? now + joint + piece : piece
  }
  for (const text of lines) {
    if (text.length <= max) { add(text, '\n'); continue }
    let joint = '\n'
    for (const sentence of text.split(/(?<=[.!?])\s+|(?<=[।。！？])/)) {
      let rest = sentence
      while (rest.length > max) {
        const space = rest.lastIndexOf(' ', max)
        const piece = cut(rest, space > 0 ? space : max)
        add(piece, joint)
        rest = rest.slice(piece.length).trim()
        joint = ' '
      }
      if (rest) add(rest, joint)
      joint = ' '
    }
  }
  if (now) out.push(now)
  return out
}

/**
 * The draft from what the crawl saw: `seen` is [{ page, parts: [{ heading, section?, headingSection?, lines }] }], in the site
 * map's order. Returns the draft and how many passages did not fit. Pure, so it is tested without a browser.
 */
export function buildContentDraft(site, seen) {
  const pages = seen.map(({ page, parts }) => ({ page, parts: parts.map(p => ({ ...p, lines: p.lines.map(line).filter(Boolean) })) }))
  // What every page says (two or more pages) is the site's frame, as in draft-site-map.mjs.
  const onPages = new Map()
  for (const { parts } of pages) for (const l of new Set(parts.flatMap(p => p.lines))) onPages.set(l, (onPages.get(l) ?? 0) + 1)
  const frame = l => pages.length > 1 && onPages.get(l) === pages.length

  const passages = []
  let left = 0
  let bytes = 0
  for (const { page, parts } of pages) {
    const spec = site.pages[page]
    if (!spec) continue
    const told = new Set()
    for (const part of parts) {
      const lines = part.lines.filter(l => !frame(l) && !told.has(l) && told.add(l))
      if (!lines.length) continue
      const section = part.section && spec.sections?.[part.section] ? part.section : undefined
      // A section with no heading of its own (a marked paragraph) is better named by its label than by the page's heading.
      const own = section && part.headingSection !== section ? spec.sections[section].label : part.heading
      const heading = line(own) || line(section && spec.sections[section].label) || line(spec.title) || page
      chunk(lines).forEach((text, i) => {
        const more = i ? ` (part ${i + 1})` : ''
        const passage = { page, ...(section ? { section } : {}), heading: cut(heading, MAX_HEADING_CHARS - more.length) + more, text }
        const size = Buffer.byteLength(JSON.stringify(passage, null, 2)) + 40 // the file's indentation and commas
        if (passages.length >= MAX_PASSAGES || bytes + size > MAX_FILE_BYTES) { left++; return }
        bytes += size
        passages.push(passage)
      })
    }
  }
  return { draft: { version: 1, passages }, left }
}

// ---- in the browser ----

/**
 * The visible text of one page, by heading. Runs inside the page (page.evaluate), so it uses only the DOM and what it is
 * passed. `sections` is the page's part of the site map: where each section is.
 */
function observeContent({ sections, PRIVATE }) {
  const SKIP = `${PRIVATE}, nav, footer, [role="navigation"], [role="banner"], [role="contentinfo"], [role="search"], [aria-hidden="true"], `
    + 'dialog, [role="dialog"], [role="alertdialog"], [role="status"], [role="alert"], [role="log"], [aria-live="polite"], [aria-live="assertive"], '
    + 'script, style, noscript, template, svg, canvas, iframe, object, video, audio, '
    + 'input, textarea, select, datalist, option, output, progress, meter, label, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"]'
  const BUTTON = 'button, [role="button"]'
  const HEADING = 'h1, h2, h3, h4, h5, h6, [role="heading"], summary'
  const root = document.querySelector('main, [role="main"]') ?? document.body
  const shown = e => (typeof e.checkVisibility === 'function' ? e.checkVisibility({ visibilityProperty: true }) : e.getClientRects().length > 0)
  const skipped = e => e.matches(SKIP) || !shown(e) || (e.matches('header') && !e.parentElement?.closest('main, [role="main"], article, section'))

  // Where the site map's sections are, looked for as findSection does: anchor, then target, then selector.
  const places = []
  for (const [id, s] of Object.entries(sections ?? {})) {
    let e = s.anchor ? document.getElementById(s.anchor) : null
    if (!e && s.target) e = document.querySelector(`[data-otto-target="${CSS.escape(s.target)}"]`)
    try { if (!e && s.selector) e = document.querySelector(s.selector) } catch { /* a bad selector finds nothing */ }
    if (e) places.push({ id, e })
  }
  // The innermost section that holds an element.
  const holding = e => places.filter(p => p.e.contains(e)).sort((a, b) => (a.e.contains(b.e) ? 1 : -1))[0]?.id

  const parts = []
  let heading = { text: '', section: undefined }
  let open = [] // the headings we are under, outermost first: a section marked on a heading covers what follows it
  let part
  let buffer = ''
  const flush = e => {
    const text = buffer.replace(/\s+/g, ' ').replace(/(, )+$/, '').trim()
    buffer = ''
    if (!text) return
    const section = holding(e) ?? open.at(-1)?.section
    if (!part || part.section !== section) {
      part = { heading: heading.text, headingSection: heading.section, section, lines: [] }
      parts.push(part)
    }
    part.lines.push(text)
  }
  const plain = e => [...e.childNodes].map(n => (n.nodeType === 3 ? n.data : n.nodeType !== 1 || skipped(n) ? '' : getComputedStyle(n).display === 'inline' ? plain(n) : ` ${plain(n)} `)).join('')
  const read = e => {
    for (const node of e.childNodes) {
      if (node.nodeType === 3) { buffer += node.data; continue }
      if (node.nodeType !== 1 || skipped(node)) continue
      if (node.matches(HEADING)) {
        flush(e)
        const level = Number(node.getAttribute('aria-level') || node.tagName.match(/^H([1-6])$/)?.[1] || 6)
        open = open.filter(h => h.level < level)
        // The section marks the heading itself, something in it, or a container around it.
        const section = holding(node) ?? places.find(p => node.contains(p.e))?.id ?? open.at(-1)?.section
        open.push({ level, section })
        heading = { text: plain(node).replace(/\s+/g, ' ').trim(), section }
        part = undefined
        continue
      }
      if (node.matches(BUTTON)) continue // a control's name, not what the site says
      if (node.tagName === 'BR') { flush(e); continue }
      const display = getComputedStyle(node).display
      if (display === 'inline' || display === 'contents') { read(node); continue }
      if (display === 'table-cell') { read(node); buffer += ', '; continue }
      if (display.startsWith('inline')) { buffer += ' '; read(node); buffer += ' '; continue }
      flush(e)
      read(node)
      flush(node)
    }
  }
  if (!root.closest(PRIVATE)) { read(root); flush(root) }
  return parts
}

/**
 * Opens every page of `site` (a parsed site.json) under `base` with a Playwright page, and returns what buildContentDraft
 * needs, with the pages it could not read and why. Used by the CLI below and by the e2e test.
 */
export async function crawlContent(page, base, site, { settleMs = 400 } = {}) {
  const origin = new URL(base).origin
  const seen = []
  const missed = []
  for (const [id, spec] of Object.entries(site.pages)) {
    const url = new URL(spec.path, base)
    if (url.origin !== origin) { missed.push({ page: id, why: 'it is on another site' }); continue }
    try {
      const response = await page.goto(url.href, { waitUntil: 'load' })
      if (response && response.status() >= 400) { missed.push({ page: id, why: `it answered ${response.status()}` }); continue }
      await page.waitForTimeout(settleMs) // a client-rendered route draws after load
      const at = new URL(page.url())
      // A redirect (to a sign-in page, say) would file another page's words under this one.
      const bare = path => path.replace(/\/+$/, '')
      if (at.origin !== origin || bare(at.pathname) !== bare(url.pathname)) { missed.push({ page: id, why: 'it sent the visitor to another address' }); continue }
      seen.push({ page: id, parts: await page.evaluate(observeContent, { sections: spec.sections ?? {}, PRIVATE }) })
    } catch (error) {
      missed.push({ page: id, why: `it could not be opened (${String(error?.message).split('\n')[0]})` })
    }
  }
  return { seen, missed }
}

// ---- command line ----

async function main(argv) {
  const base = option(argv, 'base') ?? process.env.SITE_BASE_URL
  const file = resolve(option(argv, 'file') ?? resolve(dirname(fileURLToPath(import.meta.url)), '../src/site.json'))
  const out = resolve(option(argv, 'out') ?? 'src/site.content.draft.json')
  if (!base) {
    console.error('Usage: npm run draft:site-content -- --base http://localhost:5173 [--file src/site.json] [--out src/site.content.draft.json]')
    return 2
  }
  if (alreadyThere(out)) return 2
  const site = JSON.parse(readFileSync(file, 'utf8'))
  const browser = await launch()
  try {
    const { seen, missed } = await crawlContent(await browser.newPage(), base, site)
    for (const { page, why } of missed) console.warn(`  ! ${page}: left out, ${why}`)
    const { draft, left } = buildContentDraft(site, seen)
    if (!draft.passages.length) { console.error(`No text was found at ${base}.`); return 1 }
    writeDraft(out, draft)
    for (const id of Object.keys(site.pages)) console.log(`  ${id}: ${draft.passages.filter(p => p.page === id).length} passages`)
    if (left) console.warn(`  ! ${left} more passages did not fit (at most ${MAX_PASSAGES}): keep what visitors ask about.`)
    console.log(`\nWrote ${out}: ${draft.passages.length} passages.`)
    console.log('Next: read every passage. Otto will say these things to visitors. Delete what is out of date, private or changes often')
    console.log('(stock, live status), fix the headings to words visitors use, then save it as site.content.json beside site.json.')
    return 0
  } finally {
    await browser.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await main(process.argv.slice(2)))
}
