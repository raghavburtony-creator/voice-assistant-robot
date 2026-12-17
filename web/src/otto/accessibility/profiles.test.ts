/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import data from './profiles.json'
import { DOC, renderProfilesDoc } from '../../../scripts/accessibility-doc.mjs'
import { ACCESSIBILITY_ROLES } from './profiles'

// The accessibility profiles (docs/accessibility-profiles.md) are data Otto will act on, on other people's pages, so the
// data is checked like code: its shape, that every stylesheet stays inside its own profile, that it names only Otto's
// real tokens and panel classes, and that every colour pair it promises meets WCAG contrast.

type Adaptation = { id: string; what: string; kind: string; strength?: string; evidence?: string; css?: string;
  otto_tokens?: Record<string, string>; host_tokens?: Record<string, string> }
type Profile = { group: string; id: string; name: string; also_called: string[]; who: string; prevalence: string | null;
  barriers: string[]; adaptations: Adaptation[]; otto_voice: string[]; browser_signals: string[]; cautions: string[];
  wcag: string[]; sources: { title: string; url: string }[] }
const profiles = data.profiles as Profile[]

// Read from disk: under Vitest a ?raw CSS import does not return the file.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const OTTO_CSS = `${read('../voice.css')}\n${read('../element/mascot.css')}`
const PANEL = read('../VoiceAssistant.tsx')

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }

/** Selectors at the top level of each rule (commas inside :is()/:where() are not separators). */
function selectors(css: string): string[] {
  const out: string[] = []
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]*)\{/g)) {
    const s = m[1].trim()
    if (!s || s.startsWith('@')) continue
    let depth = 0, cur = ''
    for (const ch of s) {
      if (ch === '(' || ch === '[') depth++
      if (ch === ')' || ch === ']') depth--
      if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = '' } else cur += ch
    }
    out.push(cur.trim())
  }
  return out.filter(Boolean)
}

