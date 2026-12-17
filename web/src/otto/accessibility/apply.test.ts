// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import data from './profiles.json'
import { checkHostTokens, cssProblem, parseProfiles, stylesheet, type Profiles } from './profiles'
import { createAccessibility } from './apply'
import { toAssistantAction } from '../messages'
import { describeAction } from '../session/wording'

const PROFILES = parseProfiles(data)
const HOST = checkHostTokens({ danger: '--brand-red', success: '--brand-green', nonsense: '--x', link: 'not a var' })

describe('checking the data before it can touch a page (D-47)', () => {
  it('accepts the shipped profiles', () => {
    expect(PROFILES.list).toHaveLength(26)
    expect(PROFILES.get('dyslexia')?.name).toMatch(/dyslexia/i)
    expect(PROFILES.get('constructor')).toBeNull()
  })

  it.each([
    ['a selector outside the profile', 'body { color: red }'],
    ['another profile\'s class', 'html.otto-a11y-dyslexia p { color: red }'],
    ['a prefix trick', 'html.otto-a11y-x-evil p { color: red }'],
    ['loading a file', 'html.otto-a11y-x p { background: url(https://evil.example/x.png) }'],
    ['an import', '@import "https://evil.example/x.css"; html.otto-a11y-x p { color: red }'],
    ['hiding content', 'html.otto-a11y-x .price { display: none }'],
    ['an old script hook', 'html.otto-a11y-x p { behavior: url(x.htc) }'],
    ['unbalanced braces', 'html.otto-a11y-x p { color: red } }'],
  ])('refuses CSS with %s', (_, css) => {
    expect(cssProblem('x', css)).not.toBeNull()
  })

  it('accepts what the data needs', () => {
    expect(cssProblem('x', 'html.otto-a11y-x :where(p, li) { scroll-behavior: auto !important; }\n@media (min-width: 1px) { html.otto-a11y-x p { color: #000 } }')).toBeNull()
  })

  it('refuses a token value that could load or run something, and an unknown role', () => {
    const bad = (a: object) => ({ profiles: [{ id: 'x', adaptations: [{ id: 'a', what: 'w', kind: 'tokens', ...a }] }] })
    expect(() => parseProfiles(bad({ otto_tokens: { '--otto-ink': 'url(x)' } }))).toThrow(/plain value/)
    expect(() => parseProfiles(bad({ otto_tokens: { color: '#000' } }))).toThrow(/plain value/)
    expect(() => parseProfiles(bad({ host_tokens: { everything: '#000' } }))).toThrow(/unknown role/)
    expect(() => parseProfiles(bad({ host_tokens: { danger: 'red; } body { display: none' } }))).toThrow(/unknown role or value/)
  })

  it('keeps only known roles mapped to real custom properties', () => {
    expect(HOST).toEqual({ danger: '--brand-red', success: '--brand-green' })
  })
})

describe('stylesheet', () => {
  it('red-blind: the site\'s danger and success tokens are swapped, plus non-colour cues, all scoped', () => {
    const sheet = stylesheet(PROFILES, [{ id: 'protanopia', optional: [] }], HOST)
    expect(sheet.css).toContain('html:root.otto-a11y-protanopia {')
    expect(sheet.css).toContain('--brand-red: #B34700;')
    expect(sheet.css).toContain('--brand-green: #0072B2;')
    expect(sheet.css).toContain('--otto-error: #B34700;')
    expect(sheet.css).toContain('[aria-invalid="true"]')
    expect(sheet.undeclared).toContain('warning') // the site did not say which of its tokens is "warning"
  })

  it('optional adaptations only when chosen', () => {
    const font = (optional: string[]) => stylesheet(PROFILES, [{ id: 'dyslexia', optional }], {}).css.includes('OpenDyslexic')
    expect(font([])).toBe(false)
    expect(font(['dyslexia-specific-font'])).toBe(true)
  })

  it('no colour tokens when the visitor\'s system forces its own colours, but the rest stays', () => {
    const sheet = stylesheet(PROFILES, [{ id: 'protanopia', optional: [] }], HOST, { forcedColors: true })
    expect(sheet.css).not.toContain('--brand-red')
    expect(sheet.css).toContain('[aria-invalid="true"]')
  })

  it('reports two profiles setting one token differently; the later one comes last and wins', () => {
    const lowVision = PROFILES.get('low-vision')!.adaptations.find(a => a.kind === 'tokens')!.id
    const light = PROFILES.get('light-sensitivity')!.adaptations.filter(a => a.kind === 'tokens').map(a => a.id)
    const sheet = stylesheet(PROFILES, [{ id: 'low-vision', optional: [lowVision] }, { id: 'light-sensitivity', optional: light }], {})
    expect(sheet.conflicts.length).toBeGreaterThan(0)
    expect(sheet.css.indexOf('otto-a11y-low-vision {')).toBeLessThan(sheet.css.indexOf('otto-a11y-light-sensitivity {'))
  })
})

