// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { collectPageContext } from './collectPage'
import { fitPageSnapshot, type PageField, type PageSnapshot } from './page'
import { contextBytes, MAX_CONTEXT_BYTES } from '../contextBudget'
import { DEFAULT_OTTO_CONFIG } from '../config'

const proto = Element.prototype as Element & { checkVisibility?: () => boolean }
proto.checkVisibility = function (this: Element) { return !this.closest('[hidden], [style*="display: none"]') }

afterEach(() => { document.body.innerHTML = '' })

const page = (html: string) => { document.body.innerHTML = html }
const fields = (): PageField[] => collectPageContext({ includeFields: true, includeTargets: false }).fields ?? []
const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

describe('includeFields: off by default', () => {
  it('is off in the config, and a snapshot without it is byte for byte what it was', () => {
    
    expect(DEFAULT_OTTO_CONFIG.pageContext.includeFields).toBe(false)
    page(`<main><h1>Join</h1><form aria-label="Sign up"><label for="n">Name</label><input id="n" required>
      <div data-otto-target="mail"><input aria-label="Email" value="x" required aria-invalid="true" aria-describedby="h"><span id="h">Use name@site.</span></div>
      <button data-otto-target="go">Go</button></form></main>`)
    document.title = 'Join'
    expect(JSON.stringify(collectPageContext())).toBe('{"path":"/","title":"Join","headings":["h1: Join"],"landmarks":["main","form: Sign up"],"open":[],'
      + '"errors":[{"field":"Email","message":"Use name@site.","target":"mail"}],'
      + '"targets":[{"id":"mail","label":"Use name@site.","visible":false,"role":"div"},{"id":"go","label":"Go","visible":false,"role":"button"}]}')
    document.title = ''
  })
  it('on, a page with no fields says nothing about fields', () => {
    page('<h1>Hello</h1>')
    expect(JSON.stringify(collectPageContext({ includeFields: true }))).toBe(JSON.stringify(collectPageContext()))
  })
})

describe('includeFields: what it lists', () => {
  it('label, kind, required and missing, in page order, with the target Otto can point at', () => {
    page(`<form>
      <div data-otto-target="name-row"><label for="n">Full name</label><input id="n" required></div>
      <label>Email <input type="email" required value="ada@example.com"></label>
      <label>Phone <input type="tel"></label>
      <label>Country <select required><option value="">Choose one</option><option value="in">India</option></select></label>
      <label>About you <textarea aria-required="true"></textarea></label>
      <label><input type="checkbox" required> I accept the terms</label>
      <label>Passport scan <input type="file" required></label>
      <input type="date" aria-label="Start date">
      <button>Send</button><input type="submit"><input type="reset">
    </form>`)
    expect(fields()).toEqual([
      { label: 'Full name', kind: 'text', required: true, missing: true, target: 'name-row' },
      { label: 'Email', kind: 'email address', required: true },
      { label: 'Phone', kind: 'phone number' },
      { label: 'Country', kind: 'choice from a list', required: true, missing: true },
      { label: 'About you', kind: 'long text', required: true, missing: true },
      { label: 'I accept the terms', kind: 'checkbox', required: true, missing: true },
      { label: 'Passport scan', kind: 'file', required: true, missing: true },
      { label: 'Start date', kind: 'date' },
    ])
  })
  it('filling a required field clears its missing', () => {
    page(`<input id="a" aria-label="Name" required><input id="b" type="checkbox" aria-label="Terms" required>
      <select id="c" aria-label="Size" required><option value="">Choose</option><option>Small</option></select>`)
    expect(fields().every(f => f.missing)).toBe(true)
    byId<HTMLInputElement>('a').value = 'Ada'
    byId<HTMLInputElement>('b').checked = true
    byId<HTMLSelectElement>('c').value = 'Small'
    expect(fields()).toEqual([
      { label: 'Name', kind: 'text', required: true },
      { label: 'Terms', kind: 'checkbox', required: true },
      { label: 'Size', kind: 'choice from a list', required: true },
    ])
  })
  it('a radio group is one field, named by its legend; the choice is never said', () => {
    page(`<fieldset><legend>How should we reach you?</legend>
      <label><input type="radio" name="how" value="post" required> By post</label>
      <label><input type="radio" name="how" value="phone" id="ph"> By phone</label></fieldset>
      <div role="radiogroup" aria-label="Plan" aria-required="true"><input type="radio" name="plan" value="gold" aria-label="Gold"></div>`)
    expect(fields()).toEqual([
      { label: 'How should we reach you?', kind: 'choice', required: true, missing: true },
      { label: 'Plan', kind: 'choice', required: true, missing: true },
    ])
    byId<HTMLInputElement>('ph').checked = true
    expect(fields()[0]).toEqual({ label: 'How should we reach you?', kind: 'choice', required: true })
    expect(JSON.stringify(fields())).not.toMatch(/post|phone|gold/i)
  })
  it('a radio group in a fieldset with other fields is not named by that legend', () => {
    page(`<fieldset><legend>Your details</legend><input aria-label="Name"><input type="radio" name="contact" value="1"></fieldset>`)
    expect(fields().map(f => f.label)).toEqual(['Name', 'contact'])
  })
  it('the same radio name in two forms is two groups; several forms are named', () => {
    page(`<form aria-label="Delivery"><input type="radio" name="when" required></form>
      <form><h2>Billing</h2><input type="radio" name="when" required checked></form>
      <form><input aria-label="Code"></form><input aria-label="Search" type="search">`)
    expect(fields()).toEqual([
      { label: 'when', kind: 'choice', required: true, missing: true, form: 'Delivery' },
      { label: 'when', kind: 'choice', required: true, form: 'Billing' },
      { label: 'Code', kind: 'text', form: 'form' },
      { label: 'Search', kind: 'search' },
    ])
  })
})

