// Types for draft-site-content.mjs, so the TypeScript tests can import its pure part.
export type SeenPart = { heading: string; section?: string; headingSection?: string; lines: string[] }
export type SeenContent = { page: string; parts: SeenPart[] }
export type DraftPassage = { page: string; section?: string; heading: string; text: string }
type SiteLike = { pages: Record<string, { title: string; path: string; sections?: Record<string, { label: string; anchor?: string; target?: string; selector?: string }> }> }

export const MAX_PASSAGES: number
export const MAX_HEADING_CHARS: number
export const MAX_TEXT_CHARS: number
export function chunk(lines: string[], max?: number): string[]
export function buildContentDraft(site: SiteLike, seen: SeenContent[]): { draft: { version: 1; passages: DraftPassage[] }; left: number }
export function crawlContent(page: unknown, base: string, site: SiteLike, options?: { settleMs?: number }): Promise<{ seen: SeenContent[]; missed: { page: string; why: string }[] }>
