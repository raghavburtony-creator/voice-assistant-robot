// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { collectPageContext, watchPageContext } from './collectPage'
import { cutText, fitPageSnapshot, type PagePassage, type PageSnapshot } from './page'
import { contextBytes, MAX_CONTEXT_BYTES } from '../contextBudget'

const proto = Element.prototype as Element & { checkVisibility?: () => boolean }
proto.checkVisibility = function (this: Element) { return !this.closest('[hidden], [style*="display: none"]') }

// No layout in happy-dom: a box is 100 high at the nearest data-top (default 0, on screen); `scrolled` moves the page.
let scrolled = 0
const boxOf = (e: Element | null) => {
  const top = Number(e?.closest('[data-top]')?.getAttribute('data-top') ?? 0) - scrolled
  return { top, bottom: top + Number(e?.getAttribute('data-high') ?? 100), left: 0, right: 100, width: 100, height: 100, x: 0, y: top } as DOMRect
}
beforeEach(() => {
  scrolled = 0
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { return boxOf(this) })
  vi.spyOn(Range.prototype, 'getBoundingClientRect').mockImplementation(function (this: Range) { return boxOf(this.startContainer.parentElement) })
})
afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = '' })

const page = (html: string) => { document.body.innerHTML = html }
const passages = (maxChars = 3000): PagePassage[] => collectPageContext({ maxChars, includeTargets: false }).passages ?? []
const text = () => passages().map(p => p.text).join('\n---\n')

describe('data-otto-readable: the markup is the opt-in', () => {
  it('nothing marked: the snapshot has no passages, and "false" is not a mark', () => {
    page('<article><h1>Delivery</h1><p>Three days.</p></article><p data-otto-readable="false">Not this.</p>')
    expect(JSON.stringify(collectPageContext())).not.toMatch(/passages|Three days|Not this/)
  })
  it('only marked text, a line per block, inline markup joined, cells separated', () => {
    page(`<p>Not marked.</p><article data-otto-readable="Delivery times"><h2>Delivery</h2>
      <p>It takes <b>three</b> to f<i>iv</i>e days,
        or <a href="#">longer</a>.</p>Loose text<br>and a line<ul><li>Mon</li><li>Tue</li></ul>
      <table><tr><th>Size</th><td>Small</td></tr></table></article>`)
    expect(passages()).toEqual([{
      label: 'Delivery times', visible: true,
      text: 'Delivery\nIt takes three to five days, or longer.\nLoose text\nand a line\nMon\nTue\nSize, Small',
    }])
  })
  it('a label from the attribute, else aria-label; "true" is not a label; a nested mark is part of the outer one', () => {
    page('<div data-otto-readable="true" aria-label="Terms"><p>One.</p><p data-otto-readable="Inner">Two.</p></div><p data-otto-readable>Three.</p>')
    expect(passages()).toEqual([{ label: 'Terms', text: 'One.\nTwo.', visible: true }, { text: 'Three.', visible: true }])
  })
})

