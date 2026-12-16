// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { findSection, isLeadFresh, LEAD_TTL_MS, parseLead, sectionAbsence, sectionTargetId } from './lead'
import { registerGuideTarget } from './targets'
import { toAssistantAction } from '../messages'
import { describeAction } from '../session/wording'
import { isPage, PAGES, siteSection, sitePath, COMMANDS } from '../../otto.config'
import site from '../../site.json'

// happy-dom has no layout: give every element a box so nothing counts as hidden, except what a test hides itself.
const proto = Element.prototype as Element & { checkVisibility?: () => boolean }
proto.checkVisibility = function (this: Element) { return !this.closest('[hidden], [style*="display: none"]') }

afterEach(() => { document.body.innerHTML = '' })

describe('the site map in the web kit', () => {
  it('pages and commands come from site.json, in order', () => {
    expect(PAGES.map(p => p.id)).toEqual(Object.keys(site.pages))
    expect(COMMANDS).toEqual(site.commands.map(c => c.id))
    expect(isPage('about')).toBe(true)
    expect(isPage('toString')).toBe(false) // an inherited name is not a page
    expect(sitePath('about')).toBe('#about')
    expect(sitePath('nowhere')).toBeNull()
  })

  it('a section is found only under its own page', () => {
    expect(siteSection('about', 'privacy')?.label).toBe('the privacy note')
    expect(siteSection('features', 'privacy')).toBeNull()
    expect(siteSection('about', 'constructor')).toBeNull()
  })
})

describe('lead actions (the browser\'s own check)', () => {
  it('accepts a known page, and a known section of that page', () => {
    expect(toAssistantAction({ action: 'lead', page: 'about' })).toEqual({ action: 'lead', page: 'about' })
    expect(toAssistantAction({ action: 'lead', page: 'about', section: 'privacy' })).toEqual({ action: 'lead', page: 'about', section: 'privacy' })
  })

  it('refuses an unknown page, a section of another page, and anything that is not an id', () => {
    expect(toAssistantAction({ action: 'lead', page: 'admin' })).toBeNull()
    expect(toAssistantAction({ action: 'lead', page: 'features', section: 'privacy' })).toBeNull()
    expect(toAssistantAction({ action: 'lead', page: 'about', section: 42 })).toBeNull()
    expect(toAssistantAction({ action: 'lead', page: '/about#privacy' })).toBeNull()
  })

  it('the panel says where Otto took the visitor, and the undo goes back to the page they were on', () => {
    expect(describeAction({ action: 'lead', page: 'about', section: 'privacy' }, 'home'))
      .toEqual({ label: 'Took you to the privacy note, on About', inverse: { action: 'navigate', page: 'home' } })
    expect(describeAction({ action: 'lead', page: 'about' }, 'about')).toEqual({ label: 'Opened About', inverse: null })
  })
})

describe('a waiting lead', () => {
  it('parses only ids and a time', () => {
    expect(parseLead('{"page":"about","section":"privacy","at":5}')).toEqual({ page: 'about', section: 'privacy', at: 5 })
    expect(parseLead('{"page":"about","at":5}')).toEqual({ page: 'about', at: 5 })
    expect(parseLead('{"page":"/about","at":5}')).toBeNull()
    expect(parseLead('{"page":"about","section":"a b","at":5}')).toBeNull()
    expect(parseLead('{"page":"about"}')).toBeNull()
    expect(parseLead('not json')).toBeNull()
    expect(parseLead(null)).toBeNull()
  })

  it('expires, and a lead from the future is not fresh', () => {
    const lead = { page: 'about', at: 1_000 }
    expect(isLeadFresh(lead, 1_000 + LEAD_TTL_MS)).toBe(true)
    expect(isLeadFresh(lead, 1_001 + LEAD_TTL_MS)).toBe(false)
    expect(isLeadFresh(lead, 999)).toBe(false)
  })

  it('is shown under "<page>.<section>"', () => {
    expect(sectionTargetId('about', 'privacy')).toBe('about.privacy')
  })
})

describe('findSection', () => {
  it('finds by anchor first, then target, then selector', () => {
    document.body.innerHTML = '<p id="privacy">A</p><button data-otto-target="go">B</button><div class="x">C</div>'
    expect(findSection({ label: 'a', anchor: 'privacy', target: 'go' })?.textContent).toBe('A')
    expect(findSection({ label: 'a', anchor: 'missing', target: 'go' })?.textContent).toBe('B')
    expect(findSection({ label: 'a', anchor: 'missing', selector: '.x' })?.textContent).toBe('C')
  })

  it('uses a target registered in code', () => {
    document.body.innerHTML = '<span class="here">D</span>'
    const off = registerGuideTarget('coded', '.here')
    expect(findSection({ label: 'a', target: 'coded' })?.textContent).toBe('D')
    off()
  })

  it('finds nothing that is missing, hidden or private, and a bad selector finds nothing', () => {
    document.body.innerHTML = '<p id="gone" hidden>A</p><div data-otto-private><p id="secret">B</p></div>'
    expect(findSection({ label: 'a', anchor: 'nope' })).toBeNull()
    expect(findSection({ label: 'a', anchor: 'gone' })).toBeNull()
    expect(findSection({ label: 'a', anchor: 'secret' })).toBeNull()
    expect(findSection({ label: 'a', selector: '[[' })).toBeNull()
  })

  it('tells a hidden section (Otto can say how to reveal it) from a missing one; a private one counts as missing', () => {
    document.body.innerHTML = '<p id="gone" hidden>A</p><div data-otto-private><p id="secret">B</p></div>'
    expect(sectionAbsence({ label: 'a', anchor: 'gone' })).toBe('hidden')
    expect(sectionAbsence({ label: 'a', anchor: 'nope' })).toBe('missing')
    expect(sectionAbsence({ label: 'a', anchor: 'secret' })).toBe('missing')
  })
})
