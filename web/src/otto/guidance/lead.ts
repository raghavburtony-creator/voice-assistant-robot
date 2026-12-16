// lead_to in the browser (D-45): open a site-map page, then point at a section on it.
//
// The server's lead_to sends { action: 'lead', page, section? }, checked in messages.ts against the site map. The lead is
// kept in this tab's session storage while the host changes page, so it survives a hash change, a router change or a full
// page load. Once the page is the one named, the section is looked for for a short while (content can arrive late), then
// shown with Otto's guide, or reported missing so Otto can say so.
//
// Core: `parseLead`, `isLeadFresh`, `sectionTargetId`. Shell: `findSection` reads the DOM.

import type { SiteSection } from '../../otto.config'
import { isRuntimeId } from '../runtimeId'
import { findGuideTarget } from './targets'
import { isElementHidden, isPrivateElement } from './hidden'

/** A lead waiting for its page: ids only, and when it was asked for. */
export type Lead = { page: string; section?: string; at: number }

/** How long a lead waits for its page. Longer, and an old request could point at something the visitor no longer expects. */
export const LEAD_TTL_MS = 10_000
/** How long a section is looked for once its page is showing. */
export const LEAD_FIND_MS = 2_000
export const LEAD_STORAGE_SUFFIX = 'lead'

/** The stored text as a lead, or null for anything else (storage is not trusted either). */
export function parseLead(text: string | null): Lead | null {
  if (!text) return null
  let value: unknown
  try { value = JSON.parse(text) } catch { return null }
  if (!value || typeof value !== 'object') return null
  const { page, section, at } = value as Record<string, unknown>
  if (!isRuntimeId(page) || typeof at !== 'number' || !Number.isFinite(at)) return null
  if (section !== undefined && !isRuntimeId(section)) return null
  return section === undefined ? { page, at } : { page, section, at }
}

export const isLeadFresh = (lead: Lead, now: number): boolean => now - lead.at >= 0 && now - lead.at <= LEAD_TTL_MS

/** The guide target id a section is shown under: "<page>.<section>". */
export const sectionTargetId = (page: string, section: string): string => `${page}.${section}`

/** The section's element on this page, if it is there, drawn and not private. Anchor first, then target, then selector. */
export function findSection(section: SiteSection, doc: Document = document): Element | null {
  const usable = (e: Element | null | undefined): Element | null => (e && e.isConnected && !isPrivateElement(e) && !isElementHidden(e) ? e : null)
  if (section.anchor) {
    const found = usable(doc.getElementById(section.anchor))
    if (found) return found
  }
  if (section.target) {
    const found = usable(findGuideTarget(section.target)?.element)
    if (found) return found
  }
  if (section.selector) {
    try {
      const found = usable(doc.querySelector(section.selector))
      if (found) return found
    } catch { /* a bad selector finds nothing */ }
  }
  return null
}
