import { test, expect } from './helpers'
import { parseSiteMap } from '../src/otto/navigation/siteMap'
import { buildDraft, crawl } from '../scripts/draft-site-map.mjs'

// The site-map crawler (#273) against the two demos in this repo: it drafts their pages and real sections, drops what
// is on every page, and the draft passes the same check as the real site.json.

// The React demo's Features page also marks its status badges as a target; the plain page's are unmarked.
for (const [name, base, features] of [['the React demo', '/', ['status', 'show-message']], ['the plain page', '/embed.html', ['show-message']]] as const) {
  test(`drafting a site map from ${name} finds its pages and sections`, async ({ page, baseURL }) => {
    const seen = await crawl(page, new URL(base, baseURL).href, { maxPages: 10, settleMs: 300 })
    const draft = buildDraft(seen.pages, { description: seen.description })
    expect(() => parseSiteMap(draft)).not.toThrow()
    expect(Object.keys(draft.pages)).toEqual(['home', 'features', 'about'])
    expect(Object.fromEntries(Object.entries(draft.pages).map(([id, p]) => [id, Object.keys(p.sections)])))
      .toEqual({ home: [], features, about: ['privacy'] })
    expect(draft.pages.about.sections.privacy).toMatchObject({ anchor: 'privacy', keywords: [] })
    // Found by its id where it has one (anchor first, as findSection looks), else by its data-otto-target.
    const button = draft.pages.features.sections['show-message']
    expect(button.label).toBe('the Show a message button')
    expect(button.anchor ?? button.target).toBe('show-message')
    expect(draft.pages.about.path).toBe('#about')
  })
}
