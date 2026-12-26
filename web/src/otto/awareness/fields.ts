// The fields a visitor can fill in, and which required ones are still empty: what the voice model needs to answer "what do
// I still need to fill in?". Shell (reads the DOM, only when called: SSR-safe). Off unless `includeFields`.
//
// What is said of a field: its label, its kind in plain words, `required`, and `missing` only when it is required and
// empty. Never its value, its length, the option chosen, or whether an OPTIONAL field was filled. Left out whole: private,
// sensitive (password, payment, one-time code), hidden and disabled fields, and read-only ones unless required (a date
// picker fills those). Only native fields: whether a custom widget is empty can't be told.

import { isElementUnseen, isPrivateElement, isSensitiveField } from '../guidance/hidden'
import { cleanPageText, PAGE_TEXT, type PageField } from './page'
import { siteText, withoutQuotes } from './readable'

export const FIELDS = 'input, select, textarea'
type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

export const hostTarget = (e: Element) => e.closest('[data-otto-target]')?.getAttribute('data-otto-target') ?? undefined

const KIND: Record<string, string> = {
  email: 'email address', tel: 'phone number', url: 'web address', number: 'number', range: 'slider', date: 'date', time: 'time',
  'datetime-local': 'date and time', month: 'month', week: 'week', color: 'colour', file: 'file', search: 'search', checkbox: 'checkbox',
  radio: 'choice',
}
const NOT_FIELDS = new Set(['submit', 'button', 'reset', 'image', 'hidden'])
/** Drawn by their label when the site styles them itself: the input can be hidden while the visitor sees and uses it. */
const DRAWN_BY_LABEL = new Set(['checkbox', 'radio', 'file'])

const isDisabled = (e: Element) => e.matches(':disabled') || e.closest('[aria-disabled="true"]') !== null
const isRequired = (e: Field) => e.required || e.getAttribute('aria-required') === 'true'
const isReadOnly = (e: Field) => !(e instanceof HTMLSelectElement) && e.readOnly

function kindOf(e: Field): string {
  if (e instanceof HTMLTextAreaElement) return 'long text'
  if (e instanceof HTMLSelectElement) return e.multiple ? 'choices from a list' : 'choice from a list'
  return e.getAttribute('role') === 'switch' ? 'switch' : KIND[e.type] ?? 'text'
}

function isEmpty(e: Field, group: readonly HTMLInputElement[]): boolean {
  if (e instanceof HTMLSelectElement) return ![...e.options].some(o => o.selected && !o.disabled && o.value !== '')
  if (e instanceof HTMLInputElement) {
    if (e.type === 'radio') return !group.some(r => r.checked)
    if (e.type === 'checkbox') return !e.checked
    if (e.type === 'file') return !e.files?.length
  }
  return e.value === ''
}

/** Text the site shows by id (aria-labelledby), never a private part of it. */
const byIds = (e: Element, doc: Document) => (e.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean)
  .map(id => doc.getElementById(id)).map(found => found ? siteText(found) : '').join(' ').trim()
const nameOf = (e: Element, doc: Document) => cleanPageText(e.getAttribute('aria-label'), 400) || byIds(e, doc)
const labelOf = (e: Field) => [...(e.labels ?? [])].map(siteText).join(' ').trim()

/** What the visitor put in the field, in the words a label could quote it in ("Upload: cv.pdf", "Email (ada@site.com)"). */
export function typedIn(e: Field): string[] {
  if (e instanceof HTMLInputElement && e.type === 'file') return [...(e.files ?? [])].map(f => f.name)
  return [e.value]
}

/**
 * A label that names one option ("Colour: Red") probably quotes the choice, so that option goes, whichever is chosen: taking
 * out only the chosen one would tell it. A label that names several ("Delivery or pickup?") lists them, and stays. An
 * option is looked for by its text, then by its value; the empty "Choose one" is not a choice.
 */
function withoutChoice(label: string, options: readonly { text: string; value: string }[], many: boolean): string {
  for (const by of ['text', 'value'] as const) {
    let without = label
    let named = 0
    for (const option of options.filter(o => o.value !== '').map(o => o[by]).sort((a, b) => b.length - a.length)) {
      const next = withoutQuotes(without, [option])
      if (next !== without) { named++; without = next }
    }
    if (named === 1 || (named && many)) return without
    if (named) return label
  }
  return label
}

