// A show_card card as the adapter checks it (D-02, D-18), for a site with no React. Core: plain data in, plain data out.
// The React kit's `toAssistantCard` (messages.ts) has the same rules in zod; this one is hand-written because it ships in
// otto-mascot/navigation, on other people's pages. card.test.ts feeds both the same inputs and compares.

/** A checked card: plain text only. Render it as text, never as HTML or a link. */
export type OttoCard = { title: string; body: string; code?: string; followUps?: string[] }

// eslint-disable-next-line no-control-regex
const line = (v: string, max: number) => v.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
/** Code keeps its tabs and line breaks. */
// eslint-disable-next-line no-control-regex
const block = (v: string, max: number) => v.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, ' ').replace(/\s+$/, '').slice(0, max)

/** The card in a `card` action, checked and capped, or null when it can't be shown. */
export function checkCard(value: unknown): OttoCard | null {
  if (typeof value !== 'object' || value === null) return null
  const { title, body, code, follow_ups: asks } = value as Record<string, unknown>
  if (typeof title !== 'string' || typeof body !== 'string' || (code !== undefined && typeof code !== 'string')) return null
  if (asks !== undefined && (!Array.isArray(asks) || asks.length > 10)) return null
  const card: OttoCard = { title: line(title, 80), body: line(body, 600) }
  if (!card.title || !card.body) return null
  const shown = code === undefined ? '' : block(code, 2000)
  if (shown.trim()) card.code = shown
  const followUps = ((asks ?? []) as unknown[]).flatMap(a => (typeof a === 'string' ? [line(a, 80)] : [])).filter(Boolean).slice(0, 3)
  if (followUps.length) card.followUps = followUps
  return card
}

/** A card as plain text, for the clipboard: what is on it, without its buttons. */
export const cardText = (card: OttoCard): string => [card.title, card.body, card.code].filter(Boolean).join('\n\n')
