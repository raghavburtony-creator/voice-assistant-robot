// Finds the page's own links, buttons and landmarks, so Otto can point at them on a site that has tagged nothing. Shell
// (reads the DOM and layout). Off by default; it writes nothing to the page, and never clicks, focuses or follows anything.
//
//   const off = discoverGuideControls({ max: 60 })   // listGuideTargets() now ends with what was found; off() takes it away
//
// What is found is offered after every registered and tagged target, so the host's own words win and are the last to go
// when the list is cut to its budget. The model is told { id, label, description: 'button' } and nothing else.
//
// Never read, with no option to change it (D-17): [data-otto-private], Otto's own interface, anything hidden, aria-hidden
// or inert, form fields, editable text and typed values. A link's address is compared here and never reported.
//
// Ids are opaque ("auto-x7q2-1f": a word for this page load, then a count), so page text never travels in one, and an id
// from before a reload can't fit something else after it. An id belongs to one element while that element stays the same
// control. When a page reuses the element for another control (a recycled row), it gets a new id and the old one is dead.

import { cleanPageText } from '../awareness/page'
import { isElementHidden, PRIVATE_SELECTOR } from './hidden'
import { guideTargetsChanged, setGuideTargetSource, type GuideTargetSource, type RealTarget } from './targets'

/** The most controls that can be offered, whatever the option says. */
export const MAX_DISCOVERED = 100
export const DEFAULT_DISCOVERED = 60
/** Only the first this many links, buttons and landmarks of a page are looked at. */
const MAX_SCANNED = 5000
const LABEL = 60
const TARGET = 'data-otto-target'

/** Otto's own interface (his shadow root is out of reach already). His ring is restyled every frame while it is up. */
const OTTO_UI = 'otto-mascot, .voice-assistant, .otto-notices, .otto-stage, .otto-open, [data-otto-spotlight]'
const EDITABLE = '[contenteditable]:not([contenteditable="false"])'
const FIELDS = 'input, select, textarea'
const OUT = `${PRIVATE_SELECTOR}, ${OTTO_UI}, [aria-hidden="true"], [inert], ${EDITABLE}`
const NO_TEXT = `${OUT}, ${FIELDS}, option, datalist, script, style, noscript, template`

const BUTTON_INPUT = 'input[type="button"], input[type="submit"], input[type="reset"], input[type="image"]'
const CONTROLS = `a[href], button, summary, ${BUTTON_INPUT}, [role="button"], [role="link"], [role="tab"], [role="menuitem"], `
  + '[role="menuitemcheckbox"], [role="menuitemradio"]'
const REGIONS = ['main', 'nav', 'aside', 'header', 'footer', 'section', 'form', '[role="main"]', '[role="navigation"]', '[role="complementary"]',
  '[role="banner"]', '[role="contentinfo"]', '[role="region"]', '[role="search"]', '[role="form"]']
const LANDMARKS = REGIONS.map(r => `${r}[aria-label], ${r}[aria-labelledby]`).join(', ')
const AREAS = 'main, nav, aside, header, footer, dialog, [role="main"], [role="navigation"], [role="complementary"], [role="banner"], [role="contentinfo"], [role="dialog"]'
const HEADINGS = 'h1, h2, h3, h4, h5, h6, legend, [role="heading"]'

/** What a control is called to the model (its description), by role, else by tag. */
const KINDS: Record<string, string> = {
  a: 'link', link: 'link', button: 'button', summary: 'button', input: 'button', tab: 'tab',
  menuitem: 'menu item', menuitemcheckbox: 'menu item', menuitemradio: 'menu item',
}
const AREA_NAMES: Record<string, string> = {
  nav: 'navigation', navigation: 'navigation', aside: 'sidebar', complementary: 'sidebar', header: 'header', banner: 'header',
  footer: 'footer', contentinfo: 'footer', dialog: 'dialog', main: 'main part', section: 'section', region: 'section', form: 'form', search: 'search',
}
const INLINE = new Set(['a', 'abbr', 'b', 'bdi', 'code', 'em', 'font', 'i', 'kbd', 'mark', 's', 'small', 'span', 'strong', 'sub', 'sup', 'u'])

