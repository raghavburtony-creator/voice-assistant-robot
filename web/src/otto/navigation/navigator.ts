// otto-mascot/navigation (D-46): the browser link of the action chain for <otto-mascot> on any site, React or not.
//
// The voice bridge passes on what the server's tools ask for (onAction), unchecked. This checks each action against the
// site's own site map (loaded at runtime, so the package carries no site of its own) and the page's own targets, then:
//   navigate  -> opens the page (a hash route, or a same-origin location.assign; or your `navigate`)
//   lead      -> opens the page if needed, then Otto points at the section (lead_to, D-45)
//   guide     -> Otto points at a data-otto-target on this page (show_target)
//   command   -> your `onCommand`, only for a command the site map lists
//   card      -> your `onCard`, only a card that passes the check in card.ts; without one the server is told, so Otto says it aloud
// Anything else is dropped. It also tells the server which page the visitor is on and which targets it has, so the
// model's show_target and lead_to have something to choose from.
//
//   const site = await loadSiteMap('/site.json')
//   const navigator = createOttoNavigator({ otto: mascot, site, bridge })
//   const bridge = createGeminiVoiceBridge(mascot, { transport, onAction: a => navigator.handle(a) })

import { findSection, isLeadFresh, LEAD_FIND_MS, LEAD_STORAGE_SUFFIX, parseLead, sectionAbsence, sectionTargetId } from '../guidance/lead'
import { discoverGuideControls } from '../guidance/discover'
import { findGuideTarget, guideTargetsContext, isDiscoveredTarget } from '../guidance/targets'
import { isRuntimeId } from '../runtimeId'
import { pageAt, parseSiteMap, type SiteMap } from './siteMap'
import { checkCard, type OttoCard } from './card'
import { parseProfiles, type Profiles } from '../accessibility/profiles'
import type { Accessibility } from '../accessibility/apply'

/** An action this adapter accepted (after its checks). */
export type NavigatorAction =
  | { action: 'navigate'; page: string }
  | { action: 'lead'; page: string; section?: string }
  | { action: 'guide'; target: string }
  | { action: 'command'; name: string }
  | { action: 'accessibility'; apply: string; optional: string[] }
  | { action: 'accessibility'; clear: string }
  | { action: 'card'; card: OttoCard }

/** What the adapter asks Otto to show: the visitor asked (by voice), and the model is already speaking, so Otto says nothing. */
export type NavigatorShow = { target: string; reason: 'asked'; say: null }
/** The part of Otto the adapter drives: <otto-mascot>, or createOtto()'s controller. */
export type NavigatorTarget = { showTarget(request: NavigatorShow): void }

/** The part of the voice bridge the adapter reports to (createGeminiVoiceBridge's result). */
export type NavigatorReport = {
  setPage(page: string, title?: string): void
  publish(key: string, data: Record<string, unknown> | null, announce?: string): void
}

export type OttoNavigatorOptions = {
  otto: NavigatorTarget
  /** The checked site map: `await loadSiteMap(url)` or `parseSiteMap(json)`. */
  site: SiteMap
  /** Where to report the page and its targets; set it when the bridge exists (`navigator.attach(bridge)`) if it doesn't yet. */
  bridge?: NavigatorReport
  /** Open a page. Default: a hash route sets location.hash; a path goes to location.assign, same origin only. */
  navigate?: (page: string, path: string) => void
  /** The page the visitor is on. Default: the site-map page whose path matches the address (pageAt). */
  currentPage?: () => string | null
  /** Run a command the site map lists. Without it, commands are dropped. */
  onCommand?: (name: string) => void
  /** Show a card (show_card): `createOttoCards(...).show`, or your own. It is checked, plain text: render it as text, never as
   *  HTML or a link. Without it cards are dropped, and the server is told so that Otto answers aloud instead. */
  onCard?: (card: OttoCard) => void
  /** Accessibility profiles (D-47): `createAccessibility({ profiles: await loadAccessibilityProfiles(url), hostTokens:
   *  checkHostTokens(site.accessibilityTokens) })`. Without it, accessibility actions are dropped. */
  accessibility?: Accessibility
  /** Let Otto point at the page's own links, buttons and named landmarks too, not only at data-otto-target (as the React
   *  kit's `discoverControls`). `true`, or `{ max }` for how many are offered (default 60, at most 100). Off by default. */
  discoverControls?: boolean | { max?: number }
  /** Prefix for the tab-storage key of a lead waiting for its page. Default 'otto'. */
  storagePrefix?: string
}

export type OttoNavigator = {
  /** Check one raw action from the bridge, and run it. Returns what was run, or null when it was refused. */
  handle(raw: unknown): NavigatorAction | null
  /** Re-read the page: call it after your own router changes the view (hash and history changes are seen on their own). */
  refresh(): void
  /** Report to this bridge from now on (and send the current page and targets to it). */
  attach(bridge: NavigatorReport): void
  /** Stop listening, and take back the markers this adapter put on the page. */
  dispose(): void
}

