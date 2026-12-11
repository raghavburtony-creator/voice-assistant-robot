// Pure builder for the customiser's copy-paste snippets. Attribute and prop names come from element.ts / bridge.ts;
// defaults from config.ts (hotkey 'O', placement 'dock', sound on except in themes that say otherwise).
import { THEMES, type ThemeName } from '../otto/config'

export type Placement = 'dock' | 'inline'
export type SnippetOptions = { theme: ThemeName; sound: boolean; placement: Placement; hotkey: string }
export const DEFAULT_HOTKEY = 'O'
export const PLACEMENTS: readonly Placement[] = ['dock', 'inline']

/** One A-Z or 0-9 character, upper-cased; anything else is null (ignored). */
export function cleanHotkey(raw: string): string | null {
  const v = raw.trim().toUpperCase()
  return /^[A-Z0-9]$/.test(v) ? v : null
}

/** The install steps' fixed text, kept here so the page copies exactly what the tests check. */
export const KIT_PATHS = ['web/src/otto/', 'web/src/otto.config.ts', 'web/public/otto/'] as const
export const BUILD_CMD = 'cd web && npm run build:lib'
export function setupLine(kind: 'html' | 'react'): string {
  return kind === 'html' ? '<script type="module" src="/otto-mascot.js"></script>' : "import { OttoMascot } from 'otto-mascot/react'"
}

export const themeSound = (theme: ThemeName) => THEMES[theme].sound?.soundEnabled ?? true

export function buildSnippet(o: SnippetOptions, kind: 'html' | 'react'): string {
  const hotkey = cleanHotkey(o.hotkey)
  const parts: string[] = []
  const add = (attr: string, prop: string, value: string | boolean) => {
    if (kind === 'html') parts.push(`${attr}="${value}"`)
    else parts.push(typeof value === 'boolean' ? `${prop}={${value}}` : `${prop}="${value}"`)
  }
  if (o.theme !== 'default') add('theme', 'theme', o.theme)
  if (o.sound !== themeSound(o.theme)) add('sound-enabled', 'soundEnabled', o.sound)
  if (o.placement !== 'dock') add('placement', 'placement', o.placement)
  if (hotkey && hotkey !== DEFAULT_HOTKEY) add('hotkey', 'hotkey', hotkey)
  const rest = parts.length ? ' ' + parts.join(' ') : ''
  return kind === 'html' ? `<otto-mascot${rest}></otto-mascot>` : `<OttoMascot${rest} />`
}