const tagOf = (e: Element) => e.tagName.toLowerCase()
const roleOf = (e: Element) => e.getAttribute('role') ?? tagOf(e)

// A web address in a text: its scheme and login, its host, and the rest.
const ADDRESS = /(?:\b[a-z][a-z0-9+.-]*:\/\/(?:[^\s/?#@]*@)?|\b(?=www\.))([^\s/?#]*)\S*/gi
/** Page text as a name: a web address keeps only its host (its query can hold a token), and a name with no letter or digit is none. */
function tidy(text: string | null | undefined, max = LABEL): string {
  const plain = cleanPageText((text ?? '').slice(0, 2000).replace(ADDRESS, '$1'), max)
  return /[\p{L}\p{N}]/u.test(plain) ? plain : ''
}

/** The words in an element, without what a name must never hold. `unseen`: read it although it is not drawn (an aria-labelledby reference may be). */
function textOf(e: Element, unseen = false): string {
  let out = ''
  for (const node of e.childNodes) {
    if (out.length > 400) break
    if (node.nodeType === 3) { out += (node as Text).data; continue }
    if (node.nodeType !== 1) continue
    const child = node as Element
    const tag = tagOf(child)
    if (child.matches(NO_TEXT) || (!unseen && tag !== 'title' && isElementHidden(child))) continue
    const own = tag === 'img' ? child.getAttribute('alt') ?? '' : cleanPageText(child.getAttribute('aria-label'), 200) || textOf(child, unseen)
    out += INLINE.has(tag) ? own : ` ${own} `
  }
  return out
}

const labelledBy = (e: Element) => (e.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean)
  .map(id => e.ownerDocument.getElementById(id)).filter((r): r is HTMLElement => !!r && !r.matches(FIELDS) && !r.closest(`${PRIVATE_SELECTOR}, ${EDITABLE}`))
  .map(r => cleanPageText(r.getAttribute('aria-label'), 200) || textOf(r, isElementHidden(r))).join(' ')

const givenName = (e: Element) => tidy(labelledBy(e)) || tidy(e.getAttribute('aria-label'))

/** A button input's own words: the host's `value` attribute (these types are not typed in), or what the browser writes. */
function inputName(e: Element): string {
  const type = e.getAttribute('type')?.toLowerCase()
  if (type === 'image') return tidy(e.getAttribute('alt'))
  return tidy(e.getAttribute('value')) || (type === 'submit' ? 'Submit' : type === 'reset' ? 'Reset' : '')
}

const nameOf = (e: Element, landmark: boolean) =>
  givenName(e) || (landmark ? '' : (tagOf(e) === 'input' ? inputName(e) : tidy(textOf(e))) || tidy(e.getAttribute('title')))

/** Where a link goes, to compare with; '' for a link that only runs a script. */
function hrefOf(e: Element): string {
  const raw = tagOf(e) === 'a' ? e.getAttribute('href')?.trim() ?? '' : ''
  if (!raw || raw === '#' || /^javascript:/i.test(raw)) return ''
  const { href } = e as HTMLAnchorElement
  return typeof href === 'string' ? href : raw // an SVG link's is an object
}

/** Drawn, see-through ones left out. Off screen is fine: Otto scrolls there. */
function isDrawn(e: Element): boolean {
  if (isElementHidden(e)) return false
  const check = (e as Element & { checkVisibility?: (o: object) => boolean }).checkVisibility
  // Both spellings of each option: the first is what older browsers know.
  return !check || check.call(e, { checkOpacity: true, opacityProperty: true, checkVisibilityCSS: true, visibilityProperty: true })
}

/** Big enough to point at, and somewhere the page can scroll to (not a skip link parked outside the page). */
function isReachable(e: Element, r: DOMRect): boolean {
  if (r.width <= 1 || r.height <= 1) return false
  let left = r.right + window.scrollX <= 0
  let above = r.bottom + window.scrollY <= 0
  // Scrolled past in a box of its own (the page's own scroll is counted already).
  for (let p = e.parentElement; p && (left || above) && p !== document.documentElement; p = p.parentElement) {
    if (p.scrollLeft !== 0) left = false
    if (p.scrollTop > 0) above = false
  }
  return !left && !above
}

type Found = { element: Element; landmark: boolean; kind: string; name: string; href: string; main: boolean; onScreen: boolean; order: number; context?: string }
/** What an id was given to. */
type Given = { id: string; kind: string; name: string; href: string; context?: string }

/** The landmark an element is in. A header or footer inside an article or a section is only part of it. */
function areaOf(e: Element | null): Element | null {
  for (let p = e?.closest(AREAS) ?? null; p; p = p.parentElement?.closest(AREAS) ?? null) {
    if (p.hasAttribute('role') || !['header', 'footer'].includes(tagOf(p)) || !p.parentElement?.closest('article, aside, main, nav, section')) return p
  }
  return null
}

/** The control or landmark as it is now, or null when it must not be offered. */
function read(e: Element, order = 0): Found | null {
  if (e.closest(OUT) || (e.matches(FIELDS) && !e.matches(BUTTON_INPUT)) || !isDrawn(e)) return null
  const r = e.getBoundingClientRect()
  if (!isReachable(e, r)) return null
  const landmark = !e.matches(CONTROLS)
  const name = nameOf(e, landmark)
  if (!name) return null
  const role = roleOf(e)
  const area = areaOf(e)
  return {
    element: e, landmark, name, order,
    kind: landmark ? AREA_NAMES[role] ?? AREA_NAMES[tagOf(e)] ?? 'section' : KINDS[role] ?? KINDS[tagOf(e)] ?? 'button',
    href: hrefOf(e),
    main: !area || !!area.closest('main, dialog, [role="main"], [role="dialog"]'),
    onScreen: r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth,
  }
}

/** Where a control is, in a few words, to tell it from its namesakes: its nearest heading, else the landmark it is in. */
function contextOf(e: Element, name: string, memo: Map<Element, Element[]>): string {
  const area = areaOf(e)
  for (let p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) {
    let headings = memo.get(p)
    if (!headings) memo.set(p, headings = [...p.querySelectorAll(HEADINGS)].filter(h => !h.closest(OUT) && isDrawn(h)))
    // The last heading before it, by halving; without one (a card whose button comes first), the first after it.
    let low = 0
    let high = headings.length
    while (low < high) {
      const mid = (low + high) >> 1
      if (headings[mid].compareDocumentPosition(e) & 4 /* e follows it */) low = mid + 1; else high = mid
    }
    for (const h of [headings[low - 1], headings[low]]) {
      const text = h && !e.contains(h) ? tidy(textOf(h)) : ''
      if (text && nameKey(text) !== nameKey(name)) return text
    }
    const given = p === area || p.matches('section, form, fieldset, [role="region"], [role="group"], [role="search"], [role="form"]') ? givenName(p) : ''
    if (given && nameKey(given) !== nameKey(name)) return given
    if (p === area) return p.matches('main, [role="main"]') ? '' : AREA_NAMES[roleOf(p)] ?? AREA_NAMES[tagOf(p)] ?? ''
  }
  return ''
}

const nameKey = (name: string) => name.toLowerCase()
const wordsOf = (name: string) => name.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w && !/^\p{N}+$/u.test(w))
/** Two names for the same thing: "Cart (2)" and "Cart (3)", "Show more" and "Show less". */
const alike = (a: string, b: string) => {
  const x = wordsOf(a), y = wordsOf(b)
  return x.length || y.length ? x.some(w => y.includes(w)) : a === b
}
/** Whether an element an id was given to has since become another control (pages reuse elements): the id must not follow it. */
const isAnother = (was: Given, now: Found): boolean => was.kind !== now.kind || !alike(was.name, now.name)
  || (was.href !== now.href && wordsOf(was.name).join(' ') !== wordsOf(now.name).join(' '))
  || (was.context !== undefined && now.context !== undefined && was.context !== now.context)

// Kept for the life of the page, so an element has the same id in the next conversation.
const word = Math.random().toString(36).slice(2, 6).padEnd(4, '0')
const given = new WeakMap<Element, Given>()
let count = 0

/** The better of two namesakes: in the main content, then the one already offered, then on screen, then the first. */
const better = (a: Found, b: Found): Found => {
  const score = (f: Found) => (f.main ? 4 : 0) + (given.has(f.element) ? 2 : 0) + (f.onScreen ? 1 : 0)
  return score(b) > score(a) ? b : a
}
/** One of each `key`, the better one, in page order. */
const oneOfEach = (list: Found[], key: (f: Found) => string): Found[] => {
  const best = new Map<string, Found>()
  for (const f of list) { const k = key(f); const other = best.get(k); best.set(k, other ? better(other, f) : f) }
  return [...best.values()]
}
const withContext = (f: Found) => f.context ? `${tidy(f.name, 36)} (${tidy(f.context, 21)})` : f.name

function createSource(max: number): GuideTargetSource {
  // Only what was offered, and is still on the page, is kept here.
  const live = new Map<string, Element>()
  const mine = new Set<string>()
  let omitted = 0

  function find(real: ReadonlyMap<string, RealTarget>): Found[] {
    const found = new Map<Element, Found>()
    const tagged = new Set([...real.values()].map(t => t.element))
    const taken = new Map<string, Element[]>()
    for (const { element, label } of real.values()) taken.set(nameKey(label), [...taken.get(nameKey(label)) ?? [], element])

    const all = document.querySelectorAll(`${CONTROLS}, ${LANDMARKS}`)
    for (let i = 0; i < all.length && i < MAX_SCANNED; i++) {
      const e = all[i]
      const tag = e.getAttribute(TARGET)
      if (tagged.has(e) || (tag !== null && !mine.has(tag))) continue // the host's own words for it win
      const f = read(e, i)
      if (!f) continue
      const namesakes = f.landmark ? undefined : taken.get(nameKey(f.name))
      if (namesakes?.some(t => t.contains(e) || e.contains(t) || (f.href && hrefOf(t) === f.href))) continue
      // One inside another with the same name (a menu item around its link) is one control: the inner one is the closer fit.
      const outer = f.landmark ? null : e.parentElement?.closest(CONTROLS)
      if (outer && found.get(outer) && nameKey(found.get(outer)!.name) === nameKey(f.name)) found.delete(outer)
      found.set(e, f)
    }

    const groups = new Map<string, Found[]>()
    for (const f of found.values()) {
      const key = `${f.landmark ? f.kind : ''}\n${nameKey(f.name)}`
      const group = groups.get(key)
      if (group) group.push(f); else groups.set(key, [f])
    }
    const memo = new Map<Element, Element[]>()
    const out: Found[] = []
    for (const group of groups.values()) {
      const clash = !group[0].landmark && taken.has(nameKey(group[0].name))
      if (group.length === 1 && !clash) { out.push(group[0]); continue }
      // Links with one name to one place are one link. The rest are told apart by where they are; what still looks the same
      // to the visitor would look the same to the model too, so one is offered.
      const apart = oneOfEach(group, f => f.href ? `${f.kind} ${f.href}` : String(f.order))
      if (apart.length === 1 && !clash) { out.push(apart[0]); continue }
      for (const f of apart) f.context = contextOf(f.element, f.name, memo)
      out.push(...oneOfEach(apart, f => `${f.kind} ${nameKey(withContext(f))}`).filter(f => !clash || f.context))
    }
    out.sort((a, b) => a.order - b.order)
    omitted = Math.max(0, out.length - max)
    if (!omitted) return out
    // Too many: what is on screen first, main content before the rest; in page order within each.
    const rank = (f: Found) => (f.onScreen ? 0 : 2) + (f.main ? 0 : 1)
    return out.sort((a, b) => rank(a) - rank(b) || a.order - b.order).slice(0, max)
  }

  const infoOf = (id: string, f: Found) => ({ id, label: withContext(f), description: f.kind })

  return {
    get omitted() { return omitted },
    owns: id => mine.has(id),
    list(real) {
      for (const [id, e] of live) if (!e.isConnected) live.delete(id)
      return find(real).map(f => {
        let now = given.get(f.element)
        if (!now || isAnother(now, f)) {
          if (now) live.delete(now.id)
          let id: string
          do id = `auto-${word}-${(++count).toString(36)}`; while (real.has(id))
          now = { id, kind: f.kind, name: f.name, href: f.href, context: f.context }
        } else {
          now = { ...now, name: f.name, href: f.href, context: f.context ?? now.context }
        }
        given.set(f.element, now)
        mine.add(now.id)
        live.set(now.id, f.element)
        return { element: f.element, info: infoOf(now.id, f) }
      })
    },
    find(id) {
      const element = live.get(id)
      const was = element && given.get(element)
      if (!element?.isConnected || !was || was.id !== id) return null
      const now = read(element)
      if (!now) return null
      if (was.context !== undefined) now.context = contextOf(element, now.name, new Map())
      return isAnother(was, now) ? null : { element, info: infoOf(id, now) }
    },
  }
}

// What can change the list: things drawn, removed, renamed, hidden, made private or switched off. data-otto-guiding, which
// Otto sets on what he shows, is not here.
const WATCHED = [TARGET, 'data-otto-label', 'data-otto-description', 'data-otto-private', 'hidden', 'inert', 'open', 'style', 'class', 'disabled',
  'aria-disabled', 'aria-hidden', 'aria-label', 'aria-labelledby', 'title', 'alt', 'value', 'href', 'role', 'contenteditable']
const SETTLE_MS = 250
/** A page that never stops moving (a carousel) is still looked at this often. */
const LATEST_MS = 2000

/** Calls `onChange` once the page has settled after a change (or, with `scroll`, after a scroll). Otto's own interface doesn't count. */
function watchPage(onChange: () => void, scroll: boolean): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  let since = 0
  const soon = () => {
    const now = Date.now()
    if (timer === undefined) since = now
    clearTimeout(timer)
    timer = setTimeout(() => { timer = undefined; onChange() }, Math.max(0, Math.min(SETTLE_MS, since + LATEST_MS - now)))
  }
  const isPage = (node: Node) => !(node instanceof Element ? node : node.parentElement)?.closest(OTTO_UI)
  const observer = typeof MutationObserver === 'undefined' ? null : new MutationObserver(records => { if (records.some(r => isPage(r.target))) soon() })
  observer?.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: WATCHED })
  if (scroll) document.addEventListener('scroll', soon, { capture: true, passive: true })
  return () => {
    clearTimeout(timer)
    observer?.disconnect()
    document.removeEventListener('scroll', soon, { capture: true })
  }
}

export type DiscoverOptions = {
  /** At most this many are offered (default 60, never more than MAX_DISCOVERED). */
  max?: number
  /** The page changed, so the list may have. Default: tells whoever listens with onGuideTargetsChange. */
  onChange?: () => void
  /** Look again after a scroll too (what is on screen comes first when there are too many). */
  scroll?: boolean
}

/** Offers the page's own links, buttons and landmarks as guide targets until the returned function is called. */
export function discoverGuideControls(options: DiscoverOptions = {}): () => void {
  if (typeof document === 'undefined') return () => {}
  const wanted = Math.floor(Number(options.max ?? DEFAULT_DISCOVERED))
  const max = Number.isFinite(wanted) ? Math.min(MAX_DISCOVERED, Math.max(0, wanted)) : DEFAULT_DISCOVERED
  const stop = watchPage(options.onChange ?? guideTargetsChanged, options.scroll ?? false)
  const off = setGuideTargetSource(createSource(max))
  return () => { stop(); off() }
}
