// Drafts a site map (D-45) by crawling a running site, for the owner to edit: pages from same-site links, sections from
// element ids and data-otto-target marks. It never overwrites a file, and it can't know what visitors will ask, so the
// draft has no keywords and its labels are the page's own words: read it, fix the labels, add keywords, then use it.
//
//   npm run draft:site-map -- --base http://localhost:5173 [--out src/site.draft.json] [--max-pages 30]
//
// How it decides (heuristics, so check the result):
//   - a page is a same-origin link (a path), or a "#name" link when the page has no element with that id (a hash route);
//   - a section is an element with an id (a heading, a section or a block of text) or a data-otto-target, visible, outside
//     the header, nav and footer, and not inside [data-otto-private] or Otto;
//   - an id or target found on every page (a menu, a page heading, a status line) is part of the site's frame, not a
//     section of one page.
// Set PLAYWRIGHT_CHROMIUM to use a Chromium already on the machine.
import { existsSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const PART = /^[A-Za-z0-9][A-Za-z0-9_:-]{0,30}$/
const MAX_PAGES = 50
const MAX_SECTIONS = 20
const FILE_LINK = /\.(pdf|zip|png|jpe?g|gif|svg|webp|mp[34]|docx?|xlsx?|csv|txt|json|xml)$/i

/** A site-map id from any text: lower case, letters, digits and "-", at most 31 characters, starting with a letter or digit. */
export function slug(text, fallback = 'page') {
  const s = String(text).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]+/g, '-').replace(/^[^a-z0-9]+/, '').replace(/-+$/, '').slice(0, 31).replace(/-+$/, '')
  return s && PART.test(s) ? s : fallback
}

/** `wanted`, or `wanted-2`, `wanted-3`... whichever is not in `taken` (which it then joins). */
export function unique(wanted, taken) {
  let id = wanted
  for (let n = 2; taken.has(id); n++) id = `${wanted.slice(0, 31 - String(n).length - 1)}-${n}`
  taken.add(id)
  return id
}

/** The site-map route of a URL on this site: "#name" for a hash route, otherwise the path (no query). */
export function routeOf(url, hashRoute) {
  return hashRoute ? url.hash : (url.pathname || '/')
}

/** A page id for a route: the hash's name, the last path segment, or "home" for the root. */
export function pageIdFor(route) {
  if (route.startsWith('#')) return slug(route.slice(1), 'home')
  const last = route.split('/').filter(Boolean).at(-1)
  return last ? slug(last.replace(/\.html?$/, ''), 'page') : 'home'
}

/** One line of page text: no control characters, single spaces, at most `max` characters. */
export const clean = (text, max) => String(text ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max).trim()

/**
 * The draft from what the crawl saw. `pages` is in crawl order: { route, title, purpose, sections: [{ anchor?, target?,
 * label, description }] }. Pure, so it is tested without a browser.
 */
export function buildDraft(pages, { description } = {}) {
  // What is on every page (two or more pages) is the site's frame: a menu, a heading, a status line, a header button.
  const keyOf = s => (s.anchor ? `#${s.anchor}` : `@${s.target}`)
  const onPages = new Map()
  for (const page of pages) for (const k of new Set(page.sections.map(keyOf))) onPages.set(k, (onPages.get(k) ?? 0) + 1)
  const everywhere = new Set(pages.length > 1 ? [...onPages].filter(([, n]) => n === pages.length).map(([k]) => k) : [])

  const pageIds = new Set()
  const out = {}
  for (const page of pages.slice(0, MAX_PAGES)) {
    const id = unique(pageIdFor(page.route), pageIds)
    const sectionIds = new Set()
    const sections = {}
    for (const s of page.sections) {
      if (Object.keys(sections).length >= MAX_SECTIONS) break
      if (everywhere.has(keyOf(s))) continue
      const anchor = s.anchor && PART.test(s.anchor) ? s.anchor : undefined
      if (!anchor && !s.target) continue
      const label = clean(s.label, 80)
      if (!label) continue
      const sid = unique(slug(anchor ?? s.target, 'section'), sectionIds)
      const description = clean(s.description, 200)
      sections[sid] = { label, ...(description ? { description } : {}), ...(anchor ? { anchor } : { target: s.target }), keywords: [] }
    }
    out[id] = {
      title: clean(page.title, 80) || id,
      path: page.route,
      purpose: clean(page.purpose, 300) || `TODO: say what the ${clean(page.title, 60) || id} page is for.`,
      sections,
    }
  }
  return {
    version: 1,
    site: { description: clean(description, 300) || 'TODO: describe the site in one line (Otto says it is "<name>, <this>").' },
    pages: out,
    faq: [],
    commands: [],
  }
}

