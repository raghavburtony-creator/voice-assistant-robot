// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { pageAt, parseSiteMap } from './siteMap'
import { createOttoNavigator, loadSiteMap, type NavigatorReport } from './navigator'
import site from '../../site.json'

// happy-dom has no layout: give every element a box so nothing counts as hidden, except what a test hides itself.
const proto = Element.prototype as Element & { checkVisibility?: () => boolean }
proto.checkVisibility = function (this: Element) { return !this.closest('[hidden], [style*="display: none"]') }

const SITE = parseSiteMap(site)
const file = (pages: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({ version: 1, site: { description: 'a site' }, pages, ...extra })

describe('parseSiteMap: the browser refuses what the server refuses (D-45)', () => {
  it('accepts the shipped site map', () => {
    expect(SITE.isPage('about')).toBe(true)
    expect(SITE.section('about', 'privacy')?.anchor).toBe('privacy')
    expect(SITE.isCommand('toggle_theme')).toBe(true)
    expect(SITE.isCommand('rm')).toBe(false)
    expect(SITE.isPage('constructor')).toBe(false)
  })

  it.each([
    ['another origin', file({ home: { title: 'H', path: 'https://evil.example/', purpose: 'x' } })],
    ['protocol-relative', file({ home: { title: 'H', path: '//evil.example/', purpose: 'x' } })],
    ['a script', file({ home: { title: 'H', path: 'javascript:alert(1)', purpose: 'x' } })],
    ['a dotted id', file({ 'a.b': { title: 'H', path: '/', purpose: 'x' } })],
    ['an unlocatable section', file({ home: { title: 'H', path: '/', purpose: 'x', sections: { s: { label: 'nowhere' } } } })],
    ['an unknown key', file({ home: { title: 'H', path: '/', purpose: 'x', url: '/' } })],
    ['no pages', file({})],
    ['a command twice', file({ home: { title: 'H', path: '/', purpose: 'x' } }, { commands: [{ id: 'go', label: 'Go' }, { id: 'go', label: 'Go' }] })],
    ['a support place that is not on the site', file({ home: { title: 'H', path: '/', purpose: 'x' } }, { support: { label: 'Help', destination: 'nowhere' } })],
    ['a support section that is not on the page', file({ home: { title: 'H', path: '/', purpose: 'x' } }, { support: { label: 'Help', destination: 'home.nowhere' } })],
    ['too many suggestions', file({ home: { title: 'H', path: '/', purpose: 'x' } }, { suggestions: ['1', '2', '3', '4', '5'] })],
    ['another version', { ...file({ home: { title: 'H', path: '/', purpose: 'x' } }), version: 2 }],
  ])('refuses %s', (_, bad) => {
    expect(() => parseSiteMap(bad)).toThrow(/site map is not valid/)
  })

  it("offers a page's own questions, then the site's, then none", () => {
    const map = parseSiteMap(file({ home: { title: 'H', path: '/', purpose: 'x' }, shop: { title: 'S', path: '/shop', purpose: 'x', suggestions: ['Is it in stock?'] } },
      { suggestions: ['What is this?'] }))
    expect(map.suggestions('shop')).toEqual(['Is it in stock?'])
    expect(map.suggestions('home')).toEqual(['What is this?'])
    expect(parseSiteMap(file({ home: { title: 'H', path: '/', purpose: 'x' } })).suggestions('home')).toEqual([])
  })
})

describe('pageAt', () => {
  const paths = parseSiteMap(file({
    home: { title: 'H', path: '/', purpose: 'x' }, docs: { title: 'D', path: '/docs', purpose: 'x' },
    api: { title: 'A', path: '/docs/api', purpose: 'x' }, faq: { title: 'F', path: '#faq', purpose: 'x' },
  }))
  it('matches hash routes and paths, the longest path first', () => {
    expect(pageAt(paths, { pathname: '/', hash: '' })).toBe('home')
    expect(pageAt(paths, { pathname: '/docs', hash: '' })).toBe('docs')
    expect(pageAt(paths, { pathname: '/docs/intro', hash: '' })).toBe('docs')
    expect(pageAt(paths, { pathname: '/docs/api/v2', hash: '' })).toBe('api')
    expect(pageAt(paths, { pathname: '/', hash: '#faq' })).toBe('faq')
    expect(pageAt(paths, { pathname: '/documents', hash: '' })).toBeNull()
  })
})

describe('createOttoNavigator', () => {
  let shown: string[]
  let reports: unknown[][]
  const bridge: NavigatorReport = {
    setPage: (...a) => { reports.push(['page', ...a]) },
    publish: (...a) => { reports.push(['context', ...a]) },
  }
  const otto = { showTarget: (r: { target: string; reason: string; say: null }) => { expect(r).toMatchObject({ reason: 'asked', say: null }); shown.push(r.target) } }

  beforeEach(() => {
    shown = []; reports = []
    sessionStorage.clear()
    location.hash = '#home'
    document.body.innerHTML = '<nav data-otto-target="nav">Pages</nav>'
  })
  afterEach(() => { vi.useRealTimers(); document.body.innerHTML = '' })

  const make = (extra: Partial<Parameters<typeof createOttoNavigator>[0]> = {}) => createOttoNavigator({ otto, site: SITE, bridge, ...extra })

  it('reports the page and its targets when it starts', () => {
    const nav = make()
    // With nowhere to show a card, that too: the server then has Otto say it aloud.
    expect(reports).toEqual([['page', 'home', 'Home'], ['context', 'channels', { cards: false }], ['context', 'guide_targets', { targets: [{ id: 'nav', label: 'Pages' }] }]])
    nav.dispose()
    reports = []
    make({ onCard: () => {} }).dispose()
    expect(reports).toEqual([['page', 'home', 'Home'], ['context', 'guide_targets', { targets: [{ id: 'nav', label: 'Pages' }] }]])
  })

  it('says once per bridge that cards cannot be shown, whatever page the visitor goes to', () => {
    const channels = () => reports.filter(r => r[1] === 'channels')
    const nav = make()
    location.hash = '#about'
    nav.refresh()
    expect(reports.some(r => r[0] === 'page' && r[1] === 'about')).toBe(true)
    expect(channels()).toHaveLength(1)
    nav.attach({ ...bridge }) // a new session knows nothing yet
    expect(channels()).toEqual([['context', 'channels', { cards: false }], ['context', 'channels', { cards: false }]])
    nav.dispose()
  })

  it('hands a checked, capped card to onCard, and nothing that fails the check', () => {
    const onCard = vi.fn()
    const nav = make({ onCard })
    expect(nav.handle({ action: 'card', card: { title: 'T\u0000', body: 'x'.repeat(900), href: 'https://evil.example', follow_ups: ['a', 5, 'b', 'c', 'd'] } }))
      .toEqual({ action: 'card', card: { title: 'T', body: 'x'.repeat(600), followUps: ['a', 'b', 'c'] } })
    expect(onCard).toHaveBeenCalledTimes(1)
    for (const bad of [undefined, null, 'card', { title: 't' }, { title: 5, body: 'b' }, { title: 't', body: 'b', code: {} }]) {
      expect(nav.handle({ action: 'card', card: bad })).toBeNull()
    }
    expect(onCard).toHaveBeenCalledTimes(1)
    nav.dispose()
  })

  it('navigates only to a site-map page, through the host when it routes itself', () => {
    const navigate = vi.fn()
    const nav = make({ navigate })
    expect(nav.handle({ action: 'navigate', page: 'about' })).toEqual({ action: 'navigate', page: 'about' })
    expect(navigate).toHaveBeenCalledWith('about', '#about')
    for (const bad of [{ action: 'navigate', page: 'admin' }, { action: 'navigate', page: '/about' }, { action: 'navigate' }, 'navigate', null]) {
      expect(nav.handle(bad)).toBeNull()
    }
    expect(navigate).toHaveBeenCalledTimes(1)
    nav.dispose()
  })

  it('by default follows a hash route itself', () => {
    const nav = make()
    nav.handle({ action: 'navigate', page: 'features' })
    expect(location.hash).toBe('#features')
    nav.dispose()
  })

  it('a lead to another page waits in the tab, opens the page, then points at the section once it shows', () => {
    const navigate = vi.fn()
    const nav = make({ navigate })
    expect(nav.handle({ action: 'lead', page: 'about', section: 'privacy' })).toEqual({ action: 'lead', page: 'about', section: 'privacy' })
    expect(navigate).toHaveBeenCalledWith('about', '#about')
    expect(sessionStorage.getItem('otto:lead')).toContain('"section":"privacy"')
    expect(shown).toEqual([])
    // The host draws the page, then the address changes.
    document.body.innerHTML = '<p id="privacy">Nothing is saved.</p>'
    location.hash = '#about'
    nav.refresh()
    expect(shown).toEqual(['about.privacy'])
    const marked = document.getElementById('privacy')!
    expect(marked.getAttribute('data-otto-target')).toBe('about.privacy')
    expect(marked.getAttribute('data-otto-label')).toBe('the privacy note')
    expect(sessionStorage.getItem('otto:lead')).toBeNull()
    // Leaving the page takes the marker back.
    location.hash = '#home'
    nav.refresh()
    expect(marked.hasAttribute('data-otto-target')).toBe(false)
    nav.dispose()
  })

  it('a lead on this page points at once, using the section\'s own target', () => {
    location.hash = '#features'
    document.body.innerHTML = '<button data-otto-target="show-message">Show a message</button>'
    const nav = make()
    nav.handle({ action: 'lead', page: 'features', section: 'show-message' })
    expect(shown).toEqual(['show-message'])
    nav.dispose()
  })

  it('refuses a section of another page, and a section that is not a string', () => {
    const nav = make({ navigate: vi.fn() })
    expect(nav.handle({ action: 'lead', page: 'features', section: 'privacy' })).toBeNull()
    expect(nav.handle({ action: 'lead', page: 'about', section: 7 })).toBeNull()
    expect(sessionStorage.getItem('otto:lead')).toBeNull()
    nav.dispose()
  })

  it('reports a hidden section as hidden and a missing one as missing, after looking for a while', () => {
    vi.useFakeTimers()
    location.hash = '#about'
    document.body.innerHTML = '<p id="privacy" hidden>Nothing is saved.</p>'
    const nav = make()
    nav.handle({ action: 'lead', page: 'about', section: 'privacy' })
    vi.advanceTimersByTime(2500)
    expect(shown).toEqual([])
    expect(reports.at(-1)).toEqual(['context', 'lead', { page: 'about', section: 'privacy', found: false, hidden: true }, 'lead_section_hidden'])
    document.body.innerHTML = ''
    nav.handle({ action: 'lead', page: 'about', section: 'privacy' })
    vi.advanceTimersByTime(2500)
    expect(reports.at(-1)).toEqual(['context', 'lead', { page: 'about', section: 'privacy', found: false }, 'lead_section_missing'])
    nav.dispose()
  })

  it('an old lead is not followed', () => {
    sessionStorage.setItem('otto:lead', JSON.stringify({ page: 'about', section: 'privacy', at: Date.now() - 60_000 }))
    document.body.innerHTML = '<p id="privacy">x</p>'
    location.hash = '#about'
    const nav = make()
    expect(shown).toEqual([])
    expect(sessionStorage.getItem('otto:lead')).toBeNull()
    nav.dispose()
  })

  it('points only at a target this page has; runs only listed commands, and only with a handler', () => {
    const onCommand = vi.fn()
    const nav = make({ onCommand })
    expect(nav.handle({ action: 'guide', target: 'nav' })).toEqual({ action: 'guide', target: 'nav' })
    expect(nav.handle({ action: 'guide', target: 'elsewhere' })).toBeNull()
    expect(nav.handle({ action: 'guide', target: 'a b' })).toBeNull()
    expect(shown).toEqual(['nav'])
    expect(nav.handle({ action: 'command', name: 'toggle_theme' })).toEqual({ action: 'command', name: 'toggle_theme' })
    expect(nav.handle({ action: 'command', name: 'delete_everything' })).toBeNull()
    expect(onCommand.mock.calls).toEqual([['toggle_theme']])
    const noHandler = make()
    expect(noHandler.handle({ action: 'command', name: 'toggle_theme' })).toBeNull()
    noHandler.dispose()
    expect(nav.handle({ action: 'card', card: { title: 't', body: 'b' } })).toBeNull()
    nav.dispose()
  })

  it('targets drawn later are reported again, once, and a page full of them is capped to the context budget', async () => {
    vi.useFakeTimers()
    const nav = make()
    const targetReports = () => reports.filter(r => r[0] === 'context' && r[1] === 'guide_targets')
    expect(targetReports()).toHaveLength(1)
    document.body.insertAdjacentHTML('beforeend', '<button data-otto-target="later">Later</button>')
    await vi.advanceTimersByTimeAsync(300)
    expect(targetReports()).toHaveLength(2)
    expect((targetReports()[1][2] as { targets: { id: string }[] }).targets.map(t => t.id)).toEqual(['nav', 'later'])
    // Nothing that matters changed: nothing is sent.
    document.body.insertAdjacentHTML('beforeend', '<p>text</p>')
    await vi.advanceTimersByTimeAsync(300)
    expect(targetReports()).toHaveLength(2)
    // Hundreds of long-labelled targets: what is sent stays under the server's 16 KB budget.
    document.body.insertAdjacentHTML('beforeend', Array.from({ length: 400 }, (_, i) => `<button data-otto-target="t${i}" data-otto-label="${'x'.repeat(55)} ${i}">b</button>`).join(''))
    await vi.advanceTimersByTimeAsync(300)
    const last = targetReports().at(-1)![2] as { targets: unknown[] }
    expect(last.targets.length).toBeLessThan(400)
    expect(new TextEncoder().encode(JSON.stringify(last)).length).toBeLessThanOrEqual(16 * 1024)
    nav.dispose()
  })

  it('accessibility: applies a profile by id (no optional list means none), refuses anything else, and drops it all without an applier', async () => {
    const { createAccessibility } = await import('../accessibility/apply')
    const { parseProfiles } = await import('../accessibility/profiles')
    const profiles = parseProfiles((await import('../accessibility/profiles.json')).default)
    const a11y = createAccessibility({ profiles, storageKey: 'nav-a11y' })
    const nav = make({ accessibility: a11y })
    expect(nav.handle({ action: 'accessibility', apply: 'dyslexia' })).toEqual({ action: 'accessibility', apply: 'dyslexia', optional: [] })
    expect(document.documentElement.classList.contains('otto-a11y-dyslexia')).toBe(true)
    expect(reports.at(-1)).toEqual(['context', 'accessibility', { active: [{ id: 'dyslexia', optional: [] }] }])
    expect(nav.handle({ action: 'accessibility', apply: 'wizard' })).toBeNull()
    expect(nav.handle({ action: 'accessibility', apply: 'dyslexia', optional: 'all' })).toBeNull()
    expect(nav.handle({ action: 'accessibility', clear: 'all' })).toEqual({ action: 'accessibility', clear: 'all' })
    expect(document.documentElement.classList.contains('otto-a11y-dyslexia')).toBe(false)
    nav.dispose(); a11y.dispose()
    const without = make()
    expect(without.handle({ action: 'accessibility', apply: 'dyslexia' })).toBeNull()
    without.dispose()
  })

  describe('discoverControls: the page\'s own controls', () => {
    // As in discover.test.ts: on screen, with a size.
    beforeEach(() => { vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 90, bottom: 20, width: 90, height: 20 } as DOMRect) })
    afterEach(() => vi.restoreAllMocks())
    const last = () => (reports.filter(r => r[1] === 'guide_targets').at(-1)![2] as { targets: { id: string; label: string }[] }).targets

    it('are left alone unless it is on', () => {
      document.body.innerHTML = '<button data-otto-target="nav">Pages</button><button>Download</button>'
      const nav = make()
      expect(last().map(t => t.id)).toEqual(['nav'])
      nav.dispose()
    })

    it('are pointed at through a mark that is taken back, and that changes nothing in the report', async () => {
      vi.useFakeTimers()
      document.body.innerHTML = '<button data-otto-target="nav">Pages</button><button id="d">Download</button>'
      const nav = make({ discoverControls: { max: 5 } })
      const [, { id, label }] = last()
      expect(label).toBe('Download')
      const d = document.getElementById('d')!
      const before = reports.length
      expect(nav.handle({ action: 'guide', target: id })).toEqual({ action: 'guide', target: id })
      expect(shown).toEqual([id])
      expect(d.getAttribute('data-otto-target')).toBe(id) // for the element's own registry to find it by
      document.body.prepend(d.cloneNode(true)) // the page copies it meanwhile
      await vi.advanceTimersByTimeAsync(5000)
      expect(document.querySelectorAll('[data-otto-target]')).toHaveLength(1)
      expect(reports.length).toBe(before)
      expect(nav.handle({ action: 'guide', target: id })).not.toBeNull()
      nav.dispose()
      expect(d.hasAttribute('data-otto-target')).toBe(false)
      expect(nav.handle({ action: 'guide', target: id })).toBeNull()
    })

    it('are refused once hidden or gone, and never answered for by another element', () => {
      document.body.innerHTML = '<button id="a">Download</button><button id="b">Upload</button>'
      const nav = make({ discoverControls: true })
      const [a, b] = last()
      document.getElementById('a')!.hidden = true
      expect(nav.handle({ action: 'guide', target: a.id })).toBeNull()
      // The host tags it since: its own id is used, and only if that id finds this element.
      document.getElementById('b')!.setAttribute('data-otto-target', 'up')
      expect(nav.handle({ action: 'guide', target: b.id })).not.toBeNull()
      document.body.insertAdjacentHTML('afterbegin', '<p data-otto-target="up">other</p>')
      expect(nav.handle({ action: 'guide', target: b.id })).toBeNull()
      expect(shown).toEqual(['up'])
      nav.dispose()
      expect(document.getElementById('b')!.getAttribute('data-otto-target')).toBe('up')
    })
  })

  it('a bridge attached later gets the page and targets at once', () => {
    const nav = createOttoNavigator({ otto, site: SITE })
    expect(reports).toEqual([])
    nav.attach(bridge)
    expect(reports[0]).toEqual(['page', 'home', 'Home'])
    nav.dispose()
  })
})

describe('loadSiteMap', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('fetches and checks the file, and says why when it can not', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(site))))
    expect((await loadSiteMap('/site.json')).isPage('about')).toBe(true)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('nope', { status: 404 })))
    await expect(loadSiteMap('/site.json')).rejects.toThrow(/could not be loaded.*404/)
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ version: 1 }))))
    await expect(loadSiteMap('/site.json')).rejects.toThrow(/not valid/)
  })
})
