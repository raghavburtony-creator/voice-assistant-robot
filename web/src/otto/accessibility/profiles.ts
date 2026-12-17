// Accessibility profiles (D-47) as the browser checks and uses them. Core: plain data in, answers out, no DOM.
//
// The data (profiles.json, docs/accessibility-profiles.md) says, per visitor need, what to change. The server's tool only
// names a profile id (and which optional adaptations the visitor agreed to); everything that changes the page comes from
// this checked copy of the data, never from the model. A site declares which of its CSS custom properties play which role
// (site.json `accessibility.tokens`), so a profile can recolour the site through the site's own design tokens.

/** The roles a site can map to its own CSS custom properties. */
export const ACCESSIBILITY_ROLES = ['background', 'text', 'muted', 'link', 'danger', 'success', 'warning', 'info'] as const
export type AccessibilityRole = (typeof ACCESSIBILITY_ROLES)[number]
/** What a site declares: role -> its CSS custom property name, e.g. { danger: '--brand-red' }. */
export type HostTokens = Partial<Record<AccessibilityRole, string>>

export type Adaptation = {
  id: string
  what: string
  kind: 'tokens' | 'css' | 'voice' | 'behaviour'
  strength?: 'default' | 'optional'
  evidence?: 'strong' | 'moderate' | 'weak'
  /** A behaviour the browser switches on by itself when the profile is on (behaviour.ts). The server reads the same flag. */
  automatic?: boolean
  otto_tokens?: Record<string, string>
  host_tokens?: Partial<Record<AccessibilityRole, string>>
  css?: string
}
export type Profile = {
  id: string; name: string; group: string; also_called: string[]; who: string; adaptations: Adaptation[]
  otto_voice: string[]; cautions: string[]; browser_signals: string[]
}
export type Profiles = { readonly list: readonly Profile[]; get(id: unknown): Profile | null }
/** One active profile: its id and the optional adaptations the visitor said yes to. */
export type ActiveProfile = { id: string; optional: string[] }

const PROFILE_ID = /^[a-z0-9][a-z0-9-]{0,40}$/
const OTTO_TOKEN = /^--otto-[a-z0-9-]{1,40}$/
const CSS_VAR = /^--[A-Za-z0-9_-]{1,60}$/
/** A token value: a colour, a length or a number. Nothing that can load, run or reach outside the page. */
const TOKEN_VALUE = /^(#[0-9a-fA-F]{3,8}|-?\d+(\.\d+)?(px|rem|em|%)?|transparent|none|0)$/
/** What a stylesheet may never contain: loading anything, legacy script hooks, or hiding content. */
const FORBIDDEN_CSS = /url\s*\(|@import|expression\s*\(|javascript:|(?<![\w-])behavior\s*:|-moz-binding|display\s*:\s*none|visibility\s*:\s*hidden|content\s*:\s*none|<\/?style/i

/** Selectors at the top level of each rule (commas inside :is()/:where()/[...] are not separators). */
export function topSelectors(css: string): string[] {
  const out: string[] = []
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]*)\{/g)) {
    const s = m[1].trim()
    if (!s || s.startsWith('@')) continue
    let depth = 0
    let cur = ''
    for (const ch of s) {
      if (ch === '(' || ch === '[') depth++
      if (ch === ')' || ch === ']') depth--
      if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = '' } else cur += ch
    }
    out.push(cur.trim())
  }
  return out.filter(Boolean)
}