/** Fetches and checks the accessibility profiles (web/src/otto/accessibility/profiles.json, served by your site). */
export async function loadAccessibilityProfiles(url: string | URL, init?: RequestInit): Promise<Profiles> {
  const response = await fetch(url, { credentials: 'same-origin', ...init })
  if (!response.ok) throw new Error(`Otto's accessibility profiles could not be loaded from ${String(url)} (${response.status}).`)
  return parseProfiles(await response.json())
}

/** Fetches and checks the site's own site map. Throws with the reason when it can't be used. */
export async function loadSiteMap(url: string | URL, init?: RequestInit): Promise<SiteMap> {
  const response = await fetch(url, { credentials: 'same-origin', ...init })
  if (!response.ok) throw new Error(`Otto's site map could not be loaded from ${String(url)} (${response.status}).`)
  return parseSiteMap(await response.json())
}

/** How long a discovered control carries a data-otto-target for the element to find it by. */
const POINT_MS = 1000

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

export function createOttoNavigator(options: OttoNavigatorOptions): OttoNavigator {
  const { otto, site } = options
  let bridge = options.bridge ?? null
  const key = `${options.storagePrefix ?? 'otto'}:${LEAD_STORAGE_SUFFIX}`
  const current = options.currentPage ?? (() => pageAt(site, { pathname: location.pathname, hash: location.hash }))
  let page: string | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  // data-otto-target attributes this adapter added so the element's guide can find a section; taken back later. Markup,
  // not registerGuideTarget: the adapter and the element are separate bundles with separate registries.
  let markers: { element: Element; attrs: string[] }[] = []

  const read = () => { try { return sessionStorage.getItem(key) } catch { return null } }
  const write = (value: string | null) => {
    try { if (value === null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, value) } catch { /* storage blocked: the lead lives only until the page changes */ }
  }
  const unmark = () => {
    for (const { element, attrs } of markers) attrs.forEach(a => element.removeAttribute(a))
    markers = []
  }
  // A discovered control has no data-otto-target, so it gets one for the moment the element's guide looks it up. Never left
  // there: it would make the control a tagged one.
  let pointing: { element: Element; id: string; timer: ReturnType<typeof setTimeout> } | null = null
  const strip = (id: string) => document.querySelectorAll(`[data-otto-target="${id}"]`).forEach(e => e.removeAttribute('data-otto-target'))
  const unpoint = () => {
    if (!pointing) return
    clearTimeout(pointing.timer)
    if (pointing.element.getAttribute('data-otto-target') === pointing.id) pointing.element.removeAttribute('data-otto-target')
    strip(pointing.id) // and off any copy the page made meanwhile
    pointing = null
  }
  const pointAt = (element: Element, id: string): boolean => {
    unpoint()
    strip(id)
    const own = element.getAttribute('data-otto-target')
    if (own === null) {
      element.setAttribute('data-otto-target', id)
      pointing = { element, id, timer: setTimeout(unpoint, POINT_MS) }
    }
    // The element's guide takes the first match. The host may have tagged this control since, with an id others share.
    const wanted = own ?? id
    if (!isRuntimeId(wanted) || document.querySelector(`[data-otto-target="${wanted}"]`) !== element) { unpoint(); return false }
    otto.showTarget({ target: wanted, reason: 'asked', say: null })
    return true
  }
  const stopLooking = () => { if (timer) clearTimeout(timer); timer = null }

  const open = (target: string, path: string) => {
    if (options.navigate) { options.navigate(target, path); return }
    if (path.startsWith('#')) { location.hash = path; return }
    const url = new URL(path, location.href)
    if (url.origin === location.origin) location.assign(url.href)
  }

  // The targets, capped to the server's context budget as the React kit caps them (over it, the server would refuse the
  // update and clear the list). Sent again only when they change.
  let sentTargets = ''
  const reportTargets = () => {
    if (!bridge) return
    const targets = JSON.stringify(guideTargetsContext())
    if (targets === sentTargets) return
    sentTargets = targets
    bridge.publish('guide_targets', JSON.parse(targets) as Record<string, unknown>)
  }
  const a11y = options.accessibility ?? null
  const reportAccessibility = () => {
    if (!bridge || !a11y) return
    const on = a11y.active()
    bridge.publish('accessibility', on.length ? { active: on.map(a => ({ id: a.id, optional: a.optional })) } : null)
  }
  const offAccessibility = a11y?.onChange(reportAccessibility)
  // Once per bridge: it is about this adapter, not the page. Never sent when cards can be shown, which the server assumes.
  let toldNoCards = false
  const report = () => {
    if (!bridge) return
    if (page) bridge.setPage(page, site.pages[page]?.title)
    if (!options.onCard && !toldNoCards) { toldNoCards = true; bridge.publish('channels', { cards: false }) }
    reportTargets()
    reportAccessibility()
  }
  // A host draws a view after its route changes, and shows or hides parts as the visitor goes: look again then.
  let frame = 0
  let settle: ReturnType<typeof setTimeout> | null = null
  const later = () => {
    if (settle) clearTimeout(settle)
    settle = setTimeout(() => { settle = null; reportTargets() }, 250)
  }
  // Discovery watches the page itself, for more kinds of change, and leaves Otto's own interface out.
  const stopDiscovering = options.discoverControls
    ? discoverGuideControls({ ...(options.discoverControls === true ? {} : { max: options.discoverControls.max }), onChange: () => reportTargets(), scroll: true })
    : null
  const observer = stopDiscovering || typeof MutationObserver === 'undefined' ? null : new MutationObserver(later)
  observer?.observe(document.body, { subtree: true, childList: true, attributes: true,
    attributeFilter: ['data-otto-target', 'data-otto-label', 'data-otto-description', 'hidden', 'style', 'class', 'disabled', 'aria-disabled'] })

  const runLead = () => {
    const lead = parseLead(read())
    if (!lead) return
    if (!isLeadFresh(lead, Date.now())) { write(null); return }
    if (lead.page !== page) return
    write(null)
    const section = lead.section ? site.section(lead.page, lead.section) : null
    if (!lead.section || !section) return
    const started = Date.now()
    const look = () => {
      timer = null
      if (current() !== lead.page) return
      const element = findSection(section)
      if (element) {
        let id = element.getAttribute('data-otto-target')
        if (!id) {
          id = sectionTargetId(lead.page, lead.section!)
          unmark()
          element.setAttribute('data-otto-target', id)
          element.setAttribute('data-otto-label', section.label)
          markers.push({ element, attrs: ['data-otto-target', 'data-otto-label'] })
          report()
        }
        otto.showTarget({ target: id, reason: 'asked', say: null })
      } else if (Date.now() - started < LEAD_FIND_MS) {
        timer = setTimeout(look, 100) // the page may still be drawing it
      } else {
        const hidden = sectionAbsence(section) === 'hidden'
        bridge?.publish('lead', { page: lead.page, section: lead.section, found: false, ...(hidden ? { hidden: true } : {}) },
          hidden ? 'lead_section_hidden' : 'lead_section_missing')
      }
    }
    look()
  }

  const refresh = () => {
    const now = current()
    if (now !== page) { stopLooking(); unmark(); unpoint(); page = now }
    report()
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(reportTargets) // after the host has drawn the view
    runLead()
  }

  const handle = (raw: unknown): NavigatorAction | null => {
    if (!isObject(raw)) return null
    if (raw.action === 'navigate' && site.isPage(raw.page)) {
      open(raw.page, site.path(raw.page)!)
      return { action: 'navigate', page: raw.page }
    }
    if (raw.action === 'lead' && site.isPage(raw.page)) {
      const section = raw.section
      if (section !== undefined && (typeof section !== 'string' || !site.section(raw.page, section))) return null
      write(JSON.stringify({ page: raw.page, ...(section ? { section } : {}), at: Date.now() }))
      if (raw.page === current()) refresh()
      else open(raw.page, site.path(raw.page)!)
      return section ? { action: 'lead', page: raw.page, section } : { action: 'lead', page: raw.page }
    }
    // Only a target this page has (markup is what both bundles can see).
    if (raw.action === 'guide' && isRuntimeId(raw.target)) {
      const found = findGuideTarget(raw.target)
      if (!found) return null
      if (isDiscoveredTarget(raw.target)) return pointAt(found.element, raw.target) ? { action: 'guide', target: raw.target } : null
      otto.showTarget({ target: raw.target, reason: 'asked', say: null })
      return { action: 'guide', target: raw.target }
    }
    // A profile by id only; optional adaptations only by that profile's own ids. The applier checks both again.
    if (raw.action === 'accessibility' && a11y) {
      if (typeof raw.apply === 'string') {
        // No optional list means none, as in the React kit's check (messages.ts).
        const optional = raw.optional === undefined ? [] : Array.isArray(raw.optional) && raw.optional.every(o => typeof o === 'string') ? raw.optional as string[] : null
        if (!optional) return null
        const done = a11y.apply(raw.apply, optional)
        return done.ok ? { action: 'accessibility', apply: raw.apply, optional } : null
      }
      if (typeof raw.clear === 'string') return a11y.clear(raw.clear).ok ? { action: 'accessibility', clear: raw.clear } : null
      return null
    }
    if (raw.action === 'command' && site.isCommand(raw.name) && options.onCommand) {
      options.onCommand(raw.name)
      return { action: 'command', name: raw.name }
    }
    if (raw.action === 'card' && options.onCard) {
      const card = checkCard(raw.card)
      if (!card) return null
      options.onCard(card)
      return { action: 'card', card }
    }
    return null
  }

  window.addEventListener('hashchange', refresh)
  window.addEventListener('popstate', refresh)
  refresh()

  return {
    handle,
    refresh,
    attach(next) { bridge = next; sentTargets = ''; toldNoCards = false; report() },
    dispose() {
      window.removeEventListener('hashchange', refresh)
      window.removeEventListener('popstate', refresh)
      stopLooking()
      unmark()
      unpoint()
      stopDiscovering?.()
      observer?.disconnect()
      offAccessibility?.()
      cancelAnimationFrame(frame)
      if (settle) clearTimeout(settle)
      bridge = null
    },
  }
}
