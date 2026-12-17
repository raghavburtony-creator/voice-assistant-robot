import { describe, expect, it } from 'vitest'
import { parseSiteMap } from './siteMap'
// The crawler's pure part (web/scripts/draft-site-map.mjs): what it makes of what it saw, without a browser.
import { buildDraft, pageIdFor, routeOf, slug, unique } from '../../../scripts/draft-site-map.mjs'

type Seen = { anchor?: string; target?: string; label: string; description?: string }
const page = (route: string, sections: Seen[], extra: Record<string, string> = {}) => ({ route, title: extra.title ?? route, purpose: extra.purpose ?? '', sections })

describe('ids', () => {
  it('slugs anything into a site-map id', () => {
    expect(slug('Pricing & Plans')).toBe('pricing-plans')
    expect(slug('Café Menü')).toBe('cafe-menu')
    expect(slug('--Hello--')).toBe('hello')
    expect(slug('a.b.c')).toBe('a-b-c') // no dots: "page.section" must split back
    expect(slug('x'.repeat(50))).toHaveLength(31)
    expect(slug('!!!', 'page')).toBe('page')
  })

  it('makes ids unique', () => {
    const taken = new Set<string>()
    expect([unique('docs', taken), unique('docs', taken), unique('docs', taken)]).toEqual(['docs', 'docs-2', 'docs-3'])
  })

  it('names a page by its route', () => {
    expect(pageIdFor('#about')).toBe('about')
    expect(pageIdFor('/')).toBe('home')
    expect(pageIdFor('/docs/getting-started/')).toBe('getting-started')
    expect(pageIdFor('/about.html')).toBe('about')
    expect(routeOf(new URL('https://x.test/a/b?q=1#c'), false)).toBe('/a/b')
    expect(routeOf(new URL('https://x.test/#pricing'), true)).toBe('#pricing')
  })
})

describe('buildDraft', () => {
  it('keeps what is special to one page and drops what is on every page (the site\'s frame)', () => {
    const nav = { target: 'nav', label: 'the menu' }
    const status = { anchor: 'status', label: 'Not connected.' }
    const draft = buildDraft([
      page('#home', [nav, status]),
      page('#features', [nav, status, { target: 'show-message', label: 'the Show a message button', description: 'Shows one.' }]),
      page('#about', [nav, status, { anchor: 'privacy', label: 'the privacy note' }]),
    ], { description: 'a demo' })
    expect(Object.keys(draft.pages)).toEqual(['home', 'features', 'about'])
    expect(draft.pages.home.sections).toEqual({})
    expect(draft.pages.features.sections).toEqual({ 'show-message': { label: 'the Show a message button', description: 'Shows one.', target: 'show-message', keywords: [] } })
    expect(draft.pages.about.sections).toEqual({ privacy: { label: 'the privacy note', anchor: 'privacy', keywords: [] } })
    expect(draft.site.description).toBe('a demo')
    expect(() => parseSiteMap(draft)).not.toThrow()
  })

  it('on a one-page site nothing counts as the frame', () => {
    const draft = buildDraft([page('/', [{ target: 'nav', label: 'the menu' }])])
    expect(Object.keys(draft.pages.home.sections)).toEqual(['nav'])
  })

  it('leaves TODOs where it can not know, and the draft still passes the site-map check', () => {
    const draft = buildDraft([page('/', []), page('/pricing', [], { title: '' })])
    expect(draft.site.description).toMatch(/^TODO/)
    expect(draft.pages.pricing.purpose).toMatch(/^TODO/)
    expect(draft.pages.pricing.title).toBe('pricing')
    expect(() => parseSiteMap(draft)).not.toThrow()
  })

  it('makes duplicate ids unique, skips ids a site map can not use, and caps pages and sections', () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ anchor: `part-${i}`, label: `Part ${i}` }))
    const draft = buildDraft([
      page('/docs', [{ anchor: 'a.b', label: 'dotted' }, { target: 'x', label: '   ' }, ...many]),
      page('/blog/docs', []),
      ...Array.from({ length: 60 }, (_, i) => page(`/p${i}`, [])),
    ])
    expect(Object.keys(draft.pages).slice(0, 2)).toEqual(['docs', 'docs-2'])
    expect(Object.keys(draft.pages)).toHaveLength(50)
    expect(Object.keys(draft.pages.docs.sections)).toHaveLength(20)
    expect(draft.pages.docs.sections).not.toHaveProperty('a-b') // a dotted anchor can't be found by id in a site map
    expect(() => parseSiteMap(draft)).not.toThrow()
  })

  it('cleans long or messy text to the site map\'s limits', () => {
    const draft = buildDraft([page('/', [{ anchor: 'intro', label: `  Hello\n\tthere ${'x'.repeat(200)}`, description: 'y'.repeat(500) }], { purpose: 'z'.repeat(900) })])
    const section = draft.pages.home.sections.intro
    expect(section.label.startsWith('Hello there')).toBe(true)
    expect(section.label.length).toBeLessThanOrEqual(80)
    expect(section.description!.length).toBeLessThanOrEqual(200)
    expect(draft.pages.home.purpose.length).toBeLessThanOrEqual(300)
    expect(() => parseSiteMap(draft)).not.toThrow()
  })
})