/** Why a profile's stylesheet is refused, or null when it stays inside its own profile class and is harmless. */
export function cssProblem(profileId: string, css: string): string | null {
  if (FORBIDDEN_CSS.test(css)) return 'it loads something, runs something or hides content'
  if ((css.match(/\{/g) ?? []).length !== (css.match(/\}/g) ?? []).length) return 'its braces do not balance'
  const scope = `html.otto-a11y-${profileId}`
  for (const s of topSelectors(css)) {
    if (s !== scope && !s.startsWith(`${scope} `) && !s.startsWith(`${scope}.`) && !s.startsWith(`${scope}:`) && !s.startsWith(`${scope}[`)) {
      return `the selector "${s.slice(0, 60)}" is outside ${scope}`
    }
  }
  return null
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** A checked copy of the data. Throws with the reason when a profile could change the page in a way it must not. */
export function parseProfiles(raw: unknown): Profiles {
  if (!isRecord(raw) || !Array.isArray(raw.profiles)) throw new Error('Otto\'s accessibility profiles are not valid: no profiles list')
  const list: Profile[] = []
  const ids = new Set<string>()
  for (const p of raw.profiles) {
    if (!isRecord(p) || typeof p.id !== 'string' || !PROFILE_ID.test(p.id) || ids.has(p.id)) throw new Error(`Otto's accessibility profiles are not valid: a bad or repeated id (${String(isRecord(p) ? p.id : p)})`)
    ids.add(p.id)
    const adaptations: Adaptation[] = []
    for (const a of Array.isArray(p.adaptations) ? p.adaptations : []) {
      if (!isRecord(a) || typeof a.id !== 'string' || typeof a.what !== 'string') throw new Error(`Otto's accessibility profiles are not valid: ${p.id} has a bad adaptation`)
      const kind = a.kind
      if (kind !== 'tokens' && kind !== 'css' && kind !== 'voice' && kind !== 'behaviour') throw new Error(`Otto's accessibility profiles are not valid: ${p.id}/${a.id} has an unknown kind`)
      const out: Adaptation = { id: a.id, what: a.what, kind, strength: a.strength === 'optional' ? 'optional' : 'default' }
      if (a.evidence === 'strong' || a.evidence === 'moderate' || a.evidence === 'weak') out.evidence = a.evidence
      if (a.automatic === true && kind === 'behaviour') out.automatic = true
      if (kind === 'tokens') {
        const otto: Record<string, string> = {}
        for (const [k, v] of Object.entries(isRecord(a.otto_tokens) ? a.otto_tokens : {})) {
          if (!OTTO_TOKEN.test(k) || typeof v !== 'string' || !TOKEN_VALUE.test(v)) throw new Error(`Otto's accessibility profiles are not valid: ${p.id}/${a.id} sets ${k} to something that is not a plain value`)
          otto[k] = v
        }
        const host: Partial<Record<AccessibilityRole, string>> = {}
        for (const [k, v] of Object.entries(isRecord(a.host_tokens) ? a.host_tokens : {})) {
          if (!(ACCESSIBILITY_ROLES as readonly string[]).includes(k) || typeof v !== 'string' || !TOKEN_VALUE.test(v)) throw new Error(`Otto's accessibility profiles are not valid: ${p.id}/${a.id} has an unknown role or value (${k})`)
          host[k as AccessibilityRole] = v
        }
        out.otto_tokens = otto
        out.host_tokens = host
      }
      if (kind === 'css') {
        if (typeof a.css !== 'string') throw new Error(`Otto's accessibility profiles are not valid: ${p.id}/${a.id} has no css`)
        const problem = cssProblem(p.id, a.css)
        if (problem) throw new Error(`Otto's accessibility profiles are not valid: ${p.id}/${a.id}: ${problem}`)
        out.css = a.css
      }
      adaptations.push(out)
    }
    list.push({ id: p.id, name: String(p.name ?? p.id), group: String(p.group ?? ''), also_called: strings(p.also_called), who: String(p.who ?? ''),
      adaptations, otto_voice: strings(p.otto_voice), cautions: strings(p.cautions), browser_signals: strings(p.browser_signals) })
  }
  const byId = new Map(list.map(p => [p.id, p]))
  return { list, get: id => (typeof id === 'string' && byId.has(id) ? byId.get(id)! : null) }
}

/** The adaptations that apply for an active profile: every default one, and the optional ones the visitor chose. */
export function chosen(profile: Profile, optional: readonly string[]): Adaptation[] {
  return profile.adaptations.filter(a => a.strength !== 'optional' || optional.includes(a.id))
}

/** The site's declared tokens, kept only where the role is known and the name is a CSS custom property. */
export function checkHostTokens(raw: unknown): HostTokens {
  const out: HostTokens = {}
  if (!isRecord(raw)) return out
  for (const [role, name] of Object.entries(raw)) {
    if ((ACCESSIBILITY_ROLES as readonly string[]).includes(role) && typeof name === 'string' && CSS_VAR.test(name)) out[role as AccessibilityRole] = name
  }
  return out
}

export type Sheet = {
  /** The stylesheet to put on the page. */
  css: string
  /** Tokens two active profiles both set, to different values (the later profile wins). */
  conflicts: { token: string; profiles: [string, string] }[]
  /** Roles a profile wanted to recolour that the site did not declare (so nothing changed there). */
  undeclared: AccessibilityRole[]
}

/**
 * The stylesheet for the active profiles, in the order they were turned on. Colour tokens are left out under
 * `forcedColors` (the visitor's system already chose the colours). Token rules use `html:root.otto-a11y-<id>`, which wins
 * over Otto's own `:root` and dark-theme defaults.
 */
export function stylesheet(profiles: Profiles, active: readonly ActiveProfile[], host: HostTokens, { forcedColors = false } = {}): Sheet {
  const tokenBlocks: string[] = []
  const blocks: string[] = []
  const setBy = new Map<string, { profile: string; value: string }>()
  const conflicts: Sheet['conflicts'] = []
  const undeclared = new Set<AccessibilityRole>()
  for (const entry of active) {
    const profile = profiles.get(entry.id)
    if (!profile) continue
    const tokens: string[] = []
    for (const a of chosen(profile, entry.optional)) {
      if (a.kind === 'tokens' && !forcedColors) {
        const pairs: [string, string][] = Object.entries(a.otto_tokens ?? {})
        for (const [role, value] of Object.entries(a.host_tokens ?? {}) as [AccessibilityRole, string][]) {
          if (host[role]) pairs.push([host[role]!, value]); else undeclared.add(role)
        }
        for (const [token, value] of pairs) {
          const before = setBy.get(token)
          if (before && before.profile !== profile.id && before.value !== value) conflicts.push({ token, profiles: [before.profile, profile.id] })
          setBy.set(token, { profile: profile.id, value })
          tokens.push(`  ${token}: ${value};`)
        }
      }
      if (a.kind === 'css' && a.css) blocks.push(`/* ${profile.id}/${a.id} */\n${a.css}`)
    }
    if (tokens.length) tokenBlocks.push(`/* ${profile.id} tokens */\nhtml:root.otto-a11y-${profile.id} {\n${tokens.join('\n')}\n}`)
  }
  // Tokens first, in the order the profiles were turned on, so a later profile's value wins a tie.
  return { css: [...tokenBlocks, ...blocks].join('\n\n'), conflicts, undeclared: [...undeclared] }
}