describe('includeFields: what it never says', () => {
  it('an optional field reads the same whether it was filled or not', () => {
    page(`<input id="a" aria-label="Middle name"><select id="b" aria-label="Title"><option value="">None</option><option>Dr</option></select>
      <input id="c" type="checkbox" aria-label="Newsletter"><textarea id="d" aria-label="Allergies"></textarea>
      <input type="radio" name="r" id="e" aria-label="One">`)
    const before = JSON.stringify(fields())
    byId<HTMLInputElement>('a').value = 'Augusta'
    byId<HTMLSelectElement>('b').value = 'Dr'
    byId<HTMLInputElement>('c').checked = true
    byId<HTMLTextAreaElement>('d').value = 'peanuts'
    byId<HTMLInputElement>('e').checked = true
    expect(JSON.stringify(fields())).toBe(before)
    expect(before).not.toContain('missing')
  })
  it('sensitive, private, hidden, disabled and Otto\'s own fields are left out whole', () => {
    page(`<input type="password" aria-label="Secret one" required><input autocomplete="cc-number" aria-label="Secret two" required>
      <input autocomplete="section-a billing cc-csc" aria-label="Secret three" required><input autocomplete="one-time-code" aria-label="Secret four" required>
      <input type="hidden" name="secret-five" required><input aria-label="Secret six" style="display: none" required>
      <div aria-hidden="true"><input aria-label="Secret seven"></div><input aria-label="Secret eight" style="visibility: hidden">
      <div data-otto-private><input aria-label="Secret nine" required></div>
      <div class="voice-assistant"><input aria-label="Secret ten"></div>
      <input aria-label="Secret eleven" disabled required><div aria-disabled="true"><input aria-label="Secret twelve" required></div>
      <input aria-label="Secret thirteen" readonly value="x">
      <input aria-label="Travel date" readonly required>`)
    expect(fields()).toEqual([{ label: 'Travel date', kind: 'text', required: true, missing: true }])
  })
  it('a value quoted in a label is taken out, and aria-describedby is not read at all', () => {
    page(`<label for="a">Email (ada@example.com)</label><input id="a" value="ada@example.com" aria-describedby="d"><p id="d">Now: ada@example.com, 15 letters</p>
      <label>Notes <textarea>my appointment</textarea></label>
      <label>Country <select><option value="">-</option><option selected>India</option><option>Nepal</option></select></label>
      <select aria-label="Colour: Red"><option selected>Red</option><option>Blue</option></select>
      <select aria-label="Colour: Blue"><option selected>Red</option><option>Blue</option></select>
      <fieldset><legend>Size: Medium</legend><label><input type="radio" name="s" value="m" checked>Medium</label><label><input type="radio" name="s" value="l">Large</label></fieldset>
      <select aria-label="Delivery or pickup?"><option>Delivery</option><option selected>Pickup</option></select>`)
    expect(fields().map(f => f.label)).toEqual(['Email (…)', 'Notes', 'Country', 'Colour: …', 'Colour: …', 'Size: …', 'Delivery or pickup?'])
  })
  it('a file\'s name is never said, though the label shows it', () => {
    page('<label for="f">Upload: my-diagnosis.pdf</label><input id="f" type="file" required>')
    Object.defineProperty(byId('f'), 'files', { value: [{ name: 'my-diagnosis.pdf' }] })
    expect(fields()).toEqual([{ label: 'Upload: …', kind: 'file', required: true }])
  })
  it('a private or hidden part of a label is left out; a label that is only a value is "a field"', () => {
    page(`<label>Allowance <span data-otto-private>for Ada Lovelace</span><b hidden>secret</b><input></label>
      <span id="l" data-otto-private>Private label</span><input aria-labelledby="l">
      <input aria-label="Ada" value="Ada">`)
    expect(fields().map(f => f.label)).toEqual(['Allowance', 'a field', 'a field'])
  })
  it('a checkbox, radio or file input drawn only by its label still counts', () => {
    page('<label>Upload your CV<input type="file" style="display: none" required></label>')
    expect(fields()).toEqual([{ label: 'Upload your CV', kind: 'file', required: true, missing: true }])
  })
})