function fieldLabel(e: Field, doc: Document): string {
  const label = nameOf(e, doc) || labelOf(e) || cleanPageText(e.getAttribute('placeholder'), 400) || cleanPageText(e.getAttribute('name'), 400)
  if (e instanceof HTMLSelectElement) return withoutChoice(label, [...e.options], e.multiple)
  return e instanceof HTMLInputElement && e.type === 'checkbox' ? label : withoutQuotes(label, typedIn(e))
}

/** A radio group is one field: named by its radiogroup, or by the legend of a fieldset that holds nothing else. */
function groupLabel(group: readonly HTMLInputElement[], doc: Document): string {
  const first = group[0]
  const wrapper = first.closest('[role="radiogroup"]')
  const fieldset = first.closest('fieldset')
  const alone = fieldset && [...fieldset.querySelectorAll(FIELDS)].every(f => group.includes(f as HTMLInputElement))
  const legend = alone ? fieldset.querySelector(':scope > legend') : null
  const label = (wrapper && nameOf(wrapper, doc)) || (legend && siteText(legend)) || cleanPageText(first.name, 400)
  return withoutChoice(label, group.map(r => ({ text: labelOf(r) || nameOf(r, doc), value: r.value })), false)
}

function formName(form: HTMLFormElement, doc: Document): string {
  const heading = form.querySelector('legend, h1, h2, h3, h4, [role="heading"]')
  return isPrivateElement(form) ? '' : cleanPageText(nameOf(form, doc) || (heading && siteText(heading)), PAGE_TEXT.form)
}

export function collectFields(root: ParentNode, doc: Document): PageField[] {
  const all = [...root.querySelectorAll(FIELDS)] as Field[]
  const groups = new Map<HTMLFormElement | null, Map<string, HTMLInputElement[]>>()
  for (const e of all) {
    if (!(e instanceof HTMLInputElement) || e.type !== 'radio') continue
    const byName = groups.get(e.form) ?? groups.set(e.form, new Map()).get(e.form)!
    byName.set(e.name, [...(byName.get(e.name) ?? []), e])
  }
  const isSeen = (e: Field) => !isElementUnseen(e)
    || (DRAWN_BY_LABEL.has(e.type) && [...(e.labels ?? [])].some(label => !isElementUnseen(label)))

  const found: { field: PageField; form: HTMLFormElement | null }[] = []
  const seen = new Set<readonly HTMLInputElement[]>()
  for (const e of all) {
    if (NOT_FIELDS.has(e.type) || isPrivateElement(e) || isSensitiveField(e) || !isSeen(e) || isDisabled(e)) continue
    // A radio with no name is a group of its own.
    const radio = e instanceof HTMLInputElement && e.type === 'radio'
    const group = radio ? (e.name ? groups.get(e.form)!.get(e.name)! : [e]) : []
    if (seen.has(group)) continue
    if (radio) seen.add(group)
    const required = isRequired(e) || group.some(isRequired) || (radio && e.closest('[role="radiogroup"]')?.getAttribute('aria-required') === 'true')
    if (isReadOnly(e) && !required) continue
    const label = cleanPageText(radio && e.name ? groupLabel(group.filter(r => !isPrivateElement(r)), doc) : fieldLabel(e, doc), PAGE_TEXT.field)
    const field: PageField = { label: /[\p{L}\p{N}]/u.test(label) ? label : 'a field', kind: kindOf(e) }
    if (required) field.required = true
    if (required && isEmpty(e, group)) field.missing = true
    const target = hostTarget(e)
    if (target) field.target = target
    found.push({ field, form: e.form })
  }

  const forms = [...new Set(found.map(f => f.form))]
  if (forms.length > 1) {
    const names = new Map<HTMLFormElement, string>()
    for (const form of forms) {
      if (!form) continue
      const name = formName(form, doc) || 'form'
      const same = [...names.values()].filter(n => n === name || n.startsWith(`${name} (`)).length
      names.set(form, same ? `${name} (${same + 1})` : name)
    }
    for (const { field, form } of found) if (form) field.form = names.get(form)!
  }
  return found.map(f => f.field)
}