describe('data-otto-readable: what stays out', () => {
  it('private regions, Otto\'s own UI, hidden text, controls and editable regions inside it', () => {
    page(`<article data-otto-readable><p>Public one.</p>
      <div data-otto-private><p>SECRET diagnosis</p><div data-otto-readable>SECRET nested mark</div></div>
      <div class="voice-assistant">SECRET conversation</div><otto-mascot>SECRET mascot</otto-mascot>
      <p hidden>SECRET hidden</p><p style="display: none">SECRET undrawn</p><p style="visibility: hidden">SECRET invisible</p><p aria-hidden="true">SECRET aria</p>
      <div contenteditable="true">SECRET draft</div><div contenteditable>SECRET draft two</div><div contenteditable="plaintext-only">SECRET draft three</div>
      <div role="textbox">SECRET box</div><textarea>SECRET note</textarea><select><option selected>SECRET option</option></select><output>SECRET result</output>
      <button>SECRET button</button><input value="SECRET value"><script>SECRET script</script><style>SECRET {}</style><template>SECRET template</template>
      <div data-otto-readable="false">SECRET opt-out</div>
      <p>Public <span data-otto-private>SECRET name</span>two.</p></article>
      <div data-otto-private><p data-otto-readable="SECRET label">SECRET outer</p></div>
      <div contenteditable="true"><p data-otto-readable>SECRET editor</p></div>`)
    expect(JSON.stringify(collectPageContext({ includeFields: true }))).not.toContain('SECRET')
    expect(passages()).toEqual([{ text: 'Public one.\nPublic two.', visible: true }])
  })
  it('a sensitive field\'s label, hint and error', () => {
    page(`<form data-otto-readable><p>Pay here.</p><label for="p">SECRET password label</label><input id="p" type="password" aria-describedby="h" aria-errormessage="e">
      <p id="h">SECRET hint</p><p id="e">SECRET error</p><label>SECRET card <input autocomplete="cc-number"></label><label>SECRET code <input autocomplete="one-time-code"></label></form>
      <p id="h2" data-otto-readable>SECRET hint alone</p><input type="password" aria-describedby="h2">`)
    expect(passages()).toEqual([{ text: 'Pay here.', visible: true }])
  })
  it('a typed value quoted by its field\'s label, hint or error', () => {
    page(`<form data-otto-readable><label for="a">Email</label><input id="a" value="ada@example.com" aria-describedby="h" aria-errormessage="e">
      <p id="h">We will write to ada@example.com.</p><p id="e">'<b>ada</b>@example.com' is taken.</p><p>Delivery is free.</p></form>
      <input type="checkbox" aria-describedby="t"><p id="t" data-otto-readable>Terms go on and on.</p>`)
    expect(text()).not.toContain('example.com')
    expect(passages()[0].text).toBe("Email\nWe will write to ….\n'…' is taken.\nDelivery is free.")
    expect(passages()[1].text).toBe('Terms go on and on.')
  })
})

describe('data-otto-readable: what is on screen', () => {
  const para = (i: number, top: number) => `<p data-top="${top}">Paragraph ${i} ${'has some words in it '.repeat(10)}and ends.</p>`
  it('the passages on screen, in reading order; none on screen: the next one down, else the last one passed', () => {
    page('<p data-otto-readable data-top="0">One.</p><p data-otto-readable data-top="300">Two.</p><p data-otto-readable data-top="5000">Three.</p>')
    expect(passages()).toEqual([{ text: 'One.', visible: true }, { text: 'Two.', visible: true }])
    scrolled = 1000
    expect(passages()).toEqual([{ text: 'Three.', visible: false }])
    scrolled = 9000
    expect(passages()).toEqual([{ text: 'Three.', visible: false }])
  })
  it('a long passage starts at the first part on screen and says what it leaves out', () => {
    page(`<article data-otto-readable data-high="9000">${Array.from({ length: 30 }, (_, i) => para(i, i * 300)).join('')}</article>`)
    const top = passages()[0]
    expect(top.text).toMatch(/^Paragraph 0 /)
    expect(top.text).toMatch(/and ends\.$/)
    expect(top.text.length).toBeLessThanOrEqual(1800)
    expect(top).toMatchObject({ cut: true })
    expect(top.earlier).toBeUndefined()
    scrolled = 3050
    expect(passages()[0]).toMatchObject({ text: expect.stringMatching(/^Paragraph 10 /), earlier: true, cut: true })
    scrolled = 8650
    const end = passages()[0]
    expect(end).toMatchObject({ text: expect.stringMatching(/^Paragraph 29 .*and ends\.$/), earlier: true })
    expect(end.cut).toBeUndefined()
  })
  it('a paragraph longer than the cap is split between sentences, with none lost or glued', () => {
    const sentences = Array.from({ length: 120 }, (_, i) => `Clause ${i} costs 3.50 <b>each</b> time.`).join(' ')
    page(`<p data-otto-readable>${sentences}</p>`)
    const { text: read, cut } = passages(1e5)[0]
    expect(read).toBe(sentences.replace(/<\/?b>/g, ''))
    expect(cut).toBeUndefined()
    expect(passages()[0].text).toMatch(/^Clause 0 .*time\.$/)
  })
})

