// Applies accessibility profiles to the page (D-47). Shell: it writes one <style> element and one class per profile on
// <html>, and keeps which profiles are on in this tab's storage, so they last for this visit only. Never in memory, never
// across visits: what a visitor says about their needs is health information.
//
//   const a11y = createAccessibility({ profiles: parseProfiles(json), hostTokens: { danger: '--brand-red' } })
//   a11y.apply('dyslexia')          // every default adaptation
//   a11y.apply('dyslexia', ['clear-sans-font'])   // and an optional one the visitor said yes to
//   a11y.clear('dyslexia'); a11y.clear('all')

import { stylesheet, type ActiveProfile, type HostTokens, type Profiles, type Sheet } from './profiles'

export type AccessibilityResult = { ok: true; sheet: Sheet } | { ok: false; reason: string }

export type Accessibility = {
  /** Turn a profile on (again, with a new choice of optional adaptations). Unknown ids and optional ids are refused. */
  apply(id: string, optional?: readonly string[]): AccessibilityResult
  /** Turn a profile off, or every profile ('all'). */
  clear(id: string): AccessibilityResult
  /** What is on, in the order it was turned on. */
  active(): ActiveProfile[]
  /** Hear every change (for the page context the server reads). Returns an unsubscribe function. */
  onChange(listener: (active: ActiveProfile[], sheet: Sheet) => void): () => void
  /** Take everything back off the page (the tab storage stays, so a reload in this visit applies it again). */
  dispose(): void
}

export type AccessibilityOptions = {
  profiles: Profiles
  /** The site's own CSS custom properties per role (site.json accessibility.tokens). */
  hostTokens?: HostTokens
  /** Tab-storage key for what is on. Default 'otto:a11y'. */
  storageKey?: string
  /** Default document. */
  document?: Document
}

const STYLE_ID = 'otto-a11y'
const CLASS = (id: string) => `otto-a11y-${id}`

export function createAccessibility(options: AccessibilityOptions): Accessibility {
  const { profiles } = options
  const doc = options.document ?? document
  const host = options.hostTokens ?? {}
  const key = options.storageKey ?? 'otto:a11y'
  const listeners = new Set<(active: ActiveProfile[], sheet: Sheet) => void>()
  const forced = typeof matchMedia === 'function' ? matchMedia('(forced-colors: active)') : null
  let active: ActiveProfile[] = []

  const read = (): ActiveProfile[] => {
    try {
      const raw = JSON.parse(sessionStorage.getItem(key) ?? '[]') as unknown
      if (!Array.isArray(raw)) return []
      return raw.flatMap(e => {
        const p = profiles.get((e as ActiveProfile)?.id)
        if (!p) return []
        const optional = Array.isArray((e as ActiveProfile).optional) ? (e as ActiveProfile).optional.filter(o => p.adaptations.some(a => a.id === o && a.strength === 'optional')) : []
        return [{ id: p.id, optional }]
      })
    } catch { return [] }
  }
  const write = () => { try { if (active.length) sessionStorage.setItem(key, JSON.stringify(active)); else sessionStorage.removeItem(key) } catch { /* storage blocked: this page only */ } }

  const render = (): Sheet => {
    const sheet = stylesheet(profiles, active, host, { forcedColors: !!forced?.matches })
    const root = doc.documentElement
    for (const c of [...root.classList]) if (c.startsWith('otto-a11y-') && !active.some(a => CLASS(a.id) === c)) root.classList.remove(c)
    for (const a of active) root.classList.add(CLASS(a.id))
    let style = doc.getElementById(STYLE_ID) as HTMLStyleElement | null
    if (!sheet.css) { style?.remove(); return sheet }
    if (!style) {
      style = doc.createElement('style')
      style.id = STYLE_ID
      style.dataset.otto = 'accessibility'
    }
    style.textContent = sheet.css
    doc.head.append(style) // last in <head>, so it follows the site's own sheets
    return sheet
  }
  const changed = () => {
    write()
    const sheet = render()
    listeners.forEach(l => l(active.map(a => ({ ...a, optional: [...a.optional] })), sheet))
    return sheet
  }

  const onForced = () => render()
  forced?.addEventListener?.('change', onForced)
  active = read()
  if (active.length) render()

  return {
    apply(id, optional = []) {
      const profile = profiles.get(id)
      if (!profile) return { ok: false, reason: `No accessibility profile is called "${id}".` }
      const allowed = new Set(profile.adaptations.filter(a => a.strength === 'optional').map(a => a.id))
      const unknown = optional.filter(o => !allowed.has(o))
      if (unknown.length) return { ok: false, reason: `"${unknown.join('", "')}" is not an optional adaptation of ${id}.` }
      // Turned on again: it moves to the end, so it wins any tie with a profile turned on before.
      active = [...active.filter(a => a.id !== id), { id, optional: [...new Set(optional)] }]
      return { ok: true, sheet: changed() }
    },
    clear(id) {
      if (id !== 'all' && !active.some(a => a.id === id)) return { ok: false, reason: `${id} is not on.` }
      active = id === 'all' ? [] : active.filter(a => a.id !== id)
      return { ok: true, sheet: changed() }
    },
    active: () => active.map(a => ({ ...a, optional: [...a.optional] })),
    onChange(listener) { listeners.add(listener); return () => { listeners.delete(listener) } },
    dispose() {
      forced?.removeEventListener?.('change', onForced)
      listeners.clear()
      doc.getElementById(STYLE_ID)?.remove()
      for (const c of [...doc.documentElement.classList]) if (c.startsWith('otto-a11y-')) doc.documentElement.classList.remove(c)
    },
  }
}