// ---- in the browser ----

/** Never read by a drafting script: what the site keeps from Otto (D-17), and Otto himself. */
export const PRIVATE = '[data-otto-private], otto-mascot, .voice-assistant, .otto-notices'

/** What one page shows. Runs inside the page (page.evaluate), so it uses only the DOM and what it is passed. */
function observePage(PRIVATE) {
  const FRAME = 'header, nav, footer, [role="banner"], [role="navigation"], [role="contentinfo"]'
  const text = (e, max) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
  const shown = e => (typeof e.checkVisibility === 'function' ? e.checkVisibility() : e.getClientRects().length > 0)
  const usable = e => shown(e) && !e.closest(PRIVATE)
  const root = document.querySelector('main, [role="main"]') ?? document.body
  const heading = document.querySelector('h1')
  const meta = document.querySelector('meta[name="description"]')?.getAttribute('content')
  const firstText = [...root.querySelectorAll('p')].find(p => usable(p) && text(p, 300).length >= 20)

  const links = []
  for (const a of document.querySelectorAll('a[href]')) {
    if (a.closest(PRIVATE)) continue
    const raw = a.getAttribute('href') ?? ''
    if (/^(mailto|tel|javascript|data):/i.test(raw) || a.hasAttribute('download') || a.target === '_blank') continue
    // "#name" with no element of that id on this page is a route of a hash-routed site, not a jump within the page.
    const hashRoute = raw.startsWith('#') && raw.length > 1 && !document.getElementById(decodeURIComponent(raw.slice(1)))
    links.push({ href: a.href, hashRoute })
  }

  const sections = []
  const seen = new Set()
  const labelOf = e => e.getAttribute('data-otto-label') || e.getAttribute('aria-label')
    || text(/^H[1-6]$/.test(e.tagName) ? e : e.querySelector('h1, h2, h3'), 80) || text(e, 60)
  const descriptionOf = e => e.getAttribute('data-otto-description')
    || (/^H[1-6]$/.test(e.tagName) ? text(e.nextElementSibling, 200) : text(e.querySelector('p') ?? e, 200))
  for (const e of document.querySelectorAll('[id], [data-otto-target]')) {
    if (seen.has(e) || !usable(e)) continue
    const target = e.getAttribute('data-otto-target') || undefined
    const id = e.id || undefined
    if (!target) {
      // An id alone: only content (a heading, a section, or a real block of text), outside the frame, that isn't a control.
      if (e.closest(FRAME) || !root.contains(e) || e === root) continue
      if (/^(INPUT|SELECT|TEXTAREA|BUTTON|SCRIPT|STYLE|SVG|CANVAS|TEMPLATE|LABEL|OPTION)$/i.test(e.tagName)) continue
      if (!(/^(H[1-6]|SECTION|ARTICLE|P|ASIDE|DIV|FIGURE|DETAILS|DL|UL|OL|TABLE|FORM)$/.test(e.tagName)) || text(e, 400).length < 3) continue
      if (/\d{3,}|^:|^r\d|^radix-|^headlessui-|^mui-/.test(id)) continue // generated ids change between builds
    }
    seen.add(e)
    sections.push({ anchor: id, target, label: labelOf(e), description: descriptionOf(e) })
  }
  return { title: text(heading, 80) || document.title, purpose: meta || text(firstText, 300), sections, links, description: meta }
}

/**
 * Crawls a running site from `base` with a Playwright page: every same-site page it can reach by links, up to `maxPages`.
 * Returns the observations for buildDraft. Used by the CLI below and by the e2e test.
 */
