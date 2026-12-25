// What the voice model is told about the page: the snapshot's shape, how page text is cleaned, and the budget that keeps
// it small. Pure (core): the shell's collector (collectPage.ts) reads the DOM and hands the raw snapshot here.
//
// Budget, in priority order (what helps the visitor most survives longest):
//   path, title                        always
//   errors > missing required fields > open > targets > headings > landmarks > selection > the other fields
// First `maxNodes` items in all, in that order; then, while the JSON is longer than `maxChars`, the lowest-priority list
// loses its last item. A cut snapshot says so (`truncated`), so the model knows there is more than it sees.
// `fields` is there only when the site asked for it: without it a snapshot is what it always was.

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
  targets?: PageTarget[]
  selection?: string
  truncated?: true
}
export type PageBudget = { maxChars: number; maxNodes: number }

/** Caps for one piece of text. */
export const PAGE_TEXT = { title: 120, heading: 100, landmark: 80, open: 80, field: 80, form: 60, message: 160, label: 60, selection: 300 } as const

/** Page text reaches a model: no control characters, one space at a time, capped. */
export function cleanPageText(text: string | null | undefined, max: number): string {
  // eslint-disable-next-line no-control-regex
  return (text ?? '').replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)
}

/** A hash worth keeping is a route ("#features", "#/settings/2"), not a token or a sentence. */
export function routeHash(hash: string): string {
  return /^#\/?[\w-]{1,40}(\/[\w-]{1,40}){0,3}$/.test(hash) ? hash : ''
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
  }
  let cut = false
  let left = Math.max(0, Math.floor(budget.maxNodes))
  // Fields are one list, in page order, with two priorities: the missing ones, and the rest. Each loses its last first.
  const dropField = (missing: boolean): boolean => {
    const at = out.fields?.findLastIndex(f => !!f.missing === missing) ?? -1
    if (at < 0) return false
    out.fields!.splice(at, 1)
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

  const maxChars = Math.max(0, Math.floor(budget.maxChars))
  // What the site opted in to can be long and in any script: such a snapshot also stays under the server's byte limit, or
  // the whole update would be refused (D-23), and `truncated` itself is counted.
  const optedIn = !!snapshot.fields
  const over = () => {
    if (!optedIn) return JSON.stringify(out).length - maxChars
    const whole = cut ? { ...out, truncated: true } : out
    return Math.max(JSON.stringify(whole).length - maxChars, contextBytes(whole) - MAX_CONTEXT_BYTES)
  }
  while (over() > 0) {
    if (dropField(false)) continue
    if (out.selection !== undefined) { delete out.selection; cut = true; continue }
    const key = [...ORDER].reverse().find(k => ((out[k] as unknown[] | undefined)?.length ?? 0) > 0)
    if ((!key || key === 'errors') && dropField(true)) continue
    if (!key) break
    ;(out[key] as unknown[]).pop()
    cut = true
  }
  if (out.fields?.length === 0) delete out.fields
  if (cut) out.truncated = true
  return out
}