describe('the budget: passages', () => {
  const words = (n: number) => 'Some words here. '.repeat(n).trim()
  const base: PageSnapshot = {
    path: '/', title: 'T', headings: Array.from({ length: 20 }, (_, i) => `h2: Section ${i}`), landmarks: ['main'], open: [],
    errors: [{ field: 'f', message: 'm' }], targets: [{ id: 'a', label: 'A', visible: true }], selection: 'chosen words',
    fields: [{ label: 'Name', kind: 'text', required: true, missing: true }, { label: 'Phone', kind: 'phone number' }],
  }
  it('cutText ends with a sentence, else a word', () => {
    expect(cutText('One two. Three four. Five', 22)).toBe('One two. Three four.')
    expect(cutText('One two three four five', 12)).toBe('One two')
    expect(cutText('Costs 3.50 to send', 9)).toBe('Costs')
    expect(cutText('short', 10)).toBe('short')
  })
  it('a passage is shortened before anything else is dropped, and marked', () => {
    const size = JSON.stringify(base).length
    const out = fitPageSnapshot({ ...base, passages: [{ text: words(200), visible: true }] }, { maxChars: size + 500, maxNodes: 60 })
    const { passages: kept, truncated, ...rest } = out
    expect(JSON.stringify(rest)).toBe(JSON.stringify(base))
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(size + 500)
    expect(kept![0]).toMatchObject({ cut: true, text: expect.stringMatching(/here\.$/) })
    expect(kept![0].text.length).toBeGreaterThan(300)
    expect(truncated).toBe(true)
  })
  it('no room left: the passages go, everything above them stays', () => {
    const size = JSON.stringify(base).length
    const out = fitPageSnapshot({ ...base, passages: [{ text: words(200), visible: true }] }, { maxChars: size + 17, maxNodes: 60 })
    expect(out).toEqual({ ...base, truncated: true })
    expect(fitPageSnapshot({ ...base, passages: [{ text: 'Hi.', visible: true }] }, { maxChars: 1e4, maxNodes: 25 })).toEqual({ ...base, truncated: true })
  })
  it('together at most 80% of maxChars, the first ones kept', () => {
    const out = fitPageSnapshot({ ...base, passages: [words(100), words(100), words(100)].map(text => ({ text, visible: true })) }, { maxChars: 3000, maxNodes: 60 })
    expect(out.passages![0]).toEqual({ text: words(100), visible: true })
    expect(out.passages!.reduce((n, p) => n + p.text.length, 0)).toBeLessThanOrEqual(2400)
    expect(out.errors).toEqual(base.errors)
  })
  it('never over what the server takes, in any script', () => {
    const out = fitPageSnapshot({ ...base, passages: [{ text: 'यह एक वाक्य है। '.repeat(3000), visible: true }] }, { maxChars: 1e5, maxNodes: 60 })
    expect(contextBytes(out)).toBeLessThanOrEqual(MAX_CONTEXT_BYTES)
    expect(out.passages![0].text.length).toBeGreaterThan(3000)
  })
})

describe('watchPageContext: scrolling', () => {
  it('waits for the scrolling to stop, but not for ever; a click is not held back by it', () => {
    vi.useFakeTimers()
    const seen: PageSnapshot[] = []
    const stop = watchPageContext(s => seen.push(s), () => ({}), 100)
    const fire = (type: string) => document.body.dispatchEvent(new Event(type, { bubbles: true }))
    const scrollFor = (ms: number) => { for (let t = 0; t < ms; t += 20) { fire('scroll'); vi.advanceTimersByTime(20) } }
    scrollFor(200)
    expect(seen).toHaveLength(1)
    vi.advanceTimersByTime(100)
    expect(seen).toHaveLength(2)
    scrollFor(440) // still scrolling
    expect(seen).toHaveLength(3)
    vi.advanceTimersByTime(200)
    const before = seen.length
    fire('click')
    scrollFor(100)
    expect(seen).toHaveLength(before + 1)
    stop()
    vi.advanceTimersByTime(1000)
    expect(seen).toHaveLength(before + 1)
    vi.useRealTimers()
  })
})
