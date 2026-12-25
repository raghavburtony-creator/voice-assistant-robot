// What the voice model is told about the page: the snapshot's shape, how page text is cleaned, and the budget that keeps
// it small. Pure (core): the shell's collector (collectPage.ts) reads the DOM and hands the raw snapshot here.
//
// Budget, in priority order (what helps the visitor most survives longest):
//   path, title                        always
//   errors > missing required fields > open > targets > headings > landmarks > selection > the other fields > passages
// First `maxNodes` items in all, in that order; then, while the JSON is longer than `maxChars`, the lowest-priority list
// loses its last item. A cut snapshot says so (`truncated`), so the model knows there is more than it sees.
// A passage is shortened first, at a sentence or a word, and says so (`cut`); together they get PASSAGE_SHARE.all of
// `maxChars` at most. `fields` and `passages` are there only when the site opted in: without them a snapshot is what it
// always was.

import { contextBytes, MAX_CONTEXT_BYTES } from '../contextBudget'

export type PageError = {
  /** The field's label (never its value). */
  field: string
  /** The page's or the browser's error text. */
  message: string
  /** The guidance target the field is in, if any: the model can show it. */
  target?: string
}
export type PageTarget = {
  id: string
  label: string
  role?: string
  /** On screen now (else Otto scrolls to it first). */
  visible: boolean
  disabled?: true
}
/** One field the visitor can fill in. Never its value, nor whether an optional one has been filled. */
export type PageField = {
  label: string
  /** In plain words: "email address", "checkbox", "choice from a list". */
  kind: string
  required?: true
  /** Only on a required field that is still empty. */
  missing?: true
  /** The guidance target the field is in, if any: the model can show it. */
  target?: string
  /** The form it is in, only when the page shows fields of more than one. */
  form?: string
}
/** Words the site marked with `data-otto-readable`, for Otto to read aloud. */
export type PagePassage = {
  /** The site's name for it (the attribute's value), else its aria-label. */
  label?: string
  /** A new line is a new paragraph, heading or list item. */
  text: string
  /** On screen now. When no passage is, the nearest one is sent, with false. */
  visible: boolean
  /** It has text above this, scrolled past: `text` starts at the first part on screen. */
  earlier?: true
  /** It goes on after `text`: there is more than this. */
  cut?: true
}
export type PageSnapshot = {
  /** The path, and a route-like hash; never the query string. */
  path: string
  title: string
  /** Rendered headings, h1 to h3, in order: "h2: Billing". */
  headings: string[]
  /** Named landmarks: "navigation: Pages", "main". */
  landmarks: string[]
  /** Open dialogs and expanded panels: "dialog: Settings", "expanded: Filters". */
  open: string[]
  errors: PageError[]
  /** Fields that can be filled in, in page order (only with `includeFields`, and only when there are any). */
  fields?: PageField[]
  /** Marked passages on screen, in reading order (only when the site marked some). */
  passages?: PagePassage[]
  targets?: PageTarget[]
  selection?: string
  truncated?: true
}
export type PageBudget = { maxChars: number; maxNodes: number }

/** Caps for one piece of text. */
export const PAGE_TEXT = { title: 120, heading: 100, landmark: 80, open: 80, field: 80, form: 60, passage: 60, message: 160, label: 60, selection: 300 } as const