describe('createAccessibility on a page', () => {
  let profiles: Profiles
  beforeEach(() => { profiles = PROFILES; sessionStorage.clear(); document.head.innerHTML = ''; document.documentElement.className = '' })
  afterEach(() => { document.getElementById('otto-a11y')?.remove() })

  it('applies a profile as a class and one stylesheet, keeps it for the tab, and takes it all back', () => {
    const a11y = createAccessibility({ profiles, hostTokens: HOST, storageKey: 'k' })
    expect(a11y.apply('protanopia').ok).toBe(true)
    expect(document.documentElement.classList.contains('otto-a11y-protanopia')).toBe(true)
    expect(document.getElementById('otto-a11y')?.textContent).toContain('--brand-red: #B34700')
    expect(JSON.parse(sessionStorage.getItem('k')!)).toEqual([{ id: 'protanopia', optional: [] }])
    expect(localStorage.getItem('k')).toBeNull() // never beyond this visit
    // A reload in the same tab: it comes back.
    a11y.dispose()
    expect(document.getElementById('otto-a11y')).toBeNull()
    const again = createAccessibility({ profiles, hostTokens: HOST, storageKey: 'k' })
    expect(again.active()).toEqual([{ id: 'protanopia', optional: [] }])
    expect(document.documentElement.classList.contains('otto-a11y-protanopia')).toBe(true)
    expect(again.clear('all').ok).toBe(true)
    expect(document.documentElement.className).toBe('')
    expect(document.getElementById('otto-a11y')).toBeNull()
    expect(sessionStorage.getItem('k')).toBeNull()
    again.dispose()
  })

  it('refuses an unknown profile, an optional id the profile does not have, and clearing what is not on', () => {
    const a11y = createAccessibility({ profiles, storageKey: 'k' })
    expect(a11y.apply('wizard').ok).toBe(false)
    expect(a11y.apply('dyslexia', ['clear-sans-font', 'steal-cookies']).ok).toBe(false)
    expect(a11y.clear('dyslexia').ok).toBe(false)
    expect(a11y.active()).toEqual([])
    a11y.dispose()
  })

  it('tells listeners what is on, in order', () => {
    const a11y = createAccessibility({ profiles, storageKey: 'k' })
    const seen: string[][] = []
    a11y.onChange(active => seen.push(active.map(a => a.id)))
    a11y.apply('dyslexia'); a11y.apply('vestibular-motion'); a11y.apply('dyslexia'); a11y.clear('vestibular-motion')
    expect(seen).toEqual([['dyslexia'], ['dyslexia', 'vestibular-motion'], ['vestibular-motion', 'dyslexia'], ['dyslexia']])
    a11y.dispose()
  })

  it('stored state is checked too: an unknown id or optional adaptation in tab storage is ignored', () => {
    sessionStorage.setItem('k', JSON.stringify([{ id: 'wizard', optional: [] }, { id: 'dyslexia', optional: ['steal-cookies', 'clear-sans-font'] }, 'junk']))
    const a11y = createAccessibility({ profiles, storageKey: 'k' })
    expect(a11y.active()).toEqual([{ id: 'dyslexia', optional: ['clear-sans-font'] }])
    a11y.dispose()
  })
})

describe('the accessibility action (the browser\'s own check)', () => {
  it('accepts a known profile and its own optional ids, and refuses anything else', () => {
    expect(toAssistantAction({ action: 'accessibility', apply: 'dyslexia', optional: ['clear-sans-font'] }))
      .toEqual({ action: 'accessibility', apply: 'dyslexia', optional: ['clear-sans-font'] })
    expect(toAssistantAction({ action: 'accessibility', apply: 'dyslexia' })).toEqual({ action: 'accessibility', apply: 'dyslexia', optional: [] })
    expect(toAssistantAction({ action: 'accessibility', clear: 'all' })).toEqual({ action: 'accessibility', clear: 'all' })
    for (const bad of [{ apply: 'wizard' }, { apply: 'dyslexia', optional: ['x'] }, { apply: 'dyslexia', optional: [5] }, { clear: 'wizard' },
      { apply: 'dyslexia', css: 'body{display:none}', optional: ['body{}'] }]) {
      expect(toAssistantAction({ action: 'accessibility', ...bad })).toBeNull()
    }
  })

  it('the panel says what changed, and undo turns that profile off', () => {
    expect(describeAction({ action: 'accessibility', apply: 'dyslexia', optional: [] }, 'home').inverse).toEqual({ action: 'accessibility', clear: 'dyslexia' })
    expect(describeAction({ action: 'accessibility', clear: 'all' }, 'home')).toEqual({ label: 'Put the display back to normal', inverse: null })
  })
})