export async function crawl(page, base, { maxPages = 30, settleMs = 400 } = {}) {
  const start = new URL(base)
  const queue = [{ url: start, hashRoute: start.hash.length > 1 }]
  const seen = new Set()
  const pages = []
  let description
  while (queue.length && pages.length < Math.min(maxPages, MAX_PAGES)) {
    const { url, hashRoute } = queue.shift()
    const route = routeOf(url, hashRoute) || '/'
    if (seen.has(route)) continue
    seen.add(route)
    try {
      await page.goto(url.href, { waitUntil: 'load' })
    } catch { continue }
    await page.waitForTimeout(settleMs) // a client-rendered route draws after load
    const seenHere = await page.evaluate(observePage, PRIVATE)
    description ??= seenHere.description
    pages.push({ route, title: seenHere.title, purpose: seenHere.purpose, sections: seenHere.sections })
    for (const link of seenHere.links) {
      let next
      try { next = new URL(link.href) } catch { continue }
      if (next.origin !== start.origin || FILE_LINK.test(next.pathname)) continue
      const nextRoute = routeOf(next, link.hashRoute)
      if (!link.hashRoute) next.hash = ''
      next.search = ''
      if (!seen.has(nextRoute)) queue.push({ url: next, hashRoute: link.hashRoute })
    }
  }
  // A hash-routed site often opens on its first route without a hash ("/" and "#home" are one page).
  if (pages.length > 1 && pages[0].route === start.pathname && pages.slice(1).every(p => p.route.startsWith('#'))) pages.shift()
  return { pages, description }
}

// ---- command line ----

/** The value after `--name`, or undefined. */
export const option = (argv, name) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : undefined }

/** True, with a message, when `out` exists: a draft never overwrites a file someone may have edited. */
export function alreadyThere(out) {
  if (!existsSync(out)) return false
  console.error(`${out} already exists: the draft never overwrites a file. Pass another --out, or move that file first.`)
  return true
}

/** Writes a draft; 'wx' refuses a file that appeared since `alreadyThere` looked. */
export const writeDraft = (out, draft) => writeFileSync(out, `${JSON.stringify(draft, null, 2)}\n`, { flag: 'wx' })

/** Playwright's Chromium, or the one PLAYWRIGHT_CHROMIUM names. Loaded here so the pure parts need no browser. */
export async function launch() {
  const { chromium } = await import('@playwright/test')
  return chromium.launch(process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {})
}

async function main(argv) {
  const arg = name => option(argv, name)
  const base = arg('base') ?? process.env.SITE_BASE_URL
  const out = resolve(arg('out') ?? 'src/site.draft.json')
  const maxPages = Number(arg('max-pages') ?? 30)
  if (!base) {
    console.error('Usage: npm run draft:site-map -- --base http://localhost:5173 [--out src/site.draft.json] [--max-pages 30]')
    return 2
  }
  if (alreadyThere(out)) return 2
  const browser = await launch()
  try {
    const page = await browser.newPage()
    const seen = await crawl(page, base, { maxPages })
    if (!seen.pages.length) { console.error(`Nothing could be opened at ${base}.`); return 1 }
    const draft = buildDraft(seen.pages, { description: seen.description })
    // The browser's own check (the server's is the same): Node 22.18 and later run the TypeScript file as it is.
    try {
      const { parseSiteMap } = await import('../src/otto/navigation/siteMap.ts')
      parseSiteMap(draft)
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("Otto's site map is not valid")) { console.error(`The draft is not valid (a bug here): ${error.message}`); return 1 }
      console.warn('(This Node could not load the site map check; run check:site-map on the result.)')
    }
    writeDraft(out, draft)
    for (const [id, p] of Object.entries(draft.pages)) {
      console.log(`  ${id} (${p.path}): ${Object.keys(p.sections).join(', ') || 'no sections'}`)
    }
    console.log(`\nWrote ${out}: ${Object.keys(draft.pages).length} pages.`)
    console.log('Next: fix the labels and purposes (they are the page\'s own words), add keywords in your visitors\' words, add any')
    console.log('commands, then use it as site.json and run: npm run check:site-map -- --base ' + base)
    return 0
  } finally {
    await browser.close()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await main(process.argv.slice(2)))
}