describe('fitPageSnapshot: fields', () => {
  const missing = (i: number): PageField => ({ label: `Needed ${i}`, kind: 'text', required: true, missing: true })
  const other = (i: number): PageField => ({ label: `Other ${i}`, kind: 'text' })
  const big: PageSnapshot = {
    path: '/', title: 'T', errors: [{ field: 'f', message: 'm' }], open: ['dialog: A'],
    headings: Array.from({ length: 10 }, (_, i) => `h2: Section ${i}`), landmarks: ['main'],
    fields: [other(0), missing(0), other(1), missing(1)],
  }
  it('by count: errors, then missing fields, then the page, then the other fields', () => {
    expect(fitPageSnapshot(big, { maxChars: 1e5, maxNodes: 1 })).toMatchObject({ errors: big.errors, headings: [], truncated: true })
    expect(fitPageSnapshot(big, { maxChars: 1e5, maxNodes: 1 }).fields).toBeUndefined()
    const four = fitPageSnapshot(big, { maxChars: 1e5, maxNodes: 5 })
    expect(four.fields).toEqual([missing(0), missing(1)])
    expect(four.headings).toHaveLength(1)
    expect(fitPageSnapshot(big, { maxChars: 1e5, maxNodes: 16 }).fields).toEqual([other(0), missing(0), missing(1)])
    expect(fitPageSnapshot(big, { maxChars: 1e5, maxNodes: 17 })).toEqual(big)
    expect(big.fields).toHaveLength(4) // not changed
  })
  it('by length: the other fields go first, the missing ones after every heading, errors last', () => {
    const size = JSON.stringify(big).length
    expect(fitPageSnapshot(big, { maxChars: size - 1, maxNodes: 60 })).toMatchObject({ headings: big.headings, fields: [other(0), missing(0), missing(1)] })
    const bare = { path: '/', title: 'T', errors: big.errors, open: [], headings: [], landmarks: [], fields: [missing(0), missing(1)], truncated: true }
    expect(fitPageSnapshot(big, { maxChars: JSON.stringify(bare).length, maxNodes: 60 })).toEqual(bare)
    expect(fitPageSnapshot(big, { maxChars: 150, maxNodes: 60 })).toMatchObject({ errors: big.errors, open: [] })
  })
  it('never over what the server takes, whatever maxChars says', () => {
    const wide = { ...big, fields: Array.from({ length: 300 }, () => ({ label: 'नाम'.repeat(20), kind: 'text' })) }
    expect(contextBytes(fitPageSnapshot(wide, { maxChars: 1e6, maxNodes: 1e4 }))).toBeLessThanOrEqual(MAX_CONTEXT_BYTES)
  })
})
