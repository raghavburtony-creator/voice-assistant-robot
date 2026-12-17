// Types for draft-site-map.mjs, so the TypeScript tests can import its pure part.
import type { SiteMapFile } from '../src/otto/navigation/siteMap'

export type SeenSection = { anchor?: string; target?: string; label: string; description?: string }
export type SeenPage = { route: string; title: string; purpose: string; sections: SeenSection[] }
export type DraftSection = { label: string; description?: string; anchor?: string; target?: string; keywords: string[] }
export type Draft = Omit<SiteMapFile, 'pages'> & { pages: Record<string, { title: string; path: string; purpose: string; sections: Record<string, DraftSection> }> }

export function slug(text: string, fallback?: string): string
export function unique(wanted: string, taken: Set<string>): string
export function routeOf(url: URL, hashRoute: boolean): string
export function pageIdFor(route: string): string
export function buildDraft(pages: SeenPage[], options?: { description?: string }): Draft
export function crawl(page: unknown, base: string, options?: { maxPages?: number; settleMs?: number }): Promise<{ pages: SeenPage[]; description?: string }>