/** Page text reaches a model: no control characters, one space at a time, capped. */
export function cleanPageText(text: string | null | undefined, max: number): string {
  // eslint-disable-next-line no-control-regex
  return (text ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}

/** A hash worth keeping is a route ("#features", "#/settings/2"), not a token or a sentence. */
export function routeHash(hash: string): string {
  return /^#\/?[\w-]{1,40}(\/[\w-]{1,40}){0,3}$/.test(hash) ? hash : ''
}

/** How much of `maxChars` one passage, and all of them together, may take. */
export const PASSAGE_SHARE = { one: 0.6, all: 0.8 } as const
/** A passage shorter than this after a cut isn't worth reading: it is dropped. */
const MIN_CUT = 60

/** The start of `text`, at most `max` characters, ending with a sentence if one ends in its second half, else with a word. */
export function cutText(text: string, max: number): string {
  if (text.length <= max) return text
  const room = text.slice(0, Math.max(0, max))
  const ends = [...room.matchAll(/[.!?\u2026\u0964]["'\u201d\u2019)]*(?=\s)|[\u3002\uff01\uff1f]|\n/g)].map(m => m.index + m[0].length)
  const end = ends.at(-1) ?? 0
  if (end >= room.length / 2) return room.slice(0, end).trimEnd()
  const word = room.search(/\s+\S*$/)
  return (word > 0 ? room.slice(0, word) : room.replace(/[\ud800-\udbff]$/, '')).trimEnd()
}

type ListKey = 'errors' | 'open' | 'targets' | 'headings' | 'landmarks'
const ORDER: readonly ListKey[] = ['errors', 'open', 'targets', 'headings', 'landmarks']

/** The snapshot cut to the budget (a new object; `snapshot` is not changed). */
export function fitPageSnapshot(snapshot: PageSnapshot, budget: PageBudget): PageSnapshot {
  const out: PageSnapshot = {
    ...snapshot,
    headings: [...snapshot.headings], landmarks: [...snapshot.landmarks], open: [...snapshot.open], errors: [...snapshot.errors],
    ...(snapshot.targets ? { targets: [...snapshot.targets] } : {}),
    ...(snapshot.fields ? { fields: [...snapshot.fields] } : {}),
    ...(snapshot.passages ? { passages: [...snapshot.passages] } : {}),
  }
  let cut = false
  let left = Math.max(0, Math.floor(budget.maxNodes))
  // Fields are one list, in page order, with two priorities: the missing ones, and the rest. Each loses its last first.
  const dropField = (missing: boolean): boolean => {
    const at = out.fields?.findLastIndex(f => !!f.missing === missing) ?? -1
    if (at < 0) return false
    out.fields!.splice(at, 1)
    if (!out.fields!.length) delete out.fields
    return cut = true
  }
  const keepFields = (missing: boolean) => {
    let count = out.fields?.filter(f => !!f.missing === missing).length ?? 0
    while (count > left) { dropField(missing); count-- }
    left -= count
  }
  for (const key of ORDER) {
    if (key === 'open') keepFields(true)
    const list = out[key] as unknown[] | undefined
    if (!list) continue
    if (list.length > left) { list.length = left; cut = true }
    left -= list.length
  }
  if (out.selection !== undefined && left <= 0) { delete out.selection; cut = true }
  keepFields(false)
  if (out.passages && out.passages.length > left) {
    if (left > 0) out.passages.length = left
    else delete out.passages
    cut = true
  }

  const maxChars = Math.max(0, Math.floor(budget.maxChars))
  /** Takes `by` characters or more off the end of the last passage, or drops it when too little would be left. */
  const shortenPassage = (by: number): boolean => {
    const last = out.passages?.pop()
    if (!last) return false
    const text = cutText(last.text, last.text.length - by - (last.cut ? 0 : ',"cut":true'.length))
    if (text.length >= MIN_CUT) out.passages!.push({ ...last, text, cut: true })
    if (!out.passages!.length) delete out.passages
    return cut = true
  }
  const spoken = () => (out.passages ?? []).reduce((sum, p) => sum + p.text.length, 0) - Math.floor(maxChars * PASSAGE_SHARE.all)
  while (spoken() > 0 && shortenPassage(spoken()));
  // What the site opted in to can be long and in any script: such a snapshot also stays under the server's byte limit, or
  // the whole update would be refused (D-23), and `truncated` itself is counted.
  // In characters: one is at most 3 bytes, so a byte too many counts as a third (and the loop comes round again).
  const optedIn = !!snapshot.fields || !!snapshot.passages
  const over = () => {
    if (!optedIn) return JSON.stringify(out).length - maxChars
    const whole = cut ? { ...out, truncated: true } : out
    return Math.max(JSON.stringify(whole).length - maxChars, Math.ceil((contextBytes(whole) - MAX_CONTEXT_BYTES) / 3))
  }
  while (over() > 0) {
    if (shortenPassage(over()) || dropField(false)) continue
    if (out.selection !== undefined) { delete out.selection; cut = true; continue }
    const key = [...ORDER].reverse().find(k => ((out[k] as unknown[] | undefined)?.length ?? 0) > 0)
    if ((!key || key === 'errors') && dropField(true)) continue
    if (!key) break
    ;(out[key] as unknown[]).pop()
    cut = true
  }
  if (cut) out.truncated = true
  return out
}