describe('accessibility profiles', () => {
  it('covers the four groups, with unique ids and every field filled', () => {
    expect(data.groups.map(g => g.id)).toEqual(['vision', 'reading-cognitive', 'motion-motor', 'hearing-speech-other'])
    expect(new Set(profiles.map(p => p.id)).size).toBe(profiles.length)
    for (const p of profiles) {
      expect(data.groups.some(g => g.id === p.group), p.id).toBe(true)
      expect(p.id, p.id).toMatch(/^[a-z0-9-]+$/)
      for (const field of ['name', 'who'] as const) expect(p[field].length, `${p.id}.${field}`).toBeGreaterThan(5)
      expect(p.also_called.length, `${p.id} also_called`).toBeGreaterThan(0)
      expect(p.barriers.length, `${p.id} barriers`).toBeGreaterThanOrEqual(3)
      expect(p.adaptations.length, `${p.id} adaptations`).toBeGreaterThanOrEqual(3)
      expect(p.sources.length, `${p.id} sources`).toBeGreaterThan(0)
      for (const s of p.sources) expect(s.url, p.id).toMatch(/^https:\/\//)
      for (const c of p.wcag) expect(c, p.id).toMatch(/^\d\.\d+\.\d+ /)
      expect(new Set(p.adaptations.map(a => a.id)).size, `${p.id} adaptation ids`).toBe(p.adaptations.length)
    }
  })

  it('the famous example: red-blind visitors get red error and green success colours swapped for safe ones', () => {
    const red = profiles.find(p => p.id === 'protanopia')!
    const swap = red.adaptations.find(a => a.kind === 'tokens' && a.host_tokens && Object.keys(a.host_tokens).some(k => /danger|error|red/.test(k)))
    expect(swap).toBeDefined()
    expect(red.also_called.join(' ').toLowerCase()).toContain('red')
  })

  it('host colour roles are the ones a site can declare in site.json (accessibility.tokens)', () => {
    for (const p of profiles) for (const a of p.adaptations) {
      for (const role of Object.keys(a.host_tokens ?? {})) expect(ACCESSIBILITY_ROLES, `${p.id}/${a.id}: ${role}`).toContain(role)
    }
  })

  it('weak evidence is never applied by default', () => {
    for (const p of profiles) for (const a of p.adaptations) {
      if (a.evidence === 'weak') expect(a.strength, `${p.id}/${a.id}`).toBe('optional')
    }
  })

  it('each adaptation carries only what its kind needs', () => {
    for (const p of profiles) for (const a of p.adaptations) {
      expect(['tokens', 'css', 'voice', 'behaviour'], `${p.id}/${a.id}`).toContain(a.kind)
      if (a.kind !== 'tokens') expect(a.otto_tokens ?? a.host_tokens, `${p.id}/${a.id}`).toBeUndefined()
      if (a.kind !== 'css') expect(a.css, `${p.id}/${a.id}`).toBeUndefined()
      if (a.kind === 'css') expect(a.css, `${p.id}/${a.id}`).toBeTruthy()
    }
  })

  it('every stylesheet stays inside its own profile class, is small, and hides nothing', () => {
    for (const p of profiles) for (const a of p.adaptations.filter(x => x.css)) {
      const css = a.css!
      for (const s of selectors(css)) expect(s.startsWith(`html.otto-a11y-${p.id}`), `${p.id}/${a.id}: ${s}`).toBe(true)
      expect(css.split('\n').length, `${p.id}/${a.id}`).toBeLessThanOrEqual(25)
      expect(css, `${p.id}/${a.id}`).not.toMatch(/display\s*:\s*none|visibility\s*:\s*hidden|content\s*:\s*none/)
    }
  })

  it('names only Otto\'s real tokens and panel classes', () => {
    for (const p of profiles) for (const a of p.adaptations) {
      for (const token of Object.keys(a.otto_tokens ?? {})) expect(OTTO_CSS.includes(token), `${p.id}/${a.id}: ${token}`).toBe(true)
      for (const cls of (a.css ?? '').matchAll(/\.(voice-assistant[\w-]*)/g)) expect(PANEL.includes(cls[1]) || OTTO_CSS.includes(cls[1]), `${p.id}/${a.id}: .${cls[1]}`).toBe(true)
      expect(a.css ?? '', `${p.id}/${a.id}`).not.toMatch(/data-otto-focus|\.otto-(status|transcript|input|send|panel)\b/)
    }
  })

  it('Otto\'s panel colours each profile sets keep text readable (4.5:1)', () => {
    for (const p of profiles) for (const a of p.adaptations.filter(x => x.otto_tokens)) {
      const t = a.otto_tokens!
      const pairs: [string, string][] = [['--otto-ink', '--otto-surface'], ['--otto-on-accent', '--otto-accent'],
        ['--otto-bubble-otto-ink', '--otto-bubble-otto-bg'], ['--otto-bubble-me-ink', '--otto-bubble-me-bg']]
      for (const [fg, bg] of pairs) {
        if (/^#[0-9a-f]{6}$/i.test(t[fg] ?? '') && /^#[0-9a-f]{6}$/i.test(t[bg] ?? '')) {
          expect(contrast(t[fg], t[bg]), `${p.id}/${a.id}: ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5)
        }
      }
    }
  })

  it('every contrast figure written in the data is right', () => {
    let checked = 0
    for (const p of profiles) for (const a of p.adaptations) {
      // "#B34700 text on #FFFFFF is 5.5:1": a colour, "on" another colour, then the ratio.
      for (const m of a.what.matchAll(/(#[0-9A-Fa-f]{6})(?: text)? on (#[0-9A-Fa-f]{6}) (?:is )?\(?(\d+(?:\.\d+)?):1/g)) {
        checked++
        expect(Math.abs(contrast(m[1], m[2]) - Number(m[3])), `${p.id}/${a.id}: ${m[0]}`).toBeLessThan(0.1)
      }
    }
    expect(checked).toBeGreaterThan(3)
  })

  it('the readable list (docs/accessibility-profiles.md) is up to date with the data', () => {
    expect(readFileSync(DOC, 'utf8'), 'run: cd web && node scripts/accessibility-doc.mjs').toBe(renderProfilesDoc(data))
  })
})
